import { addDays, addMonths, diffDays, eachDay, intersectRange, monthDayInYear, yearOf, type ISODate } from './dates.ts';
import { bookingDays, isActive } from './bookings.ts';
import { isEmployedOn, leaveYearContaining, serviceAnniversary, termSpans, workdayInfo, type DateRange } from './employment.ts';
import type { Adjustment, BankHoliday, Booking, BookingStatus, DayChange, Employment } from './types.ts';
import { lieuDays } from './workplace.ts';

/** Rounds up to the next half day. Employers may round up, never down (GOV.UK). */
export function roundUpHalf(x: number): number {
  return Math.ceil(x * 2 - 1e-9) / 2;
}

function yearLength(year: DateRange): number {
  return diffDays(year.start, year.end) + 1;
}

/**
 * Contractual allowance for a leave year, pro rata for joining, leaving or a
 * change of working pattern part way through the year. A whole year on one
 * term returns the allowance unchanged; anything else rounds up to 0.5 days.
 */
export function entitlementForYear(emp: Employment, year: DateRange): number {
  const len = yearLength(year);
  let total = 0;
  let partial = false;
  for (const span of termSpans(emp)) {
    const overlap = intersectRange(span.start, span.end ?? '9999-12-31', year.start, year.end);
    if (!overlap) continue;
    const days = diffDays(overlap.start, overlap.end) + 1;
    if (days !== len) partial = true;
    total += (span.term.allowanceDays * days) / len;
  }
  return partial ? roundUpHalf(total) : total;
}

/**
 * Service awards for a leave year. An award earned before the year starts
 * applies in full; one earned during the year applies pro rata from the date
 * it is earned (per the design spec; employers vary).
 */
export function serviceAwardForYear(emp: Employment, year: DateRange): number {
  const len = yearLength(year);
  let total = 0;
  for (const award of emp.serviceAwards) {
    const earned = serviceAnniversary(emp, award.afterYears);
    if (earned <= year.start) total += award.extraDays;
    else if (earned <= year.end) total += roundUpHalf((award.extraDays * (diffDays(earned, year.end) + 1)) / len);
  }
  return total;
}

/** The last day carried-over days can be used, for days carried into `newYear`. */
export function carryOverExpiryDate(emp: Employment, newYear: DateRange): ISODate {
  const rule = emp.carryOverExpiry;
  if (rule.kind === 'fixed') {
    let d = monthDayInYear(rule.monthDay, yearOf(newYear.start));
    if (d < newYear.start) d = monthDayInYear(rule.monthDay, yearOf(newYear.start) + 1);
    return d;
  }
  if (rule.kind === 'months') return addDays(addMonths(newYear.start, rule.months), -1);
  return newYear.end;
}

/** Days that may carry into the next year: the unused balance, capped. */
export function suggestedCarryOver(remaining: number, cap: number): number {
  return Math.max(0, Math.min(remaining, cap));
}

export type DeductionReason = 'booking' | 'bank-holiday' | 'company-day';

export interface Deduction {
  date: ISODate;
  days: number;
  reason: DeductionReason;
  title: string;
  bookingId?: string;
  status?: BookingStatus;
  /** Part of `days` paid from carried-over days. */
  fromCarried: number;
}

export interface CarriedBucket {
  adjustmentId: string;
  days: number;
  expiry: ISODate;
  used: number;
  unused: number;
  /** Unused and past expiry as of today. */
  expired: boolean;
}

export interface AnnualSummary {
  personId: string;
  employmentId: string;
  year: DateRange;
  entitlement: number;
  serviceAward: number;
  carried: number;
  bought: number;
  manual: number;
  /** Days in lieu for bank holidays or company days worked. */
  lieu: number;
  /** Everything available this year before deductions. */
  total: number;
  bankHolidayDays: number;
  companyDayDays: number;
  /** Annual leave bookings (planned, requested, approved, taken). */
  booked: number;
  bookedByStatus: Record<BookingStatus, number>;
  /** Booked days on or before today. */
  taken: number;
  carriedBuckets: CarriedBucket[];
  carriedExpired: number;
  /** Carried days unused so far that will be lost unless booked before expiry. */
  carriedAtRisk: number;
  /** Left to plan: total less deductions and expired carry-over. */
  remaining: number;
  deductions: Deduction[];
}

export interface AnnualSummaryInput {
  employment: Employment;
  bookings: readonly Booking[];
  adjustments: readonly Adjustment[];
  bankHolidays: readonly BankHoliday[];
  year: DateRange;
  today: ISODate;
  dayChanges?: readonly DayChange[];
}

function emptyStatus(): Record<BookingStatus, number> {
  return { planned: 0, requested: 0, approved: 0, postponed: 0, taken: 0, cancelled: 0 };
}

/**
 * Annual leave position for one employment and leave year. Carried-over days
 * are spent first, oldest expiry first, and only on dates up to their expiry.
 */
