import { type } from 'arktype';
import { base } from './common';

export const baseBillValidator = type({
  id: base.ulid,
  name: 'string',
  recurrence: base.recurrence,
  anchorDate: base.anchorDate,
  householdId: base.ulid,
  'notes?': 'string',
  'amount?': 'number>0',
  currency: base.currency.default('USD'),
});

export const newBillValidator = baseBillValidator.omit('id');
