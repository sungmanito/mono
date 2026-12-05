import { query, form } from '$app/server';
import { db } from '$lib/server/db';
import { exportedSchema as schema } from '@sungmanito/db';
import { and, asc, eq, getTableColumns, inArray, sql } from 'drizzle-orm';
import { getUser, getUserHouseholds } from './common.remote';
import { getUserHouseholdBills } from './dashboard.remote';
import { type } from 'arktype';
import {
  anchorDateValidator,
  optionalISODateValidator,
  recurrenceValidator,
  ulidValidator,
} from '$lib/typesValidators';
import {
  nextOccurrenceOnOrAfter,
  toPostgresInterval,
} from '$lib/util/recurrence';

/**
 * The legacy `bills.due_date` (int day-of-month) column still backs the read
 * queries until SUN-36 moves them onto `anchor_date`; keep it in sync with the
 * anchor's day so those reads stay correct. Dropped with the column in SUN-39.
 */
const legacyDueDay = (anchorDate: Date) => anchorDate.getUTCDate();

/** Today's UTC calendar day - `bills.anchor_date` / `payments.due_date` are dates. */
const utcToday = () => {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
};

export const getUserBills = query(async () => {
  const user = await getUser();

  return (
    db
      .select({
        ...getTableColumns(schema.bills),
        householdName: schema.households.name,
      })
      // Selecting from bills
      .from(schema.bills)
      // Joining in on the households table to get the household name
      .innerJoin(
        schema.households,
        eq(schema.households.id, schema.bills.householdId),
      )
      // Means we need to get the households this user is a member of.
      .innerJoin(
        schema.usersToHouseholds,
        and(
          eq(schema.usersToHouseholds.householdId, schema.households.id),
          eq(schema.usersToHouseholds.userId, user.id),
        ),
      )
      // Some ordering to more normalize the results.
      .orderBy(schema.bills.dueDate)
  );
});

/**
 * Fetches all of the current user's bills joined with their payment status
 * for the given month (defaults to the current month), grouped by household.
 * A bill with no payment row yet for the month is "upcoming" (or "overdue"
 * once its due date has passed) rather than being excluded.
 */
export const getUserBillsWithPaymentStatus = query(
  optionalISODateValidator,
  async (date) => {
    const user = await getUser();
    const targetDate = date ? new Date(date) : new Date();
    const month = targetDate.getUTCMonth() + 1;
    const year = targetDate.getUTCFullYear();

    const rows = await db
      .select({
        ...getTableColumns(schema.bills),
        householdName: schema.households.name,
        payment: schema.payments,
        status: sql<
          'overdue' | 'upcoming' | 'paid'
        >`case when ${schema.payments.paidAt} is not null then 'paid'::text when make_date(${year}, ${month}, ${schema.bills.dueDate}) < now() then 'overdue'::text else 'upcoming'::text end`,
      })
      .from(schema.bills)
      .innerJoin(
        schema.households,
        eq(schema.bills.householdId, schema.households.id),
      )
      .innerJoin(
        schema.usersToHouseholds,
        and(
          eq(schema.usersToHouseholds.userId, user.id),
          eq(schema.usersToHouseholds.householdId, schema.households.id),
        ),
      )
      .leftJoin(
        schema.payments,
        and(
          eq(sql`extract('month' from ${schema.payments.dueDate})`, month),
          eq(sql`extract('year' from ${schema.payments.dueDate})`, year),
          eq(schema.payments.billId, schema.bills.id),
        ),
      )
      .orderBy(asc(schema.bills.dueDate));

    return rows.reduce(
      (acc, row) => {
        if (!acc[row.householdId]) {
          acc[row.householdId] = { name: row.householdName, bills: [] };
        }
        acc[row.householdId].bills.push(row);
        return acc;
      },
      {} as Record<string, { name: string; bills: typeof rows }>,
    );
  },
);

/**
 * Fetches a single bill by ID, ensuring it belongs to the current user's households.
 */
export const getBill = query(ulidValidator, async (id) => {
  const userHouseholds = await getUserHouseholds();
  return db
    .select({ ...getTableColumns(schema.bills), household: schema.households })
    .from(schema.bills)
    .innerJoin(
      schema.households,
      eq(schema.bills.householdId, schema.households.id),
    )
    .where(
      and(
        eq(schema.bills.id, id),
        inArray(
          schema.bills.householdId,
          userHouseholds.map((h) => h.id),
        ),
      ),
    )
    .limit(1)
    .then((r) => r[0]);
});

/**
 * Fetches a single bill with its 12-month payment history.
 */