export function annualSummary(input: AnnualSummaryInput): AnnualSummary {
  const { employment: emp, year, today } = input;
  const adjustments = input.adjustments.filter((a) => a.personId === emp.personId && a.leaveYearStart === year.start);
  const entitlement = entitlementForYear(emp, year);
  const serviceAward = serviceAwardForYear(emp, year);
  const sumKind = (k: Adjustment['kind']) => adjustments.filter((a) => a.kind === k).reduce((s, a) => s + a.days, 0);
  const carried = sumKind('carried');
  const bought = sumKind('bought');
  const manual = sumKind('manual');
  const lieu = lieuDays(emp, input.dayChanges ?? [], input.bankHolidays, year);

  const deductions: Deduction[] = [];
  const employedRange = intersectRange(emp.startDate, emp.endDate ?? '9999-12-31', year.start, year.end);
  if (employedRange) {
    for (const date of eachDay(employedRange.start, employedRange.end)) {
      const info = workdayInfo(emp, input.bankHolidays, date);
      const deducted = info.closed.filter((c) => c.deducted);
      if (deducted.length) {
        deductions.push({
          date,
          days: deducted.length * 0.5,
          reason: deducted[0]!.reason,
          title: deducted[0]!.title,
          fromCarried: 0
        });
      }
    }
  }

  const bookedByStatus = emptyStatus();
  for (const b of input.bookings) {
    if (b.personId !== emp.personId || b.type !== 'annual') continue;
    const days = bookingDays(b, emp, input.bankHolidays, year);
    const total = days.reduce((s, d) => s + d.days, 0);
    bookedByStatus[b.status] += total;
    if (!isActive(b)) continue;
    for (const d of days) {
      deductions.push({ date: d.date, days: d.days, reason: 'booking', title: b.notes || 'Annual leave', bookingId: b.id, status: b.status, fromCarried: 0 });
    }
  }
  deductions.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const buckets: CarriedBucket[] = adjustments
    .filter((a) => a.kind === 'carried' && a.days > 0)
    .map((a) => ({ adjustmentId: a.id, days: a.days, expiry: a.expiry ?? year.end, used: 0, unused: a.days, expired: false }))
    .sort((a, b) => (a.expiry < b.expiry ? -1 : a.expiry > b.expiry ? 1 : 0));

  for (const d of deductions) {
    let need = d.days;
    for (const bucket of buckets) {
      if (need <= 0) break;
      if (bucket.expiry < d.date || bucket.unused <= 0) continue;
      const take = Math.min(need, bucket.unused);
      bucket.unused -= take;
      bucket.used += take;
      d.fromCarried += take;
      need -= take;
    }
  }
  let carriedExpired = 0;
  let carriedAtRisk = 0;
  for (const bucket of buckets) {
    bucket.expired = bucket.unused > 0 && bucket.expiry < today;
    if (bucket.expired) carriedExpired += bucket.unused;
    else carriedAtRisk += bucket.unused;
  }

  const sumReason = (r: DeductionReason) => deductions.filter((d) => d.reason === r).reduce((s, d) => s + d.days, 0);
  const bankHolidayDays = sumReason('bank-holiday');
  const companyDayDays = sumReason('company-day');
  const booked = sumReason('booking');
  const taken = deductions.filter((d) => d.reason === 'booking' && d.date <= today).reduce((s, d) => s + d.days, 0);
  const total = entitlement + serviceAward + carried + bought + manual + lieu;
  const remaining = total - bankHolidayDays - companyDayDays - booked - carriedExpired;

  return {
    personId: emp.personId,
    employmentId: emp.id,
    year,
    entitlement,
    serviceAward,
    carried,
    bought,
    manual,
    lieu,
    total,
    bankHolidayDays,
    companyDayDays,
    booked,
    bookedByStatus,
    taken,
    carriedBuckets: buckets,
    carriedExpired,
    carriedAtRisk,
    remaining,
    deductions
  };
}

export interface CarryOverOffer {
  personId: string;
  employmentId: string;
  /** The leave year that ended with days left. */
  fromYear: DateRange;
  /** The leave year now running, which the days would carry into. */
  intoYear: DateRange;
  remaining: number;
  cap: number;
  /** Suggested days: the unused balance up to the cap, in half days. */
  suggested: number;
  expiry: ISODate;
}

/**
 * Whether to offer carrying last leave year's unused days into the current
 * one: the person was employed through the end of last year, has days left
 * from it, has no carried days recorded for this year yet, and the carry-over
 * would not already have expired. Days above the cap are allowed if the
 * person chooses (some employers agree more), up to what is left.
 */
export function carryOverOffer(input: Omit<AnnualSummaryInput, 'year'>): CarryOverOffer | null {
  const { employment: emp, today } = input;
  const intoYear = leaveYearContaining(emp.leaveYearStart, today);
  const fromYear = leaveYearContaining(emp.leaveYearStart, addDays(intoYear.start, -1));
  if (!isEmployedOn(emp, fromYear.end) || !isEmployedOn(emp, intoYear.start)) return null;
  if (input.adjustments.some((a) => a.personId === emp.personId && a.kind === 'carried' && a.leaveYearStart === intoYear.start)) return null;
  const expiry = carryOverExpiryDate(emp, intoYear);
  if (today > expiry) return null;
  const remaining = annualSummary({ ...input, year: fromYear }).remaining;
  if (remaining <= 0) return null;
  const suggested = Math.floor(suggestedCarryOver(remaining, emp.carryOverCap) * 2) / 2;
  return { personId: emp.personId, employmentId: emp.id, fromYear, intoYear, remaining, cap: emp.carryOverCap, suggested, expiry };
}
