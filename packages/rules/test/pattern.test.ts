import { describe, expect, it } from 'vitest';
import { daysPerWeek, partOn, statutoryMinimumDays, validatePattern, workedDays, type Pattern } from '../src/index.ts';
import { FULL_TIME, MON_TO_WED } from './fixtures.ts';

const NINE_DAY_FORTNIGHT: Pattern = {
  anchor: '2027-01-04',
  weeks: [
    ['full', 'full', 'full', 'full', 'full', 'off', 'off'],
    ['full', 'full', 'full', 'full', 'off', 'off', 'off']
  ]
};

describe('working patterns', () => {
  it('reads a repeating two-week cycle from its anchor, forwards and backwards', () => {
    expect(partOn(NINE_DAY_FORTNIGHT, '2027-01-08')).toBe('full'); // week 1 Friday
    expect(partOn(NINE_DAY_FORTNIGHT, '2027-01-15')).toBe('off'); // week 2 Friday
    expect(partOn(NINE_DAY_FORTNIGHT, '2027-01-22')).toBe('full'); // week 1 again
    expect(partOn(NINE_DAY_FORTNIGHT, '2027-01-01')).toBe('off'); // the week before the anchor is week 2
  });

  it('averages days per week, counting half days as 0.5', () => {
    expect(daysPerWeek(FULL_TIME)).toBe(5);
    expect(daysPerWeek(NINE_DAY_FORTNIGHT)).toBe(4.5);
    expect(daysPerWeek({ anchor: '2027-01-04', weeks: [['full', 'full', 'full', 'full', 'am', 'off', 'off']] })).toBe(4.5);
  });

  it('gives the GOV.UK statutory minimum, pro rata and capped at 28 days', () => {
    expect(statutoryMinimumDays(FULL_TIME)).toBe(28);
    expect(statutoryMinimumDays(MON_TO_WED)).toBe(16.8); // GOV.UK example: 3 days a week
    expect(statutoryMinimumDays({ anchor: '2027-01-04', weeks: [['full', 'full', 'full', 'full', 'full', 'full', 'off']] })).toBe(28);
  });

  it('validates the week shape', () => {
    expect(validatePattern({ anchor: '2027-01-04', weeks: [['full']] })).toHaveLength(1);
    expect(validatePattern({ anchor: '2027-01-04', weeks: [] })).toHaveLength(1);
    expect(validatePattern(FULL_TIME)).toEqual([]);
  });

  it('lists worked days in a range', () => {
    expect(workedDays(MON_TO_WED, '2027-01-04', '2027-01-10').map((d) => d.date)).toEqual(['2027-01-04', '2027-01-05', '2027-01-06']);
  });
});
