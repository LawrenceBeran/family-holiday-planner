import { describe, expect, it } from 'vitest';
import { annualSummary, coverage, homeOn, leaveYearStarting, lieuDays, weekdaysPattern, workingHalves, type CoverageInput, type DayChange, type Pattern, type School } from '../src/index.ts';
import { EW, MON_TO_WED, child, employment } from './fixtures.ts';

// Office Mon, Wed, Fri; home Tue and Thu.
const hybrid: Pattern = { ...weekdaysPattern(), home: [[false, true, false, true, false, false, false]] };
const pat = employment({ id: 'e1', personId: 'a1', terms: [{ from: '2015-01-01', pattern: hybrid, allowanceDays: 25 }] });
const jo = employment({ id: 'e2', personId: 'a2', terms: [{ from: '2015-01-01', pattern: MON_TO_WED, allowanceDays: 15 }] });
const school: School = { id: 's1', name: 'Hill', closures: [{ start: '2027-05-31', end: '2027-06-04', kind: 'holiday', title: 'May half term' }] };

function change(over: Partial<DayChange>): DayChange {
  return { id: 'd1', personId: 'a1', start: '2027-06-01', end: '2027-06-01', part: 'full', place: 'office', lieu: false, ...over };
}

function input(over: Partial<CoverageInput> = {}): CoverageInput {
  return {
    start: '2027-05-31',
    end: '2027-06-04',
    children: [child({ id: 'c1', name: 'Sam' })],
    schools: [school],
    enrolments: [{ id: 'en', childId: 'c1', schoolId: 's1', from: '2020-09-01', to: null, attendance: weekdaysPattern() }],
    adults: [
      { personId: 'a1', name: 'Pat', employments: [pat] },
      { personId: 'a2', name: 'Jo', employments: [jo] }
    ],
    bookings: [],
    bankHolidays: { 'england-and-wales': EW },
    householdDivision: 'england-and-wales',
    events: [],
    cover: [],
    ...over
  };
}

const sam = (days: ReturnType<typeof coverage>, date: string) => days.find((d) => d.date === date)!.children[0]!;

describe('home working', () => {
  it('reads home days from the pattern', () => {
    expect(homeOn(hybrid, '2027-06-01')).toBe(true); // Tuesday
    expect(homeOn(hybrid, '2027-06-02')).toBe(false);
    expect(homeOn(weekdaysPattern(), '2027-06-01')).toBe(false);
  });

  it('counts an adult working from home as cover, named separately', () => {
    const days = coverage(input());
    // Tue 1 Jun: Jo works (Mon-Wed), Pat works from home.
    expect(sam(days, '2027-06-01').status).toBe('covered');
    expect(sam(days, '2027-06-01').halves[0]).toMatchObject({ parents: [], home: ['Pat'] });
    // Wed 2 Jun: both at work in the office.
    expect(sam(days, '2027-06-02').status).toBe('gap');
  });

  it('can be switched off for the household', () => {
    const days = coverage(input({ homeWorkingCovers: false }));
    expect(sam(days, '2027-06-01').status).toBe('gap');
    expect(sam(days, '2027-06-01').halves[0]!.home).toEqual(['Pat']);
  });
});

describe('day changes', () => {
  it('moves a home day to the office, or an office day home', () => {
    expect(sam(coverage(input({ dayChanges: [change({ place: 'office' })] })), '2027-06-01').status).toBe('gap');
    expect(sam(coverage(input({ dayChanges: [change({ start: '2027-06-02', end: '2027-06-02', place: 'home' })] })), '2027-06-02').status).toBe('covered');
  });

  it('makes a normally free day a working day, for half a day', () => {
    // Jo does not work Thursdays; an extra morning in the office leaves the afternoon free.
    const days = coverage(input({ adults: [{ personId: 'a2', name: 'Jo', employments: [jo] }], dayChanges: [change({ personId: 'a2', start: '2027-06-03', end: '2027-06-03', part: 'am' })] }));
    expect(sam(days, '2027-06-03').halves.map((h) => h.parents)).toEqual([[], ['Jo']]);
  });

  it('works a bank holiday', () => {
    const w = workingHalves([pat], () => EW, [change({ start: '2027-05-31', end: '2027-05-31' })], 'a1', '2027-05-31');
    expect([...w.entries()]).toEqual([['am', 'office'], ['pm', 'office']]);
    expect(workingHalves([pat], () => EW, [], 'a1', '2027-05-31').size).toBe(0);
  });
});

describe('days in lieu', () => {
  const y = leaveYearStarting('01-01', 2027);
  const bh = change({ start: '2027-05-31', end: '2027-05-31', lieu: true });

  it('gives a day back for a worked bank holiday when marked', () => {
    expect(lieuDays(pat, [bh], EW, y)).toBe(1);
    expect(lieuDays(pat, [{ ...bh, lieu: false }], EW, y)).toBe(0);
    expect(lieuDays(pat, [{ ...bh, start: '2027-06-01', end: '2027-06-01' }], EW, y)).toBe(0); // not a bank holiday
  });

  it('counts only the company-day half', () => {
    const emp = employment({ ...pat, companyDays: [{ title: 'Christmas Eve', monthDay: '12-24', part: 'pm', deducted: false }] });
    expect(lieuDays(emp, [change({ start: '2027-12-24', end: '2027-12-24', lieu: true })], EW, y)).toBe(0.5);
  });

  it('adds lieu days to the year total', () => {
    const base = { employment: pat, bookings: [], adjustments: [], bankHolidays: EW, year: y, today: '2027-01-01' };
    const without = annualSummary(base);
    const withLieu = annualSummary({ ...base, dayChanges: [bh] });
    expect(withLieu.lieu).toBe(1);
    expect(withLieu.remaining - without.remaining).toBe(1);
  });
});
