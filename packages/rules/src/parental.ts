import { addDays, addYears, dayOfWeek, diffDays, eachDay, mondayOf, type ISODate } from './dates.ts';
import { bookingDays, isActive } from './bookings.ts';
import { bankHolidayOn, termOn } from './employment.ts';
import { daysPerWeek } from './pattern.ts';
import type { BankHoliday, Booking, Child, Employment, RuleWarning } from './types.ts';

/** Unpaid parental leave statutory defaults (Acas; SI 1999/3312 Sch 2). */
export const PARENTAL_TOTAL_WEEKS = 18;
export const PARENTAL_DEFAULT_YEAR_CAP = 4;
export const PARENTAL_NOTICE_DAYS = 21;
export const PARENTAL_AGE_LIMIT = 18;

const EPS = 1e-9;

/** The last day parental leave can be taken for a child (the day before their 18th birthday). */
export function parentalEntitlementEnds(child: Child): ISODate {
  return addDays(addYears(child.dateOfBirth, PARENTAL_AGE_LIMIT), -1);
}

/**
 * The child-year containing a date. The yearly cap runs from the child's
 * birth (or placement) date, not the leave year. Index 0 is the first year.
 */
export function childYearOf(child: Child, date: ISODate): { index: number; start: ISODate; end: ISODate } {
  let index = Math.max(0, Number(date.slice(0, 4)) - Number(child.dateOfBirth.slice(0, 4)) - 1);
  while (addYears(child.dateOfBirth, index + 1) <= date) index++;
  while (index > 0 && addYears(child.dateOfBirth, index) > date) index--;
  return { index, start: addYears(child.dateOfBirth, index), end: addDays(addYears(child.dateOfBirth, index + 1), -1) };
}

/** Request-by date: 21 days before the start (Acas). */
export function parentalRequestBy(b: Booking): ISODate {
  return addDays(b.start, -PARENTAL_NOTICE_DAYS);
}

export function wholeWeeksApply(emp: Employment, child: Child): boolean {
  return emp.parentalWholeWeeks && !child.disabilityAward;
}

/**
 * Checks a booking is whole Monday-to-Friday (or Monday-to-Sunday) weeks with
 * no half days. Returns the number of weeks, or null if it is not whole weeks.
 */
export function wholeWeeksIn(b: Booking): number | null {
  if (dayOfWeek(b.start) !== 0) return null;
  if (dayOfWeek(b.end) < 4) return null;
  if (b.startHalf !== 'am' || b.endHalf !== 'pm') return null;
  return diffDays(b.start, mondayOf(b.end)) / 7 + 1;
}

export interface ParentalAllocation {
  childYearIndex: number;
  childYearStart: ISODate;
  weeks: number;
}

export interface ParentalBookingResult {
  bookingId: string;
  weeks: number;
  /** Weeks split by child-year; a week straddling a birthday is split by working days. */
  allocations: ParentalAllocation[];
  wholeWeeks: boolean;
  /** False when the whole-week rule applies and the booking breaks it. */
  valid: boolean;
  bankHolidaysInside: BankHoliday[];
  requestBy: ISODate;
}

function addAlloc(map: Map<number, ParentalAllocation>, child: Child, date: ISODate, weeks: number) {
  const cy = childYearOf(child, date);
  const cur = map.get(cy.index) ?? { childYearIndex: cy.index, childYearStart: cy.start, weeks: 0 };
  cur.weeks += weeks;
  map.set(cy.index, cur);
}

/**
 * How many weeks of parental leave a booking uses. Under the whole-week rule
 * each Monday-to-Friday block is one week whatever the days worked, so a
 * part-timer or a week containing a bank holiday still uses a full week
 * (inference from reg 14 and Sch 2; not tested case law). Otherwise the
 * working days booked are divided by the average days worked per week.
 */
