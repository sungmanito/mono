import {
  anchorDateValidator,
  recurrenceValidator,
  ulidValidator as ulid,
} from './typesValidators';
import { baseBillValidator } from './components/validators/bills';
import { type } from 'arktype';
import { describe, it, expect } from 'vitest';

describe('ulid arktype validator', () => {
  it('accepts valid ULID ids', () => {
    // Some valid ULIDs
    const valid = [
      '01H7FQY9ZJ8Q2X4V7K2Q8YB6QG',
      '01ARYZ6S41TSV4RRFFQ69G5FAV',
      '7ZZZZZZZZZZZZZZZZZZZZZZZZZ',
      '00000000000000000000000000',
    ];
    for (const id of valid) {
      expect(() => ulid.assert(id)).not.toThrow();
    }
  });

  it('rejects invalid ULID ids', () => {
    // Too short, too long, invalid chars, lowercase, ambiguous chars
    const invalid = [
      '01H7FQY9ZJ8Q2X4V7K2Q8YB6Q', // 25 chars
      '01H7FQY9ZJ8Q2X4V7K2Q8YB6QGG', // 27 chars
      '01H7FQY9ZJ8Q2X4V7K2Q8YB6Q!', // invalid char !
      '01h7fqy9zj8q2x4v7k2q8yb6qg', // lowercase
      '01H7FQY9ZJ8Q2X4V7K2Q8YB6QI', // contains I
      '01H7FQY9ZJ8Q2X4V7K2Q8YB6QL', // contains L
      '01H7FQY9ZJ8Q2X4V7K2Q8YB6QO', // contains O
      '01H7FQY9ZJ8Q2X4V7K2Q8YB6QU', // contains U
    ];
    for (const id of invalid) {
      expect(() => ulid.assert(id)).toThrow();
    }
  });
});

describe('recurrence arktype validator', () => {
  it.each(['P1M', 'P3M', 'P1Y', 'P7D', 'P14D', 'P10D', 'P5Y'])(
    'accepts %s',
    (value) => {
      expect(recurrenceValidator(value)).toBe(value);
    },
  );

  it('normalizes weeks to days', () => {
    expect(recurrenceValidator('P2W')).toBe('P14D');
  });

  it.each([
    ['N < 1', 'P0M'],
    ['negative N', 'P-1M'],
    ['non-integer N', 'P1.5M'],
    ['bare P', 'P'],
    ['time component', 'PT1H'],
    ['mixed units', 'P1Y2M'],
    ['interval literal', '1 mon'],
    ['empty', ''],
  ])('rejects %s', (_label, value) => {
    expect(recurrenceValidator(value)).toBeInstanceOf(type.errors);
  });
});

describe('anchorDate arktype validator', () => {
  it('parses a valid anchor date to UTC midnight', () => {
    expect(anchorDateValidator('2026-11-16')).toEqual(
      new Date('2026-11-16T00:00:00.000Z'),
    );
  });

  it.each([
    ['anchor day > 28', '2026-11-29'],
    ['last day of month', '2026-01-31'],
    ['impossible date', '2026-02-30'],
    ['bare day number', '16'],
    ['empty', ''],
  ])('rejects %s', (_label, value) => {
    expect(anchorDateValidator(value)).toBeInstanceOf(type.errors);
  });
});

describe('baseBillValidator', () => {
  const bill = {
    id: '01H7FQY9ZJ8Q2X4V7K2Q8YB6QG',
    name: 'Water',
    householdId: '01ARYZ6S41TSV4RRFFQ69G5FAV',
    recurrence: 'P2M',
    anchorDate: '2026-11-16',
  };

  it('accepts a bill with a recurrence and anchor date', () => {
    const result = baseBillValidator(bill);
    expect(result).not.toBeInstanceOf(type.errors);
  });

  it('rejects a bad recurrence or anchor date', () => {
    expect(baseBillValidator({ ...bill, recurrence: 'P0D' })).toBeInstanceOf(
      type.errors,
    );
    expect(
      baseBillValidator({ ...bill, anchorDate: '2026-11-30' }),
    ).toBeInstanceOf(type.errors);
  });
});
