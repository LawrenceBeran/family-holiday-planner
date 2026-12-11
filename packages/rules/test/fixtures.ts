import type { BankHoliday, Booking, Child, Employment, Pattern } from '../src/index.ts';
import { weekdaysPattern } from '../src/index.ts';

/** England and Wales bank holidays 2026 to 2028, from the GOV.UK feed. */
export const EW: BankHoliday[] = [
  ['2026-01-01', "New Year's Day"],
  ['2026-04-03', 'Good Friday'],
  ['2026-04-06', 'Easter Monday'],
  ['2026-05-04', 'Early May bank holiday'],
  ['2026-05-25', 'Spring bank holiday'],
  ['2026-08-31', 'Summer bank holiday'],
  ['2026-12-25', 'Christmas Day'],
  ['2026-12-28', 'Boxing Day'],
  ['2027-01-01', "New Year's Day"],
  ['2027-03-26', 'Good Friday'],
  ['2027-03-29', 'Easter Monday'],
  ['2027-05-03', 'Early May bank holiday'],
  ['2027-05-31', 'Spring bank holiday'],
  ['2027-08-30', 'Summer bank holiday'],
  ['2027-12-27', 'Christmas Day'],
  ['2027-12-28', 'Boxing Day'],
  ['2028-01-03', "New Year's Day"]
].map(([date, title]) => ({ date: date!, title: title! }));

export const FULL_TIME: Pattern = weekdaysPattern();

/** Monday to Wednesday only. */
export const MON_TO_WED: Pattern = { anchor: '2024-01-01', weeks: [['full', 'full', 'full', 'off', 'off', 'off', 'off']] };

export function employment(over: Partial<Employment> = {}): Employment {
  return {
    id: 'emp1',
    personId: 'adult1',
    employer: 'Acme',
    startDate: '2015-01-01',
    endDate: null,
    serviceStart: null,
    leaveYearStart: '01-01',
    terms: [{ from: '2015-01-01', pattern: FULL_TIME, allowanceDays: 25 }],
    bankHolidayDivision: 'england-and-wales',
    bankHolidaysIncluded: false,
    companyDays: [],
    serviceAwards: [],
    carryOverCap: 5,
    carryOverExpiry: { kind: 'fixed', monthDay: '03-31' },
    parentalWholeWeeks: true,
    parentalWeeksPerYearCap: 4,
    ...over
  };
}

let n = 0;
export function booking(start: string, end: string, over: Partial<Booking> = {}): Booking {
  n++;
  return {
    id: `b${n}`,
    personId: 'adult1',
    type: 'annual',
    start,
    end,
    startHalf: 'am',
    endHalf: 'pm',
    status: 'approved',
    childId: null,
    notes: null,
    ...over
  };
}

export function child(over: Partial<Child> = {}): Child {
  return { id: 'child1', name: 'Sam', dateOfBirth: '2015-05-15', disabilityAward: false, ...over };
}
