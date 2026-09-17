-- Custom SQL migration file, put your code below! --
-- SUN-35: single payment-stub generator, replacing the per-bill "if dueDate
-- >= today" insert in createBill and apps/website's /actions cron (both
-- retired in this same change). apps/bill-aggregator's Deno edge function is
-- a separate, already-decided follow-up removal - its Supabase-side cron
-- trigger must be disabled by hand so it stops racing this generator; see
-- the SUN-5 design doc ("Payment generation" section) for the full
-- rationale, this is that function verbatim, with p_bill_id/p_from added so
-- SUN-41 can scope a re-projection to one bill after a schedule edit.
--
-- Occurrences of a bill are anchor_date, anchor_date + recurrence,
-- anchor_date + 2*recurrence, ... `generate_series` walks that sequence up
-- to `now() + horizon`; ON CONFLICT DO NOTHING makes every run idempotent
-- regardless of how far back anchor_date is.
CREATE OR REPLACE FUNCTION generate_due_payments(
  horizon interval DEFAULT '45 days',
  p_bill_id text DEFAULT NULL,
  p_from date DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  started    timestamptz := clock_timestamp();
  projected  int;
  created    int;
BEGIN
  WITH proj AS (
    SELECT b.id AS bill_id, b.household_id,
           gs::date AS due_date
    FROM bills b
    CROSS JOIN LATERAL generate_series(
      b.anchor_date::timestamp,
      (now() + horizon),
      b.recurrence
    ) AS gs
    WHERE (p_bill_id IS NULL OR b.id = p_bill_id)
      AND (p_from IS NULL OR gs::date >= p_from)
  ),
  ins AS (
    INSERT INTO payments (bill_id, household_id, due_date)
    SELECT bill_id, household_id, due_date FROM proj
    ON CONFLICT (bill_id, due_date) DO NOTHING
    RETURNING 1
  )
  SELECT (SELECT count(*) FROM proj), (SELECT count(*) FROM ins)
  INTO projected, created;

  INSERT INTO job_runs (job_name, created, skipped, duration_ms)
  VALUES (
    'generate_due_payments',
    created,
    projected - created,
    (extract(epoch FROM clock_timestamp() - started) * 1000)::int
  );
END;
$$;
--> statement-breakpoint

-- Daily at 06:00 UTC, matching the design doc. cron.schedule upserts by job
-- name, so re-running this statement by hand is safe.
SELECT cron.schedule('generate-due-payments', '0 6 * * *',
  $$ SELECT generate_due_payments() $$);
