import { describe, expect, it } from 'vitest';
import {
  childYearOf,
  nearestCleanWeek,
  parentalBookingWeeks,
  parentalEntitlementEnds,
  parentalRequestBy,
  parentalSummary,
  type Booking
} from '../src/index.ts';
import { EW, MON_TO_WED, booking, child, employment } from './fixtures.ts';

const pl = (start: string, end: string, over: Partial<Booking> = {}) => booking(start, end, { type: 'parental', childId: 'child1', ...over });

function summary(bookings: Booking[], opts: { today?: string; priorWeeks?: number; emp?: ReturnType<typeof employment>; kid?: ReturnType<typeof child> } = {}) {
  return parentalSummary({
    personId: 'adult1',
    child: opts.kid ?? child(),
    employment: opts.emp ?? employment(),
    bookings,
    bankHolidays: EW,
    priorWeeks: opts.priorWeeks ?? 0,
    today: opts.today ?? '2027-01-01'
  });
}

const codes = (s: ReturnType<typeof summary>) => s.warnings.map((w) => w.code);

describe('child-years and age limit', () => {
  it('runs the child-year from the birthday, not the leave year', () => {
    expect(childYearOf(child(), '2027-05-14')).toEqual({ index: 11, start: '2026-05-15', end: '2027-05-14' });
    expect(childYearOf(child(), '2027-05-15')).toEqual({ index: 12, start: '2027-05-15', end: '2028-05-14' });
    expect(childYearOf(child(), '2015-05-15').index).toBe(0);
  });

  it('ends the entitlement the day before the 18th birthday', () => {
    expect(parentalEntitlementEnds(child())).toBe('2033-05-14');
  });
});

describe('whole-week rule', () => {
  it('counts a Monday-to-Friday block as one week', () => {
    const r = parentalBookingWeeks(pl('2027-08-02', '2027-08-06'), employment(), child(), EW);
    expect(r).toMatchObject({ weeks: 1, valid: true, wholeWeeks: true });
  });

  it('accepts Monday to Sunday and multi-week blocks', () => {
    expect(parentalBookingWeeks(pl('2027-08-02', '2027-08-15'), employment(), child(), EW).weeks).toBe(2);
  });

  it('rejects part weeks and half days', () => {
    expect(parentalBookingWeeks(pl('2027-08-03', '2027-08-06'), employment(), child(), EW).valid).toBe(false);
    expect(parentalBookingWeeks(pl('2027-08-02', '2027-08-05'), employment(), child(), EW).valid).toBe(false);
    expect(parentalBookingWeeks(pl('2027-08-02', '2027-08-06', { endHalf: 'am' }), employment(), child(), EW).valid).toBe(false);
    expect(codes(summary([pl('2027-08-03', '2027-08-06')]))).toContain('parental-not-whole-weeks');
  });

  it('charges a part-timer a whole week for a week block', () => {
    const pt = employment({ terms: [{ from: '2015-01-01', pattern: MON_TO_WED, allowanceDays: 15 }] });
    expect(parentalBookingWeeks(pl('2027-08-02', '2027-08-06'), pt, child(), EW).weeks).toBe(1);
  });

  it('still charges a whole week when a bank holiday falls inside, and warns with a cleaner week', () => {
    const s = summary([pl('2027-08-30', '2027-09-03')]);
    expect(s.bookedWeeks).toBe(1);
    const w = s.warnings.find((x) => x.code === 'parental-bank-holiday');
    expect(w?.message).toContain('Summer bank holiday');
    expect(w?.message).toContain('2027-09-06');
  });

  it('finds the nearest week with no bank holiday', () => {
    expect(nearestCleanWeek('2027-05-31', EW)).toBe('2027-06-07');
    expect(nearestCleanWeek('2027-03-29', EW)).toBe('2027-04-05');
  });
});

describe('days allowed', () => {
  it('counts days as a fraction of the normal week when the employer allows days', () => {
    const emp = employment({ parentalWholeWeeks: false });
    expect(parentalBookingWeeks(pl('2027-08-03', '2027-08-05'), emp, child(), EW).weeks).toBeCloseTo(0.6);
    // Bank holiday Monday is not counted when booking in days.
    expect(parentalBookingWeeks(pl('2027-08-30', '2027-09-01'), emp, child(), EW).weeks).toBeCloseTo(0.4);
  });

  it('allows days for a child getting DLA, PIP or AFIP', () => {
    const r = parentalBookingWeeks(pl('2027-08-03', '2027-08-04'), employment(), child({ disabilityAward: true }), EW);
    expect(r.wholeWeeks).toBe(false);
    expect(r.valid).toBe(true);
    expect(r.weeks).toBeCloseTo(0.4);
  });

  it('uses the average week for a part-timer booking days', () => {
    const pt = employment({ parentalWholeWeeks: false, terms: [{ from: '2015-01-01', pattern: MON_TO_WED, allowanceDays: 15 }] });
    expect(parentalBookingWeeks(pl('2027-08-02', '2027-08-03'), pt, child(), EW).weeks).toBeCloseTo(2 / 3);
  });
});

