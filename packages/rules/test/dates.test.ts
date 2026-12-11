import { describe, expect, it } from 'vitest';
import { addDays, addMonths, addYears, dayOfWeek, diffDays, eachDay, isValidDate, leaveYearContaining, leaveYearStarting, mondayOf, monthDayInYear } from '../src/index.ts';

describe('dates', () => {
  it('knows the day of the week', () => {
    expect(dayOfWeek('2026-12-09')).toBe(2); // Wednesday
    expect(dayOfWeek('2027-01-04')).toBe(0); // Monday
    expect(dayOfWeek('2027-01-03')).toBe(6); // Sunday
    expect(mondayOf('2026-12-13')).toBe('2026-12-07');
  });

  it('adds and counts days across month, year and leap boundaries', () => {
    expect(addDays('2027-12-31', 1)).toBe('2028-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(diffDays('2027-01-01', '2028-01-01')).toBe(365);
    expect(eachDay('2027-01-30', '2027-02-02')).toEqual(['2027-01-30', '2027-01-31', '2027-02-01', '2027-02-02']);
    expect(eachDay('2027-01-02', '2027-01-01')).toEqual([]);
  });

  it('rejects invalid dates', () => {
    expect(isValidDate('2027-02-29')).toBe(false);
    expect(isValidDate('2028-02-29')).toBe(true);
    expect(isValidDate('27-1-1')).toBe(false);
  });

  it('adds years with a 29 February birthday landing on 1 March', () => {
    expect(addYears('2012-02-29', 18)).toBe('2030-03-01');
    expect(addYears('2012-02-29', 4)).toBe('2016-02-29');
  });

  it('adds months clamping to month end', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2027-11-15', 3)).toBe('2028-02-15');
    expect(addMonths('2027-03-01', -3)).toBe('2026-12-01');
  });

  it('places month-days in a year', () => {
    expect(monthDayInYear('02-29', 2027)).toBe('2027-02-28');
    expect(monthDayInYear('04-01', 2027)).toBe('2027-04-01');
  });
});

describe('leave years', () => {
  it('finds a calendar leave year', () => {
    expect(leaveYearContaining('01-01', '2027-06-30')).toEqual({ start: '2027-01-01', end: '2027-12-31' });
  });

  it('finds an April leave year from a date before April', () => {
    expect(leaveYearContaining('04-01', '2027-02-01')).toEqual({ start: '2026-04-01', end: '2027-03-31' });
    expect(leaveYearContaining('04-01', '2027-04-01')).toEqual({ start: '2027-04-01', end: '2028-03-31' });
  });

  it('builds a leave year by starting year', () => {
    expect(leaveYearStarting('09-01', 2027)).toEqual({ start: '2027-09-01', end: '2028-08-31' });
  });
});