export const getBillWithPayments = query(ulidValidator, async (id) => {
  const userHouseholds = await getUserHouseholds();

  const [bill, payments] = await Promise.all([
    db
      .select({
        ...getTableColumns(schema.bills),
        household: schema.households,
      })
      .from(schema.bills)
      .innerJoin(
        schema.households,
        eq(schema.bills.householdId, schema.households.id),
      )
      .where(
        and(
          eq(schema.bills.id, id),
          inArray(
            schema.bills.householdId,
            userHouseholds.map((h) => h.id),
          ),
        ),
      )
      .limit(1)
      .then((r) => r[0]),

    db.query.payments.findMany({
      where: (fields, { eq, and, inArray }) =>
        and(
          eq(fields.billId, id),
          inArray(
            fields.householdId,
            userHouseholds.map((h) => h.id),
          ),
        ),
      orderBy: (fields, { desc }) => desc(fields.dueDate),
      limit: 12,
    }),
  ]);

  return { ...bill, payments };
});

/**
 * Fetches multiple bills by IDs, scoped to the current user's households.
 */
export const getBillsByIds = query(type('string[]'), async (ids) => {
  const userHouseholds = await getUserHouseholds();
  return db
    .select({
      ...getTableColumns(schema.bills),
      householdName: schema.households.name,
    })
    .from(schema.bills)
    .innerJoin(
      schema.households,
      eq(schema.bills.householdId, schema.households.id),
    )
    .where(
      and(
        inArray(schema.bills.id, ids),
        inArray(
          schema.bills.householdId,
          userHouseholds.map((h) => h.id),
        ),
      ),
    );
});

const billCreateValidator = type({
  name: 'string[]',
  householdId: ulidValidator.array(),
  recurrence: recurrenceValidator.array(),
  anchorDate: anchorDateValidator.array(),
  amount: 'string.numeric.parse[]',
  currency: 'string[]',
});

/**
 * Creates one or more bills, with an initial payment if the bill's next
 * occurrence falls later in the current month.
 */
export const createBill = form(billCreateValidator, async (data) => {
  const userHouseholds = await getUserHouseholds();
  const householdIds = userHouseholds.map((h) => h.id);

  const names = data['name'];
  const householdIdsInput = data['householdId'];
  const recurrences = data['recurrence'];
  const anchorDates = data['anchorDate'];
  const amounts = data['amount'];
  const currencies = data['currency'];

  // Validate all submitted households belong to the user
  if (!householdIdsInput.every((id) => householdIds.includes(id))) {
    throw new Error('Cannot add bill to a household you are not a member of');
  }

  if (
    recurrences.length !== names.length ||
    anchorDates.length !== names.length
  ) {
    throw new Error('Every bill needs a recurrence and a first due date');
  }

  const today = utcToday();

  const bills = await db.transaction(async (tx) => {
    const newBills = await tx
      .insert(schema.bills)
      .values(
        Array.from({ length: names.length }, (_, i) => ({
          billName: names[i],
          householdId: householdIdsInput[i],
          recurrence: toPostgresInterval(recurrences[i]),
          anchorDate: anchorDates[i],
          dueDate: legacyDueDay(anchorDates[i]),
          amount: amounts[i] > 0 ? amounts[i] : undefined,
          currency: currencies[i] || 'USD',
        })),
      )
      .returning();

    // Create an initial payment for bills whose next occurrence is later in
    // the current month. (SUN-35 replaces this with the shared projection.)
    const paymentsToInsert = newBills.flatMap((bill, i) => {
      const next = nextOccurrenceOnOrAfter(
        anchorDates[i],
        recurrences[i],
        today,
      );
      const sameMonth =
        next.getUTCFullYear() === today.getUTCFullYear() &&
        next.getUTCMonth() === today.getUTCMonth();
      return sameMonth
        ? [
            {
              billId: bill.id,
              dueDate: next,
              householdId: bill.householdId,
            },
          ]
        : [];
    });

    if (paymentsToInsert.length > 0) {
      await tx.insert(schema.payments).values(paymentsToInsert);
    }

    return newBills;
  });

  getUserBills().refresh();
  getUserHouseholdBills().refresh();
  // Note: getUserBillsWithPaymentStatus is keyed by the caller's selected
  // month, which only the client knows. Refreshing it here with no argument
  // would only ever target the `undefined`-keyed instance, not the
  // month-keyed one actually rendered on the bills page, so it can't
  // reliably invalidate the right cache entry from the server. Callers must
  // refresh the specific instance client-side after this mutation resolves
  // (see `refreshBills()` in dashboard/bills/+page.svelte).

  return bills;
});

