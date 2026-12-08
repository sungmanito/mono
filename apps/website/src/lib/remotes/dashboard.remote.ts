import { query } from '$app/server';
import schema from '@sungmanito/db';
import { and, asc, eq, getTableColumns, gte, inArray, lt } from 'drizzle-orm';
import { getUser } from './common.remote';
import { db } from '$lib/server/db';
import { billOccurrencesInWindow, monthWindow } from '$lib/util/occurrences';

/**
 * The current user's bills for the current month, one row per occurrence,
 * with each occurrence's payment stub (if generated yet) and status. See
 * `billOccurrencesInWindow`.
 */
export const getUserHouseholdBills = query(async () => {
  const user = await getUser();
  const today = new Date();
  const window = monthWindow(today);

  const bills = await db
    .select({
      ...getTableColumns(schema.bills),
      householdName: schema.households.name,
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
    .orderBy(asc(schema.bills.billName));

  if (bills.length === 0) return [];

  const payments = await db
    .select()
    .from(schema.payments)
    .where(
      and(
        inArray(
          schema.payments.billId,
          bills.map((b) => b.id),
        ),
        gte(schema.payments.dueDate, window.from),
        lt(schema.payments.dueDate, window.to),
      ),
    );

  return billOccurrencesInWindow(bills, payments, window, today);
});
