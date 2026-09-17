# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

`apps/website` (package name `mono`) is the Sungmanito app itself — a SvelteKit 2 / Svelte 5 application for tracking and splitting shared bills between households. It's the only real workspace app in the monorepo currently.

## Commands

Run from this directory, or from repo root with `pnpm --filter mono <script>`.

- `pnpm dev` — `vite dev`
- `pnpm build` / `pnpm preview` — `vite build` / `vite preview`
- `pnpm check` — `svelte-kit sync && svelte-check --tsconfig ./tsconfig.json` (type checking)
- `pnpm lint` — `eslint . --config eslint.config.js`
- `pnpm prettier:format` / `pnpm prettier:check` — Prettier over `src/`

Tests:

- `pnpm test:unit` — `vitest run`; watch mode via `pnpm test:unit:watch`. Run a single test file with `pnpm vitest run <path>`, or filter by name with `pnpm vitest run -t "<name>"`.
- `pnpm test:e2e` — `playwright test --workers 1`. Run a single spec with `pnpm playwright test tests/<file>.test.ts`. Requires `TEST_USER`/`TEST_PW`/`BASE_URL` env vars (see `.env.example`); locally it boots the app via `npm run preview` as the Playwright webServer (skipped when `CI` is set).
- `pnpm test` runs `pnpm test:integration && pnpm test:unit` — note there is currently no `test:integration` script defined, so plain `pnpm test` will fail as-is; use `pnpm test:unit` and/or `pnpm test:e2e` directly instead.

Also present: Storybook (`pnpm storybook`, `pnpm build-storybook`) and Histoire (`pnpm story:dev`) for component-level dev.

## Environment

Needs a `.env` with `DB_URL`, `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE`, `EDGE_CONFIG_TOKEN`, `EDGE_CONFIG`, `PAYMENT_BUCKET_NAME`, `RESEND_API_KEY`, `REMINDER_SENDER_EMAIL`, `CRON_SECRET` (see repo root README and `.env.example` here for the full list, including test-only vars).

## Architecture

**Two separate backends, both "Supabase":** Supabase auth/session only — actual application data (bills, households, payments) lives in a Postgres schema managed by Drizzle (`@sungmanito/db`, workspace package), queried directly via `drizzle-orm/node-postgres` in `src/lib/server/db/client.ts`. Don't assume Supabase's client APIs are used for data access; they're used for auth (`@supabase/ssr`, `@supabase/supabase-js`) and storage only.

**Auth flow:** `src/hooks.server.ts` builds a Supabase server client using the `SUPABASE_SERVICE_ROLE` key, wires cookies to SvelteKit's `event.cookies`, and exposes `event.locals.supabase` / `event.locals.getSession()` / `event.locals.config` (Vercel Edge Config, typed as `App.VercelConfig` in `app.d.ts`) / `event.locals.posthog`. Unauthenticated requests to `/dashboard/*` are redirected to `/login?url=...`. OAuth callback is `src/routes/auth/callback/+server.ts`.

**Remote functions are the primary data layer**, not `load()` functions — see the "Data fetching" section of `README.md` for the full rule, examples, and the list of cases where `load()` is still correct. In short: `src/lib/remotes/*.remote.ts` (`bills`, `households`, `payments`, `dashboard`, `common`, `images`) expose `query(...)` for reads and `form(...)` for mutations; components `await` those inside a `<svelte:boundary>` rather than receiving data from a parent `load`; mutations invalidate via `.refresh()` on the related query, never `invalidate()` / `invalidateAll()`. `load()` stays only for the root session layer (`+layout.server.ts`) and for route-level redirects/guards (`login`, `register`, `signup`, `logout`, the `payments` → `bills` redirect).

**Validation with ArkType, authorization via household scoping:** ArkType (`type(...)`) validates remote-function inputs — shared validators in `src/lib/typesValidators.ts` (e.g. `ulidValidator` for the `[id=ulid]` route param matcher), plus ad hoc validators per remote file. Authorization is enforced at the query layer, not just route guards: nearly every query joins/filters through `schema.usersToHouseholds` to scope results to the current user's households, and mutation validators re-check that a submitted `householdId` actually belongs to the user before writing.

**Drawer/modal "-ify" pattern:** `src/lib/components/drawer` and `modal` are base components; `drawerify`/`modalify` wrap them with `preloadData(url)` + `@tanstack/svelte-query`'s `createQuery` to lazily load a route's data and render a given component inside the drawer/modal — used for edit/detail panels without a full navigation.

**Path aliases:** `$lib` (SvelteKit default), plus `$components` → `src/lib/components` and `$utils` → `src/lib/util`, defined in `svelte.config.js`'s `kit.alias` (not in `tsconfig.json` paths).

**Directory layout:**

- `src/lib/remotes/` — `.remote.ts` data-access files (see above)
- `src/lib/server/` — server-only code: `db/` (Drizzle client), `errors.ts`, `supabase.ts`
- `src/lib/components/` — one folder per component
- `src/lib/util/` — utilities, with co-located `*.test.ts` files
- `src/routes/dashboard/{bills,payments,household}` — domain routes, each with `[id=ulid]/`, `create/`, `edit/` subroutes
- `src/params/` — custom route param matchers (e.g. `ulid`)

**Deployment:** `@sveltejs/adapter-vercel` targeting the `nodejs22.x` runtime. Sentry (`@sentry/sveltekit`) is wired in via `vite.config.ts`'s `sentrySvelteKit` plugin.

**Cron routes:** `src/routes/reminders/+server.ts` (daily, emails each household once per bill whose due date falls in the next 3 days and is still unpaid) is wired into `vercel.json`'s `crons` list — Vercel only invokes it on production deploys. It's gated by a `CRON_SECRET` bearer-token check; it claims each bill via an `ON CONFLICT DO NOTHING` insert into `bill_reminders` before sending so a retried run can't double-send, rolling the claim back if the send itself fails. Mail goes out through Resend's HTTP API (`src/lib/server/email/resend.ts`), templated in `src/lib/server/email/billReminderTemplate.ts`.

`payments` stub generation is no longer a website cron route (SUN-35 removed `src/routes/actions/+server.ts`) — it's the Postgres `generate_due_payments()` function, scheduled directly via `pg_cron` (see `packages/db/CLAUDE.md`). `createBill` also calls into the same projection (`occurrencesBetween` from `src/lib/util/recurrence.ts`) instead of inserting its own current-month payment row.

## Testing setup

- Vitest config is inline in `vite.config.ts` (no separate vitest config file): `environment: 'jsdom'`, `include: ['src/**/*.{test,spec}.{js,ts}']`, `setupFiles: ['./src/testing/vitest-setup.ts']`, plus `svelteTesting()` for component testing via `@testing-library/svelte`.
- Playwright config is `playwright.config.ts` at this directory's root, `testDir: 'tests'`.
