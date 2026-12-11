import { describe, expect, it } from 'vitest';
import {
  annualSummary,
  bookingTotalDays,
  carryOverOffer,
  carryOverExpiryDate,
  entitlementForYear,
  leaveYearStarting,
  serviceAwardForYear,
  suggestedCarryOver,
  type Adjustment
} from '../src/index.ts';
import { EW, FULL_TIME, MON_TO_WED, booking, employment } from './fixtures.ts';

const Y2027 = leaveYearStarting('01-01', 2027);

function carried(days: number, expiry: string): Adjustment {
  return { id: 'c1', personId: 'adult1', leaveYearStart: '2027-01-01', kind: 'carried', days, expiry };
}

describe('booking length', () => {
  const emp = employment();

  it('counts a Monday-to-Friday week as 5 days', () => {
    expect(bookingTotalDays(booking('2027-08-02', '2027-08-06'), emp, EW)).toBe(5);
  });

  it('skips weekends and bank holidays', () => {
    // Summer bank holiday Monday 30 August 2027.
    expect(bookingTotalDays(booking('2027-08-27', '2027-09-03'), emp, EW)).toBe(5);
  });

  it('skips substitute bank holidays (Christmas Day 2027 falls on a Saturday)', () => {
    expect(bookingTotalDays(booking('2027-12-27', '2027-12-31'), emp, EW)).toBe(3);
  });

  it('counts half days at the start and end', () => {
    expect(bookingTotalDays(booking('2027-08-02', '2027-08-06', { startHalf: 'pm' }), emp, EW)).toBe(4.5);
    expect(bookingTotalDays(booking('2027-08-02', '2027-08-06', { endHalf: 'am' }), emp, EW)).toBe(4.5);
    expect(bookingTotalDays(booking('2027-08-02', '2027-08-02', { endHalf: 'am' }), emp, EW)).toBe(0.5);
  });

  it('ignores non-working days for a part-timer', () => {
    const pt = employment({ terms: [{ from: '2015-01-01', pattern: MON_TO_WED, allowanceDays: 15 }] });
    expect(bookingTotalDays(booking('2027-08-02', '2027-08-08'), pt, EW)).toBe(3);
  });

  it('only counts the working half of a half-day pattern', () => {
    const halfFri = employment({
      terms: [{ from: '2015-01-01', pattern: { anchor: '2024-01-01', weeks: [['full', 'full', 'full', 'full', 'am', 'off', 'off']] }, allowanceDays: 22.5 }]
    });
    expect(bookingTotalDays(booking('2027-08-06', '2027-08-06'), halfFri, EW)).toBe(0.5);
  });
});

describe('entitlement', () => {
  it('gives the full allowance for a whole year', () => {
    expect(entitlementForYear(employment(), Y2027)).toBe(25);
  });

  it('pro-rates a mid-year start, rounding up to a half day', () => {
    // 25 x 184/365 = 12.60, rounds up to 13.
    expect(entitlementForYear(employment({ startDate: '2027-07-01', terms: [{ from: '2027-07-01', pattern: FULL_TIME, allowanceDays: 25 }] }), Y2027)).toBe(13);
  });

  it('pro-rates a leaver', () => {
    // 25 x 90/365 = 6.16, rounds up to 6.5.
    expect(entitlementForYear(employment({ endDate: '2027-03-31' }), Y2027)).toBe(6.5);
  });

  it('recalculates from the date a pattern changes', () => {
    // 25 x 181/365 + 15 x 184/365 = 19.96, rounds up to 20.
    const emp = employment({
      terms: [
        { from: '2015-01-01', pattern: FULL_TIME, allowanceDays: 25 },
        { from: '2027-07-01', pattern: MON_TO_WED, allowanceDays: 15 }
      ]
    });
    expect(entitlementForYear(emp, Y2027)).toBe(20);
  });

  it('allows contractual allowances above the statutory cap', () => {
    expect(entitlementForYear(employment({ terms: [{ from: '2015-01-01', pattern: FULL_TIME, allowanceDays: 31 }] }), Y2027)).toBe(31);
  });

  it('applies a service award in full once earned before the year', () => {
    const emp = employment({ serviceStart: '2022-01-01', serviceAwards: [{ afterYears: 5, extraDays: 1 }] });
    expect(serviceAwardForYear(emp, Y2027)).toBe(1);
    expect(serviceAwardForYear(emp, leaveYearStarting('01-01', 2026))).toBe(0);
  });

  it('pro-rates a service award earned during the year', () => {
    const emp = employment({ serviceStart: '2022-07-01', serviceAwards: [{ afterYears: 5, extraDays: 2 }] });
    // 2 x 184/365 = 1.01, rounds up to 1.5.
    expect(serviceAwardForYear(emp, Y2027)).toBe(1.5);
  });
});

