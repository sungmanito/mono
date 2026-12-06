import {
  DEFAULT_RECURRENCE,
  MAX_ANCHOR_DAY,
  RECURRENCE_PRESETS,
  formatAnchorDate,
  formatDuration,
  nextOccurrenceOnOrAfter,
  parseDuration,
  type RecurrencePreset,
} from '$lib/util/recurrence';

/** Units offered by the custom "every N ..." control. Weeks become days. */
export type CustomUnit = 'day' | 'week' | 'month' | 'year';

export const CUSTOM_UNITS: readonly { value: CustomUnit; label: string }[] = [
  { value: 'day', label: 'days' },
  { value: 'week', label: 'weeks' },
  { value: 'month', label: 'months' },
  { value: 'year', label: 'years' },
] as const;

export type PickerMode = RecurrencePreset['id'] | 'custom';

export interface PickerSelection {
  mode: PickerMode;
  /** Custom "every N" count - pre-filled even for presets. */
  count: number;
  /** Custom unit - pre-filled even for presets. */
  unit: CustomUnit;
}

/**
 * Work out which picker option an ISO-8601 recurrence corresponds to. A preset
 * value selects that preset; anything else valid opens the custom control.
 * Unparseable values fall back to the monthly default.
 */
export function selectionFromRecurrence(
  recurrence: string | null | undefined,
): PickerSelection {
  let iso = DEFAULT_RECURRENCE;
  let duration = parseDuration(DEFAULT_RECURRENCE);
  try {
    if (recurrence) {
      duration = parseDuration(recurrence);
      iso = formatDuration(duration);
    }
  } catch {
    // Invalid input -> monthly default, matching the column default.
  }

  const custom: Pick<PickerSelection, 'count' | 'unit'> =
    duration.unit === 'day' && duration.count % 7 === 0
      ? { count: duration.count / 7, unit: 'week' }
      : { count: duration.count, unit: duration.unit };

  const preset = RECURRENCE_PRESETS.find((p) => p.iso === iso);
  return { mode: preset ? preset.id : 'custom', ...custom };
}

/**
 * Build the canonical ISO-8601 recurrence for a custom "every N unit". Weeks
 * are stored as days (`P{7n}D`). Returns `null` when N isn't an integer >= 1.
 */
export function customToRecurrence(
  count: number,
  unit: CustomUnit,
): string | null {
  if (!Number.isInteger(count) || count < 1) return null;
  if (unit === 'week') return formatDuration({ unit: 'day', count: count * 7 });
  return formatDuration({ unit, count });
}

/** The ISO-8601 recurrence a picker mode emits. */
export function recurrenceForSelection(
  selection: PickerSelection,
): string | null {
  if (selection.mode === 'custom') {
    return customToRecurrence(selection.count, selection.unit);
  }
  const preset = RECURRENCE_PRESETS.find((p) => p.id === selection.mode);
  return preset ? preset.iso : null;
}

/**
 * Monthly bills keep today's UX - pick a day of the month - rather than a full
 * first-due date.
 */
export function usesDayOfMonth(recurrence: string): boolean {
  return recurrence === DEFAULT_RECURRENCE;
}

/** The viewer's local calendar day, as a UTC-midnight Date. */
export function localToday(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

/**
 * The next `YYYY-MM-DD` falling on `day` of the month, on or after `today`
 * (this month if that day hasn't passed yet, otherwise next month).
 */
export function nextAnchorForDay(
  day: number,
  today: Date = localToday(),
): string {
  if (!Number.isInteger(day) || day < 1 || day > MAX_ANCHOR_DAY) {
    throw new RangeError(`Day must be between 1 and ${MAX_ANCHOR_DAY}`);
  }
  const thisMonth = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), day),
  );
  return formatAnchorDate(nextOccurrenceOnOrAfter(thisMonth, 'P1M', today));
}

/** Day-of-month of a `YYYY-MM-DD` string, or `null` if it isn't one. */
export function anchorDay(
  anchorDate: string | null | undefined,
): number | null {
  const match = /^\d{4}-\d{2}-(\d{2})$/.exec(anchorDate ?? '');
  return match ? Number(match[1]) : null;
}
