import { eachDay, rangesOverlap, type ISODate } from './dates.ts';
import { workdayInfo } from './employment.ts';
import type { BankHoliday, Booking, BookingStatus, Employment, Half } from './types.ts';

/** Statuses that hold leave: everything except cancelled and postponed. */
export const ACTIVE_STATUSES: readonly BookingStatus[] = ['planned', 'requested', 'approved', 'taken'];

export function isActive(b: Booking): boolean {
  return ACTIVE_STATUSES.includes(b.status);
}

export function validateBooking(b: Booking): string[] {
  const errors: string[] = [];
  if (b.end < b.start) errors.push('End date is before start date.');
  if (b.start === b.end && b.startHalf === 'pm' && b.endHalf === 'am') {
    errors.push('A one-day booking cannot start in the afternoon and end in the morning.');
  }
  if (b.type === 'parental' && !b.childId) errors.push('Parental leave needs a child.');
  return errors;
}

/** Halves of a date covered by a booking (ignoring working pattern). */
export function bookedHalves(b: Booking, date: ISODate): Half[] {
  if (date < b.start || date > b.end) return [];
  let am = true;
  let pm = true;
  if (date === b.start && b.startHalf === 'pm') am = false;
  if (date === b.end && b.endHalf === 'am') pm = false;
  const out: Half[] = [];
  if (am) out.push('am');
  if (pm) out.push('pm');
  return out;
}

export interface BookingDay {
  date: ISODate;
  /** Working halves this booking takes off. */
  halves: Half[];
  days: number;
}

/**
 * The working time a booking uses, day by day, in 0.5-day units. Non-working
 * days, bank holidays and company days are skipped: they are either free or
 * deducted separately, never twice.
 */
export function bookingDays(b: Booking, emp: Employment, bankHolidays: readonly BankHoliday[], range?: { start: ISODate; end: ISODate }): BookingDay[] {
  const out: BookingDay[] = [];
  for (const date of eachDay(b.start, b.end)) {
    if (range && (date < range.start || date > range.end)) continue;
    const open = workdayInfo(emp, bankHolidays, date).open;
    const booked = bookedHalves(b, date);
    const halves = booked.filter((h) => open.includes(h));
    if (halves.length) out.push({ date, halves, days: halves.length * 0.5 });
  }
  return out;
}

export function bookingTotalDays(b: Booking, emp: Employment, bankHolidays: readonly BankHoliday[]): number {
  return bookingDays(b, emp, bankHolidays).reduce((s, d) => s + d.days, 0);
}

/** Pairs of active bookings for the same person that overlap in time. */
export function overlappingBookings(bookings: readonly Booking[]): [Booking, Booking][] {
  const active = bookings.filter(isActive);
  const out: [Booking, Booking][] = [];
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i]!;
      const c = active[j]!;
      if (a.personId !== c.personId || !rangesOverlap(a.start, a.end, c.start, c.end)) continue;
      const shared = eachDay(a.start > c.start ? a.start : c.start, a.end < c.end ? a.end : c.end);
      if (shared.some((d) => bookedHalves(a, d).some((h) => bookedHalves(c, d).includes(h)))) out.push([a, c]);
    }
  }
  return out;
}
