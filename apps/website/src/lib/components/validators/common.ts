import { type } from 'arktype';
import { anchorDateValidator, recurrenceValidator } from '$lib/typesValidators';

export const base = type.module({
  ulid: 'string & /^[0-9A-HJKMNP-TV-Z]{26}$/',
  recurrence: recurrenceValidator,
  anchorDate: anchorDateValidator,
  currency: 'string & /[A-Z]{3}/',
});
