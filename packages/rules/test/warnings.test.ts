import { describe, expect, it } from 'vitest';
import { annualSummary, annualWarnings, employmentGapWarnings, leaveYearStarting, overlapWarnings, sortWarnings, termTimeWarnings, weekdaysPattern, type FamilyEvent } from '../src/index.ts';
import { EW, booking, child, employment } from './fixtures.ts';

const ctx = {
  schools: [{ id: 's1', name: 'Hill', closures: [{ start: '2027-07-22', end: '2027-09-01', kind: 'holiday' as const, title: 'Summer' }] }],
  enrolments: [{ id: 'e', childId: 'c1', schoolId: 's1', from: '2026-09-01', to: null, attendance: weekdaysPattern() }],
  bankHolidays: { 'england-and-wales': EW },
  householdDivision: 'england-and-wales' as const
};
const kids = [child({ id: 'c1', name: 'Sam' })];
const trip = (start: string, end: string): FamilyEvent => ({ id: 't', title: 'Cornwall', kind: 'family-trip', start, end, personIds: [], blocksCover: false, childAway: false });

describe('term-time trips', () => {
  it('flags a family trip that overlaps term, with sessions and fine rules', () => {
    const w = termTimeWarnings([trip('2027-07-19', '2027-07-30')], kids, ctx);
    expect(w).toHaveLength(1);
    expect(w[0]!.message).toContain('6 sessions (3 days, from 2027-07-19)');
    expect(w[0]!.message).toContain('GBP 80');
  });

  it('says nothing for a trip inside the holidays', () => {
    expect(termTimeWarnings([trip('2027-07-26', '2027-08-06')], kids, ctx)).toEqual([]);
  });

  it('only checks the children listed on the trip', () => {
    const t = { ...trip('2027-07-19', '2027-07-30'), personIds: ['someone-else', 'adult1'] };
    // No children listed: all children assumed to go.
    expect(termTimeWarnings([t], kids, ctx)).toHaveLength(1);
    expect(termTimeWarnings([{ ...t, personIds: ['c2'] }], [...kids, child({ id: 'c2', name: 'Alex' })], ctx)).toEqual([]);
  });
});

describe('annual warnings', () => {
  const year = leaveYearStarting('01-01', 2027);
  it('flags over-booking and carry-over about to expire', () => {
    const s = annualSummary({
      employment: employment({ terms: [{ from: '2015-01-01', pattern: weekdaysPattern(), allowanceDays: 2 }] }),
      bookings: [booking('2027-08-02', '2027-08-06')],
      adjustments: [{ id: 'c', personId: 'adult1', leaveYearStart: '2027-01-01', kind: 'carried', days: 2, expiry: '2027-03-31' }],
      bankHolidays: EW,
      year,
      today: '2027-02-15'
    });
    const w = annualWarnings(s, 'Pat', '2027-02-15');
    expect(w.map((x) => x.code).sort()).toEqual(['annual-over', 'carry-expiring']);
  });

  it('reports expired carry-over as information', () => {
    const s = annualSummary({
      employment: employment(),
      bookings: [],
      adjustments: [{ id: 'c', personId: 'adult1', leaveYearStart: '2027-01-01', kind: 'carried', days: 2, expiry: '2027-03-31' }],
      bankHolidays: EW,
      year,
      today: '2027-05-01'
    });
    expect(annualWarnings(s, 'Pat', '2027-05-01').map((x) => [x.code, x.severity])).toEqual([['carry-expired', 'info']]);
  });
});

describe('overlaps and sorting', () => {
  it('flags overlapping bookings for one person but not touching half days', () => {
    const a = booking('2027-08-02', '2027-08-04', { endHalf: 'am' });
    const b = booking('2027-08-04', '2027-08-06', { startHalf: 'pm' });
    const c = booking('2027-08-05', '2027-08-05');
    expect(overlapWarnings([a, b], {})).toEqual([]);
    expect(overlapWarnings([a, b, c], { adult1: 'Pat' })).toHaveLength(1);
  });

  it('puts errors first', () => {
    const sorted = sortWarnings([
      { code: 'a', severity: 'info', message: '' },
      { code: 'b', severity: 'error', message: '' },
      { code: 'c', severity: 'warning', message: '' }
    ]);
    expect(sorted.map((w) => w.code)).toEqual(['b', 'c', 'a']);
  });
});

describe('employment gaps', () => {
  it('flags a last job with an end date, but not one that ended in the past', () => {
    const emp = (endDate: string | null) => [employment({ id: 'e1', personId: 'a1', endDate })];
    expect(employmentGapWarnings([{ id: 'a1', name: 'Pat' }], emp('2027-03-31'), '2026-12-11').map((w) => w.code)).toEqual(['no-next-job']);
    expect(employmentGapWarnings([{ id: 'a1', name: 'Pat' }], emp('2026-03-31'), '2026-12-11')).toEqual([]);
    expect(employmentGapWarnings([{ id: 'a1', name: 'Pat' }], emp(null), '2026-12-11')).toEqual([]);
  });
});
