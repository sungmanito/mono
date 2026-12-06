import { type } from 'arktype';
import {
  MAX_ANCHOR_DAY,
  formatDuration,
  parseAnchorDate,
  parseDuration,
} from '$lib/util/recurrence';

export const ulidValidator = type('string & /^[0-9A-HJKMNP-TV-Z]{26}$/');

/**
 * A bill's recurrence as an ISO-8601 duration (`P1M`, `P3M`, `P14D`, ...).
 * Rejects `n < 1`, non-integer counts, time components and mixed units, then
 * normalizes to the canonical form (`P2W` -> `P14D`).
 */
export const recurrenceValidator = type('string')
  .narrow((value, ctx) => {
    try {
      parseDuration(value);
      return true;
    } catch {
      return ctx.mustBe(
        'a whole-day ISO-8601 duration with one unit (e.g. P1M, P3M, P14D)',
      );
    }
  })
  .pipe((value) => formatDuration(parseDuration(value)));

/**
 * A bill's anchor (first-due) date as `YYYY-MM-DD`, day-of-month 1-28 to
 * match the `bills_anchor_day_chk` constraint. Parses to a UTC-midnight Date.
 */
export const anchorDateValidator = type('string')
  .narrow((value, ctx) => {
    try {
      parseAnchorDate(value);
      return true;
    } catch {
      return ctx.mustBe(
        `a YYYY-MM-DD date on day 1-${MAX_ANCHOR_DAY} of the month`,
      );
    }
  })
  .pipe((value) => parseAnchorDate(value));

export const optionalISODateValidator = type(
  /^\d{4}-\d{2}-\d{2}((?:T|\s)\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})?)?$/,
)
  .or('undefined')
  .or('Date')
  .narrow((value) => {
    if (value === undefined) return true;
    if (value instanceof Date) {
      return !isNaN(value.getTime());
    }
    // For string values, verify the date is actually valid
    const date = new Date(value);
    return !isNaN(date.getTime());
  });
