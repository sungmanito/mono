/**
 * Recurrence-aware read helpers (SUN-36, part of SUN-5).
 *
 * The read queries no longer assume a bill has exactly one occurrence per
 * calendar month. Instead, for a date window they combine:
 *
 * - the bill's `payments` stubs inside the window - each stub carries the real
 *   occurrence date in `payments.due_date`, and is the source of truth for
 *   that occurrence (it may not sit on the bill's current schedule, e.g. after
 *   a "keep existing stubs" schedule edit, SUN-41); and
 * - the occurrences projected from `anchor_date` + `recurrence` (via the
 *   shared recurrence helper) that don't have a stub yet, so a bill still
 *   shows as upcoming / overdue before its stub has been generated.
 *
 * A quarterly bill therefore only appears in the months it's due, and a
 * weekly bill appears once per occurrence. Status is derived from the
 * occurrence itself, never from the legacy `bills.due_date` day-of-month.
 */
import { fromPostgresInterval, occurrencesBetween } from './recurrence';

export type OccurrenceStatus = 'paid' | 'overdue' | 'upcoming';

/** A half-open `[from, to)` window of UTC calendar days. */
export interface DateWindow {
  from: Date;
  to: Date;
}

/** Today's UTC calendar day - `anchor_date` / `payments.due_date` are dates. */
export function utcToday(now: Date = new Date()): Date {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
}

/** The UTC calendar month containing `date`, as a `[monthStart, nextMonthStart)` window. */
export function monthWindow(date: Date): DateWindow {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  return {
    from: new Date(Date.UTC(year, month, 1)),
    to: new Date(Date.UTC(year, month + 1, 1)),
  };
}

/**
 * Status of a single occurrence: `paid` once the stub has `paidAt`, `overdue`
 * when its date is before today and it's unpaid, otherwise `upcoming`.
 */
export function occurrenceStatus(
  dueDate: Date,
  paidAt: Date | null | undefined,
  today: Date,
): OccurrenceStatus {
  if (paidAt) return 'paid';
  return dueDate.getTime() < utcToday(today).getTime() ? 'overdue' : 'upcoming';
}

type BillLike = {
  id: string;
  anchorDate: Date;
  /** Postgres `interval` text as stored in `bills.recurrence` (`1 mon`, `7 days`). */
  recurrence: string;
};

type PaymentLike = {
  billId: string;
  dueDate: Date;
  paidAt: Date | null;
};

export type BillOccurrence<B, P> = B & {
  /** The stub for this occurrence, or `null` if it hasn't been generated yet. */
  payment: P | null;
  /** The occurrence's due date (UTC midnight). */
  occurrenceDate: Date;
  status: OccurrenceStatus;
};

const dayKey = (date: Date) => date.toISOString().slice(0, 10);

/**
 * Every occurrence of `bills` inside `window`, as one row per occurrence.
 *
 * `payments` should already be limited to the window (rows outside it are
 * ignored). Rows are ordered by occurrence date; ties keep the input order of
 * `bills`, so callers control the secondary sort.
 */
export function billOccurrencesInWindow<
  B extends BillLike,
  P extends PaymentLike,
>(
  bills: readonly B[],
  payments: readonly P[],
  window: DateWindow,
  today: Date = new Date(),
): BillOccurrence<B, P>[] {
  const from = window.from.getTime();
  const to = window.to.getTime();

  const paymentsByBill = new Map<string, P[]>();
  for (const payment of payments) {
    const time = payment.dueDate.getTime();
    if (time < from || time >= to) continue;
    const list = paymentsByBill.get(payment.billId);
    if (list) list.push(payment);
    else paymentsByBill.set(payment.billId, [payment]);
  }

  const rows: { row: BillOccurrence<B, P>; order: number }[] = [];

  bills.forEach((bill, order) => {
    const stubs = paymentsByBill.get(bill.id) ?? [];
    const stubDays = new Set(stubs.map((p) => dayKey(p.dueDate)));

    for (const payment of stubs) {
      rows.push({
        row: {
          ...bill,
          payment,
          occurrenceDate: payment.dueDate,
          status: occurrenceStatus(payment.dueDate, payment.paidAt, today),
        },
        order,
      });
    }

    const projected = occurrencesBetween(
      bill.anchorDate,
      fromPostgresInterval(bill.recurrence),
      window.from,
      window.to,
    );
    for (const date of projected) {
      if (stubDays.has(dayKey(date))) continue;
      rows.push({
        row: {
          ...bill,
          payment: null,
          occurrenceDate: date,
          status: occurrenceStatus(date, null, today),
        },
        order,
      });
    }
  });

  rows.sort(
    (a, b) =>
      a.row.occurrenceDate.getTime() - b.row.occurrenceDate.getTime() ||
      a.order - b.order,
  );

  return rows.map(({ row }) => row);
}

/**
 * Stable per-occurrence key - a bill can now legitimately appear more than
 * once in a window, so `bill.id` alone is no longer unique.
 */
export function occurrenceKey(row: {
  id: string;
  occurrenceDate: Date;
}): string {
  return `${row.id}:${dayKey(row.occurrenceDate)}`;
}