const billUpdateValidator = type({
  billId: 'string',
  billName: 'string',
  householdId: 'string',
  recurrence: recurrenceValidator,
  anchorDate: anchorDateValidator,
  'amount?': 'string',
  'currency?': 'string',
});

/**
 * Updates a single bill.
 */
export const updateBill = form(billUpdateValidator, async (data) => {
  const userHouseholds = await getUserHouseholds();

  if (!userHouseholds.some((h) => h.id === data['householdId'])) {
    throw new Error('Not authorized to update this bill');
  }

  const [updated] = await db
    .update(schema.bills)
    .set({
      billName: data['billName'],
      // Persist the new schedule as-is. Reconciling existing payment stubs
      // with it is SUN-41.
      recurrence: toPostgresInterval(data['recurrence']),
      anchorDate: data['anchorDate'],
      dueDate: legacyDueDay(data['anchorDate']),
      householdId: data['householdId'],
      amount: data['amount'] ? Number(data['amount']) : undefined,
      currency: data['currency'] ? data['currency'].toUpperCase() : undefined,
    })
    .where(
      and(
        eq(schema.bills.id, data['billId']),
        inArray(
          schema.bills.householdId,
          userHouseholds.map((h) => h.id),
        ),
      ),
    )
    .returning();

  getUserBills().refresh();
  getUserHouseholdBills().refresh();
  // See note above — getUserBillsWithPaymentStatus must be refreshed
  // client-side with the caller's selected month.
  if (updated) getBill(updated.id).refresh();

  return updated;
});

const billsBatchUpdateValidator = type({
  billsId: 'string[]',
  billsName: 'string[]',
  billsHouseholdId: 'string[]',
  billsRecurrence: recurrenceValidator.array(),
  billsAnchorDate: anchorDateValidator.array(),
  billsAmount: 'string[]',
});

/**
 * Batch-updates multiple bills.
 */
export const updateBills = form(billsBatchUpdateValidator, async (data) => {
  const userHouseholds = await getUserHouseholds();
  const userHouseholdIds = userHouseholds.map((h) => h.id);

  const ids = data['billsId'];
  const names = data['billsName'];
  const householdIds = data['billsHouseholdId'];
  const recurrences = data['billsRecurrence'];
  const anchorDates = data['billsAnchorDate'];
  const amounts = data['billsAmount'].map(Number);

  if (recurrences.length !== ids.length || anchorDates.length !== ids.length) {
    throw new Error('Every bill needs a recurrence and a first due date');
  }

  // Validate all household IDs belong to the user
  if (!householdIds.every((id) => userHouseholdIds.includes(id))) {
    throw new Error('Invalid household for one or more bills');
  }

  const result = await db.transaction(async (tx) => {
    const updated = [];
    for (let i = 0; i < ids.length; i++) {
      const rows = await tx
        .update(schema.bills)
        .set({
          billName: names[i],
          householdId: householdIds[i],
          recurrence: toPostgresInterval(recurrences[i]),
          anchorDate: anchorDates[i],
          dueDate: legacyDueDay(anchorDates[i]),
          amount: amounts[i],
        })
        .where(
          and(
            eq(schema.bills.id, ids[i]),
            inArray(schema.bills.householdId, userHouseholdIds),
          ),
        )
        .returning();
      updated.push(...rows);
    }
    return updated;
  });

  getUserBills().refresh();
  getUserHouseholdBills().refresh();
  // See note above — getUserBillsWithPaymentStatus must be refreshed
  // client-side with the caller's selected month.

  return { updatedBills: result, updatedCount: result.length };
});

const deleteBillsValidator = type({
  billId: 'string[]',
});

/**
 * Deletes one or more bills.
 */
export const deleteBills = form(deleteBillsValidator, async (data) => {
  const userHouseholds = await getUserHouseholds();
  const billIds = [...new Set(data['billId'])];

  if (billIds.length === 0) {
    throw new Error('No bill IDs provided');
  }

  const deleted = await db
    .delete(schema.bills)
    .where(
      and(
        inArray(schema.bills.id, billIds),
        inArray(
          schema.bills.householdId,
          userHouseholds.map((h) => h.id),
        ),
      ),
    )
    .returning();

  getUserBills().refresh();
  getUserHouseholdBills().refresh();
  // See note above — getUserBillsWithPaymentStatus must be refreshed
  // client-side with the caller's selected month.

  return { deletedBills: deleted, deletedCount: deleted.length };
});