describe('annual summary', () => {
  it('reports booked and remaining days with bank holidays on top', () => {
    const s = annualSummary({
      employment: employment(),
      bookings: [booking('2027-08-02', '2027-08-06'), booking('2027-10-25', '2027-10-26', { status: 'planned' })],
      adjustments: [],
      bankHolidays: EW,
      year: Y2027,
      today: '2027-09-01'
    });
    expect(s.total).toBe(25);
    expect(s.bankHolidayDays).toBe(0);
    expect(s.booked).toBe(7);
    expect(s.taken).toBe(5);
    expect(s.bookedByStatus.approved).toBe(5);
    expect(s.bookedByStatus.planned).toBe(2);
    expect(s.remaining).toBe(18);
  });

  it('deducts bank holidays when they are inside the allowance', () => {
    const emp = employment({ bankHolidaysIncluded: true, terms: [{ from: '2015-01-01', pattern: FULL_TIME, allowanceDays: 33 }] });
    const s = annualSummary({ employment: emp, bookings: [], adjustments: [], bankHolidays: EW, year: Y2027, today: '2027-01-01' });
    expect(s.bankHolidayDays).toBe(8);
    expect(s.remaining).toBe(25);
  });

  it('does not deduct a bank holiday on a part-timer\'s non-working day', () => {
    // 2027 bank holidays on Mon to Wed: 29 Mar, 3 May, 31 May, 30 Aug, 27 Dec, 28 Dec. The two Fridays are not worked.
    const emp = employment({ bankHolidaysIncluded: true, terms: [{ from: '2015-01-01', pattern: MON_TO_WED, allowanceDays: 16.8 }] });
    const s = annualSummary({ employment: emp, bookings: [], adjustments: [], bankHolidays: EW, year: Y2027, today: '2027-01-01' });
    expect(s.bankHolidayDays).toBe(6);
    expect(s.remaining).toBeCloseTo(10.8);
  });

  it('applies company days: free half days are skipped, deducted ones come off the allowance', () => {
    const emp = employment({
      companyDays: [
        { title: 'Christmas Eve', monthDay: '12-24', part: 'pm', deducted: false },
        { title: "New Year's Eve", monthDay: '12-31', part: 'pm', deducted: true }
      ]
    });
    const b = booking('2027-12-20', '2027-12-31');
    // 20-23 Dec 4 days, 24 Dec AM 0.5, 27-28 bank holidays, 29-30 Dec 2 days, 31 Dec AM 0.5.
    expect(bookingTotalDays(b, emp, EW)).toBe(7);
    const s = annualSummary({ employment: emp, bookings: [b], adjustments: [], bankHolidays: EW, year: Y2027, today: '2027-01-01' });
    expect(s.companyDayDays).toBe(0.5);
    expect(s.remaining).toBe(17.5);
  });

  it('ignores cancelled and postponed bookings', () => {
    const s = annualSummary({
      employment: employment(),
      bookings: [booking('2027-08-02', '2027-08-06', { status: 'cancelled' }), booking('2027-08-09', '2027-08-13', { status: 'postponed' })],
      adjustments: [],
      bankHolidays: EW,
      year: Y2027,
      today: '2027-01-01'
    });
    expect(s.booked).toBe(0);
    expect(s.bookedByStatus.cancelled).toBe(5);
    expect(s.remaining).toBe(25);
  });

  it('only counts the part of a booking inside the leave year', () => {
    const emp = employment({ leaveYearStart: '04-01' });
    const year = leaveYearStarting('04-01', 2027);
    // Mon 29 Mar 2027 is Easter Monday; 30-31 Mar fall in the previous leave year.
    const s = annualSummary({ employment: emp, bookings: [booking('2027-03-29', '2027-04-02')], adjustments: [], bankHolidays: EW, year, today: '2027-01-01' });
    expect(s.booked).toBe(2);
  });

  it('adds bought (flexible) and manual adjustments', () => {
    const s = annualSummary({
      employment: employment(),
      bookings: [],
      adjustments: [
        { id: 'a', personId: 'adult1', leaveYearStart: '2027-01-01', kind: 'bought', days: 3 },
        { id: 'b', personId: 'adult1', leaveYearStart: '2027-01-01', kind: 'manual', days: -1 },
        { id: 'c', personId: 'adult1', leaveYearStart: '2026-01-01', kind: 'bought', days: 9 }
      ],
      bankHolidays: EW,
      year: Y2027,
      today: '2027-01-01'
    });
    expect(s.bought).toBe(3);
    expect(s.manual).toBe(-1);
    expect(s.remaining).toBe(27);
  });
});

