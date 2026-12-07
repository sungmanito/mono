import { describe, expect, it } from 'vitest';
import {
  billOccurrencesInWindow,
  monthWindow,
  occurrenceKey,
  occurrenceStatus,
  utcToday,
} from './occurrences';

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const days = (rows: { occurrenceDate: Date }[]) =>
  rows.map((r) => r.occurrenceDate.toISOString().slice(0, 10));

const bill = (id: string, anchor: string, recurrence: string) => ({
  id,
  billName: id,
  anchorDate: d(anchor),
  recurrence,
});

const payment = (billId: string, due: string, paidAt: Date | null = null) => ({
  id: `${billId}-${due}`,
  billId,
  dueDate: d(due),
  paidAt,
});

describe('monthWindow', () => {
  it('spans the UTC calendar month', () => {
    expect(monthWindow(new Date('2026-12-07T23:59:00Z'))).toEqual({
      from: d('2026-12-01'),
      to: d('2027-01-01'),
    });
  });
});

describe('utcToday', () => {
  it('truncates to UTC midnight', () => {
    expect(utcToday(new Date('2026-12-07T18:30:00Z'))).toEqual(d('2026-12-07'));
  });
});

describe('occurrenceStatus', () => {
  const today = new Date('2026-12-07T15:00:00Z');
  it('is paid once paidAt is set, even if past', () => {
    expect(occurrenceStatus(d('2026-12-01'), new Date(), today)).toBe('paid');
  });
  it('is overdue before today when unpaid', () => {
    expect(occurrenceStatus(d('2026-12-06'), null, today)).toBe('overdue');
  });
  it('is upcoming on and after today', () => {
    expect(occurrenceStatus(d('2026-12-07'), null, today)).toBe('upcoming');
    expect(occurrenceStatus(d('2026-12-20'), null, today)).toBe('upcoming');
  });
});

describe('billOccurrencesInWindow', () => {
  const december = monthWindow(d('2026-12-01'));
  const today = d('2026-12-10');

  it('gives a monthly bill exactly one row, merged with its stub', () => {
    const rent = bill('rent', '2026-01-05', '1 mon');
    const stub = payment('rent', '2026-12-05', new Date('2026-12-04'));
    const rows = billOccurrencesInWindow([rent], [stub], december, today);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: 'rent',
      payment: stub,
      status: 'paid',
    });
    expect(days(rows)).toEqual(['2026-12-05']);
  });

  it('projects a monthly occurrence with no stub yet', () => {
    const rows = billOccurrencesInWindow(
      [bill('water', '2026-01-20', '1 mon')],
      [],
      december,
      today,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ payment: null, status: 'upcoming' });
    expect(days(rows)).toEqual(['2026-12-20']);
  });

  it('only shows a quarterly bill in the months it is due', () => {
    const insurance = bill('insurance', '2026-01-15', '3 mons');
    expect(
      billOccurrencesInWindow(
        [insurance],
        [],
        monthWindow(d('2026-11-01')),
        today,
      ),
    ).toEqual([]);
    expect(
      days(
        billOccurrencesInWindow(
          [insurance],
          [],
          monthWindow(d('2026-10-01')),
          today,
        ),
      ),
    ).toEqual(['2026-10-15']);
  });

  it('shows every occurrence of a weekly bill', () => {
    const groceries = bill('groceries', '2026-11-30', '7 days');
    const rows = billOccurrencesInWindow(
      [groceries],
      [payment('groceries', '2026-12-07', new Date())],
      december,
      today,
    );
    expect(days(rows)).toEqual([
      '2026-12-07',
      '2026-12-14',
      '2026-12-21',
      '2026-12-28',
    ]);
    expect(rows.map((r) => r.status)).toEqual([
      'paid',
      'upcoming',
      'upcoming',
      'upcoming',
    ]);
    expect(new Set(rows.map(occurrenceKey)).size).toBe(rows.length);
  });

  it('keeps stubs that are off the current schedule', () => {
    // e.g. a "keep existing stubs" schedule edit (SUN-41)
    const rows = billOccurrencesInWindow(
      [bill('phone', '2026-01-10', '1 mon')],
      [payment('phone', '2026-12-03')],
      december,
      today,
    );
    expect(days(rows)).toEqual(['2026-12-03', '2026-12-10']);
    expect(rows.map((r) => r.status)).toEqual(['overdue', 'upcoming']);
  });

  it('ignores stubs outside the window and occurrences before the anchor', () => {
    const rows = billOccurrencesInWindow(
      [bill('gym', '2027-01-05', '1 mon')],
      [payment('gym', '2026-11-05')],
      december,
      today,
    );
    expect(rows).toEqual([]);
  });

  it('orders by occurrence date, then by input order', () => {
    const rows = billOccurrencesInWindow(
      [
        bill('b', '2026-01-05', '1 mon'),
        bill('a', '2026-01-05', '1 mon'),
        bill('c', '2026-01-01', '1 mon'),
      ],
      [],
      december,
      today,
    );
    expect(rows.map((r) => r.id)).toEqual(['c', 'b', 'a']);
  });
});