export function parentalBookingWeeks(b: Booking, emp: Employment, child: Child, bankHolidays: readonly BankHoliday[]): ParentalBookingResult {
  const whole = wholeWeeksApply(emp, child);
  const allocs = new Map<number, ParentalAllocation>();
  const bhInside = eachDay(b.start, b.end)
    .filter((d) => dayOfWeek(d) < 5)
    .map((d) => bankHolidayOn(bankHolidays, d))
    .filter((x): x is BankHoliday => !!x);
  let weeks = 0;
  let valid = true;

  if (whole) {
    const n = wholeWeeksIn(b);
    if (n === null) {
      valid = false;
    } else {
      weeks = n;
      for (let i = 0; i < n; i++) {
        const mon = addDays(b.start, i * 7);
        const days = eachDay(mon, addDays(mon, 4));
        // Split a week across child-years by the weekdays in each.
        for (const d of days) addAlloc(allocs, child, d, 1 / days.length);
      }
    }
  }
  if (!whole || !valid) {
    // Day-based count, also used to estimate an invalid whole-week booking.
    const term = termOn(emp, b.start);
    const perWeek = term ? daysPerWeek(term.pattern) : 5;
    const days = bookingDays(b, emp, []);
    const counted = days.filter((d) => whole || !bankHolidayOn(bankHolidays, d.date));
    for (const d of counted) {
      const w = perWeek > 0 ? d.days / perWeek : 0;
      weeks += w;
      addAlloc(allocs, child, d.date, w);
    }
  }
  return {
    bookingId: b.id,
    weeks,
    allocations: [...allocs.values()].sort((a, c) => a.childYearIndex - c.childYearIndex),
    wholeWeeks: whole,
    valid,
    bankHolidaysInside: bhInside,
    requestBy: parentalRequestBy(b)
  };
}

/** Nearest Monday (before or after) whose Monday-to-Friday has no bank holiday. */
export function nearestCleanWeek(start: ISODate, bankHolidays: readonly BankHoliday[], maxWeeks = 8): ISODate | null {
  const mon = mondayOf(start);
  const clean = (m: ISODate) => eachDay(m, addDays(m, 4)).every((d) => !bankHolidayOn(bankHolidays, d));
  for (let i = 1; i <= maxWeeks; i++) {
    const after = addDays(mon, i * 7);
    if (clean(after)) return after;
    const before = addDays(mon, -i * 7);
    if (clean(before)) return before;
  }
  return null;
}

export interface ParentalSummary {
  personId: string;
  childId: string;
  priorWeeks: number;
  bookedWeeks: number;
  usedWeeks: number;
  remainingWeeks: number;
  yearCap: number;
  /** Weeks booked per child-year (excludes prior weeks, whose dates are unknown). */
  byChildYear: ParentalAllocation[];
  currentChildYear: { index: number; start: ISODate; end: ISODate; weeks: number };
  entitlementEnds: ISODate;
  bookings: ParentalBookingResult[];
  warnings: RuleWarning[];
}

export interface ParentalSummaryInput {
  personId: string;
  child: Child;
  employment: Employment | null;
  bookings: readonly Booking[];
  bankHolidays: readonly BankHoliday[];
  /** Weeks already used for this child, including with past employers. */
  priorWeeks: number;
  today: ISODate;
}