describe('carry-over', () => {
  const bookings = [booking('2027-02-01', '2027-02-03'), booking('2027-06-07', '2027-06-11')];

  it('spends carried days first and flags the unused balance before expiry', () => {
    const s = annualSummary({ employment: employment(), bookings, adjustments: [carried(5, '2027-03-31')], bankHolidays: EW, year: Y2027, today: '2027-01-10' });
    expect(s.carriedBuckets[0]!.used).toBe(3);
    expect(s.carriedAtRisk).toBe(2);
    expect(s.carriedExpired).toBe(0);
    expect(s.remaining).toBe(22);
  });

  it('loses unused carried days after expiry', () => {
    const s = annualSummary({ employment: employment(), bookings, adjustments: [carried(5, '2027-03-31')], bankHolidays: EW, year: Y2027, today: '2027-04-15' });
    expect(s.carriedExpired).toBe(2);
    expect(s.remaining).toBe(20);
  });

  it('uses carried days for the part of a booking before expiry only', () => {
    // 30-31 Mar from carry-over, 1-2 Apr from this year's allowance.
    const s = annualSummary({ employment: employment(), bookings: [booking('2027-03-30', '2027-04-02')], adjustments: [carried(5, '2027-03-31')], bankHolidays: EW, year: Y2027, today: '2027-05-01' });
    expect(s.carriedBuckets[0]!.used).toBe(2);
    expect(s.carriedExpired).toBe(3);
    expect(s.remaining).toBe(23);
  });

  it('spends deducted bank holidays from carry-over too', () => {
    const emp = employment({ bankHolidaysIncluded: true });
    const s = annualSummary({ employment: emp, bookings: [], adjustments: [carried(5, '2027-03-31')], bankHolidays: EW, year: Y2027, today: '2027-01-02' });
    // 1 Jan, 26 Mar and 29 Mar all fall before the 31 March expiry.
    expect(s.carriedBuckets[0]!.used).toBe(3);
  });

  it('works out carry-over expiry dates', () => {
    const fixed = employment();
    expect(carryOverExpiryDate(fixed, Y2027)).toBe('2027-03-31');
    const aprilYear = leaveYearStarting('04-01', 2027);
    expect(carryOverExpiryDate(employment({ leaveYearStart: '04-01', carryOverExpiry: { kind: 'fixed', monthDay: '03-31' } }), aprilYear)).toBe('2028-03-31');
    expect(carryOverExpiryDate(employment({ carryOverExpiry: { kind: 'months', months: 3 } }), Y2027)).toBe('2027-03-31');
    expect(carryOverExpiryDate(employment({ carryOverExpiry: { kind: 'none' } }), Y2027)).toBe('2027-12-31');
  });

  it('caps the suggested carry-over', () => {
    expect(suggestedCarryOver(7.5, 5)).toBe(5);
    expect(suggestedCarryOver(2.5, 5)).toBe(2.5);
    expect(suggestedCarryOver(-1, 5)).toBe(0);
  });
});

describe('carry-over offer', () => {
  // 25 days in 2026, 18.5 booked, so 6.5 left; the cap is 5, to be used by 31 March.
  const bookings = [
    booking('2026-08-03', '2026-08-14'),
    booking('2026-10-05', '2026-10-09'),
    booking('2026-11-02', '2026-11-04'),
    booking('2026-11-05', '2026-11-05', { endHalf: 'am' })
  ];
  const base = { employment: employment(), bookings, adjustments: [] as Adjustment[], bankHolidays: EW };

  it('offers last year\'s unused days, suggesting up to the cap', () => {
    const o = carryOverOffer({ ...base, today: '2027-01-10' })!;
    expect([o.fromYear.start, o.intoYear.start, o.remaining, o.suggested, o.expiry]).toEqual(['2026-01-01', '2027-01-01', 6.5, 5, '2027-03-31']);
  });

  it('suggests everything left when it is under the cap', () => {
    const o = carryOverOffer({ ...base, bookings: [...bookings, booking('2026-12-14', '2026-12-15')], today: '2027-01-10' })!;
    expect([o.remaining, o.suggested]).toEqual([4.5, 4.5]);
  });

  it('stops offering once carried days are recorded, after expiry, or with nothing left', () => {
    expect(carryOverOffer({ ...base, adjustments: [carried(5, '2027-03-31')], today: '2027-01-10' })).toBeNull();
    expect(carryOverOffer({ ...base, today: '2027-04-01' })).toBeNull();
    expect(carryOverOffer({ ...base, bookings: [...bookings, booking('2026-12-07', '2026-12-15')], today: '2027-01-10' })).toBeNull();
  });

  it('makes no offer to someone who started this leave year', () => {
    expect(carryOverOffer({ ...base, employment: employment({ startDate: '2027-01-04' }), today: '2027-01-10' })).toBeNull();
  });
});

