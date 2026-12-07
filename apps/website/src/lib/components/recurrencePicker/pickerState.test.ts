import { describe, expect, it } from 'vitest';
import {
  anchorDay,
  customToRecurrence,
  localToday,
  nextAnchorForDay,
  recurrenceForSelection,
  selectionFromRecurrence,
  usesDayOfMonth,
} from './pickerState';
import { RECURRENCE_PRESETS } from '$lib/util/recurrence';

const utc = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe('selectionFromRecurrence', () => {
  it('selects the matching preset', () => {
    for (const preset of RECURRENCE_PRESETS) {
      expect(selectionFromRecurrence(preset.iso).mode).toBe(preset.id);
    }
  });

  it('treats P2W as the biweekly preset', () => {
    expect(selectionFromRecurrence('P2W').mode).toBe('biweekly');
  });

  it('opens custom for non-preset values, expressing whole weeks as weeks', () => {
    expect(selectionFromRecurrence('P21D')).toEqual({
      mode: 'custom',
      count: 3,
      unit: 'week',
    });
    expect(selectionFromRecurrence('P10D')).toEqual({
      mode: 'custom',
      count: 10,
      unit: 'day',
    });
    expect(selectionFromRecurrence('P4M')).toEqual({
      mode: 'custom',
      count: 4,
      unit: 'month',
    });
    expect(selectionFromRecurrence('P2Y')).toEqual({
      mode: 'custom',
      count: 2,
      unit: 'year',
    });
  });

  it('falls back to monthly for missing or invalid values', () => {
    expect(selectionFromRecurrence(undefined).mode).toBe('monthly');
    expect(selectionFromRecurrence('garbage').mode).toBe('monthly');
    expect(selectionFromRecurrence('P0M').mode).toBe('monthly');
  });
});

describe('customToRecurrence', () => {
  it('builds canonical ISO durations, weeks as days', () => {
    expect(customToRecurrence(10, 'day')).toBe('P10D');
    expect(customToRecurrence(3, 'week')).toBe('P21D');
    expect(customToRecurrence(4, 'month')).toBe('P4M');
    expect(customToRecurrence(2, 'year')).toBe('P2Y');
  });

  it('rejects N < 1 and non-integer N', () => {
    expect(customToRecurrence(0, 'month')).toBeNull();
    expect(customToRecurrence(-1, 'day')).toBeNull();
    expect(customToRecurrence(1.5, 'year')).toBeNull();
    expect(customToRecurrence(NaN, 'week')).toBeNull();
  });
});

describe('recurrenceForSelection', () => {
  it('returns the preset ISO value or the custom duration', () => {
    expect(
      recurrenceForSelection({ mode: 'quarterly', count: 1, unit: 'month' }),
    ).toBe('P3M');
    expect(
      recurrenceForSelection({ mode: 'custom', count: 5, unit: 'week' }),
    ).toBe('P35D');
  });
});

describe('usesDayOfMonth', () => {
  it('is only true for monthly', () => {
    expect(usesDayOfMonth('P1M')).toBe(true);
    expect(usesDayOfMonth('P3M')).toBe(false);
    expect(usesDayOfMonth('P14D')).toBe(false);
  });
});

describe('nextAnchorForDay', () => {
  it('uses this month when the day has not passed', () => {
    expect(nextAnchorForDay(16, utc('2026-11-10'))).toBe('2026-11-16');
    expect(nextAnchorForDay(10, utc('2026-11-10'))).toBe('2026-11-10');
  });

  it('rolls to next month (and year) when the day has passed', () => {
    expect(nextAnchorForDay(5, utc('2026-11-10'))).toBe('2026-12-05');
    expect(nextAnchorForDay(1, utc('2026-12-31'))).toBe('2027-01-01');
  });

  it('rejects days outside 1-28', () => {
    expect(() => nextAnchorForDay(0)).toThrow(RangeError);
    expect(() => nextAnchorForDay(29)).toThrow(RangeError);
  });
});

describe('localToday', () => {
  it("keeps the viewer's local calendar day", () => {
    const now = new Date(2026, 10, 16, 23, 59);
    expect(localToday(now)).toEqual(utc('2026-11-16'));
  });
});

describe('anchorDay', () => {
  it('reads the day of a YYYY-MM-DD string', () => {
    expect(anchorDay('2026-11-16')).toBe(16);
    expect(anchorDay('')).toBeNull();
    expect(anchorDay(undefined)).toBeNull();
  });
});