describe('caps', () => {
  const fiveWeeks = [
    ['2027-06-07', '2027-06-11'],
    ['2027-06-14', '2027-06-18'],
    ['2027-06-21', '2027-06-25'],
    ['2027-06-28', '2027-07-02'],
    ['2027-07-05', '2027-07-09']
  ].map(([s, e], i) => pl(s!, e!, { id: `w${i}` }));

  it('blocks a fifth week in one child-year', () => {
    const s = summary(fiveWeeks);
    expect(s.byChildYear).toEqual([{ childYearIndex: 12, childYearStart: '2027-05-15', weeks: 5 }]);
    const w = s.warnings.filter((x) => x.code === 'parental-year-cap');
    expect(w).toHaveLength(1);
    expect(w[0]!.bookingId).toBe('w4');
  });

  it('allows four weeks', () => {
    expect(codes(summary(fiveWeeks.slice(0, 4)))).not.toContain('parental-year-cap');
  });

  it('respects an employer cap above four', () => {
    expect(codes(summary(fiveWeeks, { emp: employment({ parentalWeeksPerYearCap: 5 }) }))).not.toContain('parental-year-cap');
  });

  it('splits a week straddling a birthday across two child-years', () => {
    const kid = child({ dateOfBirth: '2020-08-04' }); // Wednesday 4 Aug 2027 is the 7th birthday
    const r = parentalBookingWeeks(pl('2027-08-02', '2027-08-06'), employment(), kid, EW);
    expect(r.allocations.map((a) => [a.childYearIndex, Number(a.weeks.toFixed(2))])).toEqual([
      [6, 0.4],
      [7, 0.6]
    ]);
  });

  it('counts weeks used with a previous employer towards the 18', () => {
    const s = summary(fiveWeeks.slice(0, 4), { priorWeeks: 15 });
    expect(s.usedWeeks).toBe(19);
    expect(s.remainingWeeks).toBe(0);
    expect(codes(s)).toContain('parental-total-cap');
  });

  it('reports remaining weeks (GOV.UK example: 10 used leaves 8)', () => {
    expect(summary([], { priorWeeks: 10 }).remainingWeeks).toBe(8);
  });

  it('rejects leave after the day before the 18th birthday', () => {
    const kid = child({ dateOfBirth: '2009-09-01' });
    expect(codes(summary([pl('2027-08-30', '2027-09-03')], { kid }))).toContain('parental-over-age');
    expect(codes(summary([pl('2027-08-23', '2027-08-27')], { kid }))).not.toContain('parental-over-age');
  });

  it('ignores cancelled bookings and other children', () => {
    const s = summary([pl('2027-08-02', '2027-08-06', { status: 'cancelled' }), pl('2027-08-09', '2027-08-13', { childId: 'other' })]);
    expect(s.bookedWeeks).toBe(0);
  });
});

describe('notice', () => {
  it('sets the request-by date 21 days before the start', () => {
    expect(parentalRequestBy(pl('2027-08-02', '2027-08-06'))).toBe('2027-07-12');
  });

  it('warns when a planned booking has missed its notice date', () => {
    expect(codes(summary([pl('2027-08-02', '2027-08-06', { status: 'planned' })], { today: '2027-07-20' }))).toContain('parental-notice-passed');
  });

  it('reminds when the notice date is close', () => {
    expect(codes(summary([pl('2027-08-02', '2027-08-06', { status: 'planned' })], { today: '2027-07-01' }))).toContain('parental-notice-due');
  });

  it('says nothing once requested or approved', () => {
    const s = summary([pl('2027-08-02', '2027-08-06', { status: 'requested' })], { today: '2027-07-20' });
    expect(codes(s).filter((c) => c.startsWith('parental-notice'))).toEqual([]);
  });
});

describe('current child-year', () => {
  it('reports weeks used in the child-year containing today', () => {
    const s = summary([pl('2027-06-07', '2027-06-11')], { today: '2027-07-01' });
    expect(s.currentChildYear).toMatchObject({ index: 12, weeks: 1, start: '2027-05-15' });
  });
});
