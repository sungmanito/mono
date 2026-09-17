import { test, expect } from '@playwright/test';
import { withClient } from './db';

/**
 * A date `days` from now, clamped to day-of-month <= 28 to satisfy
 * `bills_anchor_day_chk` (anchor_date's day cap applies to every cadence, not
 * just monthly - see packages/db/CLAUDE.md). Clamping only ever moves the
 * date *earlier* in its month, by at most 3 days, so it can't flip which side
 * of a test's horizon boundary the resulting anchor falls on - every test
 * below leaves itself a bigger margin than that.
 */
function safeAnchorDaysFromNow(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  if (d.getUTCDate() > 28) d.setUTCDate(28);
  return d.toISOString().slice(0, 10);
}

test.describe('generate_due_payments (SUN-35)', () => {
  let householdId: string;
  const billIds: string[] = [];

  test.beforeAll(async () => {
    await withClient(async (client) => {
      // households has an insert trigger that adds an owner->household row to
      // users_to_households and requires a non-null owner_id to do it, so
      // this needs a real auth.users id - the test user's.
      const { rows: userRows } = await client.query<{ id: string }>(
        'select id from auth.users where email = $1',
        [process.env.TEST_USER],
      );
      if (!userRows[0]) {
        throw new Error(
          `No auth.users row for TEST_USER (${process.env.TEST_USER})`,
        );
      }

      const { rows } = await client.query<{ id: string }>(
        `insert into households (name, owner_id) values ($1, $2) returning id`,
        ['SUN-35 generate_due_payments test household', userRows[0].id],
      );
      householdId = rows[0].id;
    });
  });

  test.afterAll(async () => {
    await withClient(async (client) => {
      // Cascades to any bills (and their payments) left over from a failed
      // test's afterEach.
      await client.query('delete from households where id = $1', [
        householdId,
      ]);
    });
  });

  test.afterEach(async () => {
    if (billIds.length === 0) return;
    await withClient(async (client) => {
      await client.query('delete from bills where id = any($1)', [
        [...billIds],
      ]);
    });
    billIds.length = 0;
  });

  async function createBill(
    recurrence: string,
    anchorDate: string,
  ): Promise<string> {
    return withClient(async (client) => {
      const { rows } = await client.query<{ id: string }>(
        `insert into bills (bill_name, household_id, recurrence, anchor_date)
         values ($1, $2, $3::interval, $4::date)
         returning id`,
        [`sun35-${recurrence}-${anchorDate}`, householdId, recurrence, anchorDate],
      );
      billIds.push(rows[0].id);
      return rows[0].id;
    });
  }

  async function generateFor(
    billId: string,
    horizon = '45 days',
  ): Promise<void> {
    await withClient(async (client) => {
      await client.query(
        'select generate_due_payments(horizon => $1::interval, p_bill_id => $2)',
        [horizon, billId],
      );
    });
  }

  async function paymentDatesFor(billId: string): Promise<string[]> {
    return withClient(async (client) => {
      const { rows } = await client.query<{ due_date: string }>(
        'select due_date::text from payments where bill_id = $1 order by due_date',
        [billId],
      );
      return rows.map((r) => r.due_date);
    });
  }

  test('monthly bill gets a stub for its current occurrence', async () => {
    const anchor = safeAnchorDaysFromNow(0);
    const billId = await createBill('1 mon', anchor);
    await generateFor(billId);
    expect(await paymentDatesFor(billId)).toContain(anchor);
  });

  test('quarterly bill due outside the default 45-day horizon gets no stub', async () => {
    const anchor = safeAnchorDaysFromNow(70);
    const billId = await createBill('3 mons', anchor);
    await generateFor(billId);
    expect(await paymentDatesFor(billId)).toHaveLength(0);
  });

  test('annual bill due inside the default 45-day horizon gets a stub', async () => {
    const anchor = safeAnchorDaysFromNow(10);
    const billId = await createBill('1 year', anchor);
    await generateFor(billId);
    expect(await paymentDatesFor(billId)).toEqual([anchor]);
  });

  test('boundary: an occurrence inside a given horizon gets a stub', async () => {
    const anchor = safeAnchorDaysFromNow(20);
    const billId = await createBill('1 mon', anchor);
    await generateFor(billId, '25 days');
    expect(await paymentDatesFor(billId)).toContain(anchor);
  });

  test('boundary: the same occurrence outside a smaller horizon gets no stub', async () => {
    const anchor = safeAnchorDaysFromNow(20);
    const billId = await createBill('1 mon', anchor);
    await generateFor(billId, '15 days');
    expect(await paymentDatesFor(billId)).toHaveLength(0);
  });

  test('re-running is idempotent - no duplicate stub for an already-projected occurrence', async () => {
    const anchor = safeAnchorDaysFromNow(5);
    const billId = await createBill('1 mon', anchor);
    await generateFor(billId);
    await generateFor(billId);
    expect(
      (await paymentDatesFor(billId)).filter((d) => d === anchor),
    ).toHaveLength(1);
  });
});