function fmtWeeks(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/**
 * Parental leave position for one parent and one child, with rule warnings:
 * not whole weeks, a bank holiday inside a week, over the yearly cap, over
 * 18 weeks, after the 18th birthday, and notice deadlines.
 */
export function parentalSummary(input: ParentalSummaryInput): ParentalSummary {
  const { child, employment: emp, today } = input;
  const yearCap = emp?.parentalWeeksPerYearCap ?? PARENTAL_DEFAULT_YEAR_CAP;
  const ends = parentalEntitlementEnds(child);
  const warnings: RuleWarning[] = [];
  const results: ParentalBookingResult[] = [];
  const byYear = new Map<number, ParentalAllocation>();
  const relevant = input.bookings
    .filter((b) => b.personId === input.personId && b.type === 'parental' && b.childId === child.id && isActive(b))
    .sort((a, b) => (a.start < b.start ? -1 : 1));

  let running = input.priorWeeks;
  for (const b of relevant) {
    const base = { personId: input.personId, childId: child.id, bookingId: b.id, date: b.start };
    if (!emp) {
      warnings.push({ ...base, code: 'parental-no-employment', severity: 'error', message: `No employment on ${b.start}, so parental leave cannot be counted.` });
      continue;
    }
    const r = parentalBookingWeeks(b, emp, child, input.bankHolidays);
    results.push(r);
    if (!r.valid) {
      warnings.push({ ...base, code: 'parental-not-whole-weeks', severity: 'error', message: `Parental leave from ${b.start} to ${b.end} is not whole Monday-to-Friday weeks. Under the default scheme it must be, unless ${child.name} gets DLA, PIP or AFIP or the employer agrees otherwise.` });
    }
    if (r.wholeWeeks && r.bankHolidaysInside.length) {
      const alt = nearestCleanWeek(b.start, input.bankHolidays);
      const names = r.bankHolidaysInside.map((h) => `${h.title} (${h.date})`).join(', ');
      warnings.push({ ...base, code: 'parental-bank-holiday', severity: 'warning', message: `The parental leave week from ${b.start} includes ${names}, but still uses a whole week.${alt ? ` The nearest week with no bank holiday starts ${alt}.` : ''}` });
    }
    if (b.end > ends) {
      warnings.push({ ...base, code: 'parental-over-age', severity: 'error', message: `Parental leave for ${child.name} must end by ${ends}, the day before their 18th birthday.` });
    }
    for (const a of r.allocations) {
      const cur = byYear.get(a.childYearIndex) ?? { ...a, weeks: 0 };
      const before = cur.weeks;
      cur.weeks += a.weeks;
      byYear.set(a.childYearIndex, cur);
      if (cur.weeks > yearCap + EPS && before <= yearCap + EPS) {
        warnings.push({ ...base, code: 'parental-year-cap', severity: 'error', message: `This takes ${child.name}'s child-year from ${a.childYearStart} to ${fmtWeeks(cur.weeks)} weeks, over the limit of ${yearCap} a year.` });
      }
    }
    const beforeTotal = running;
    running += r.weeks;
    if (running > PARENTAL_TOTAL_WEEKS + EPS && beforeTotal <= PARENTAL_TOTAL_WEEKS + EPS) {
      warnings.push({ ...base, code: 'parental-total-cap', severity: 'error', message: `This takes parental leave for ${child.name} to ${fmtWeeks(running)} weeks, over the ${PARENTAL_TOTAL_WEEKS}-week total.` });
    }
    if (b.status === 'planned' && b.start > today) {
      if (today > r.requestBy) {
        warnings.push({ ...base, code: 'parental-notice-passed', severity: 'warning', message: `The 21-day notice date for parental leave starting ${b.start} was ${r.requestBy}. The employer can refuse or postpone it.` });
      } else if (diffDays(today, r.requestBy) <= 14) {
        warnings.push({ ...base, code: 'parental-notice-due', severity: 'info', message: `Request parental leave starting ${b.start} by ${r.requestBy} (21 days' notice).` });
      }
    }
  }

  const bookedWeeks = results.reduce((s, r) => s + r.weeks, 0);
  const usedWeeks = input.priorWeeks + bookedWeeks;
  const cy = childYearOf(child, today);
  return {
    personId: input.personId,
    childId: child.id,
    priorWeeks: input.priorWeeks,
    bookedWeeks,
    usedWeeks,
    remainingWeeks: Math.max(0, PARENTAL_TOTAL_WEEKS - usedWeeks),
    yearCap,
    byChildYear: [...byYear.values()].sort((a, b) => a.childYearIndex - b.childYearIndex),
    currentChildYear: { ...cy, weeks: byYear.get(cy.index)?.weeks ?? 0 },
    entitlementEnds: ends,
    bookings: results,
    warnings
  };
}
