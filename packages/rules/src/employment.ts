import { addDays, addYears, monthDayInYear, monthDayOf, yearOf, type ISODate } from './dates.ts';
import { halvesOf, partOn } from './pattern.ts';
import type { BankHoliday, CompanyDay, Employment, EmploymentTerm, Half } from './types.ts';

export interface DateRange {
  start: ISODate;
  end: ISODate;
}

/** The leave year containing `date`, for a leave year starting on `startMonthDay`. */
export function leaveYearContaining(startMonthDay: string, date: ISODate): DateRange {
  let start = monthDayInYear(startMonthDay, yearOf(date));
  if (start > date) start = monthDayInYear(startMonthDay, yearOf(date) - 1);
  const next = monthDayInYear(startMonthDay, yearOf(start) + 1);
  return { start, end: addDays(next, -1) };
}

export function leaveYearStarting(startMonthDay: string, year: number): DateRange {
  const start = monthDayInYear(startMonthDay, year);
  return { start, end: addDays(monthDayInYear(startMonthDay, year + 1), -1) };
}

export function isEmployedOn(emp: Employment, date: ISODate): boolean {
  return date >= emp.startDate && (!emp.endDate || date <= emp.endDate);
}

/** Terms sorted by start date. */
export function sortedTerms(emp: Employment): EmploymentTerm[] {
  return [...emp.terms].sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
}

/** The term in force on a date, or null when not employed or before the first term. */
export function termOn(emp: Employment, date: ISODate): EmploymentTerm | null {
  if (!isEmployedOn(emp, date)) return null;
  let found: EmploymentTerm | null = null;
  for (const t of sortedTerms(emp)) if (t.from <= date) found = t;
  return found;
}

/** Inclusive date ranges during which each term applies, clipped to the employment. */
export function termSpans(emp: Employment): { term: EmploymentTerm; start: ISODate; end: ISODate | null }[] {
  const terms = sortedTerms(emp);
  return terms
    .map((term, i) => {
      const next = terms[i + 1];
      const start = term.from > emp.startDate ? term.from : emp.startDate;
      let end: ISODate | null = next ? addDays(next.from, -1) : null;
      if (emp.endDate && (!end || emp.endDate < end)) end = emp.endDate;
      return { term, start, end };
    })
    .filter((s) => s.end === null || s.start <= s.end);
}

export function companyDayOn(emp: Employment, date: ISODate): CompanyDay | null {
  const md = monthDayOf(date);
  return emp.companyDays.find((c) => (c.date ? c.date === date : c.monthDay === md)) ?? null;
}

export function bankHolidayOn(bankHolidays: readonly BankHoliday[], date: ISODate): BankHoliday | null {
  return bankHolidays.find((b) => b.date === date) ?? null;
}

/** Halves the person is contracted to work on a date (before bank holidays and leave). */
export function contractedHalves(emp: Employment, date: ISODate): Half[] {
  const term = termOn(emp, date);
  if (!term) return [];
  return halvesOf(partOn(term.pattern, date));
}

export type DayOffReason = 'bank-holiday' | 'company-day';

export interface WorkdayInfo {
  /** Halves the person is contracted to work. */
  contracted: Half[];
  /** Contracted halves that are bank holidays or company days. */
  closed: { half: Half; reason: DayOffReason; deducted: boolean; title: string }[];
  /** Contracted halves still to be worked unless leave is booked. */
  open: Half[];
}

/**
 * How a date looks for one employee: the halves they work, the halves the
 * employer closes (bank holiday or company day, and whether that comes out of
 * the allowance) and the halves left open for leave.
 */
export function workdayInfo(emp: Employment, bankHolidays: readonly BankHoliday[], date: ISODate): WorkdayInfo {
  const contracted = contractedHalves(emp, date);
  const closed: WorkdayInfo['closed'] = [];
  const bh = bankHolidayOn(bankHolidays, date);
  if (bh) {
    for (const h of contracted) closed.push({ half: h, reason: 'bank-holiday', deducted: emp.bankHolidaysIncluded, title: bh.title });
  } else {
    const cd = companyDayOn(emp, date);
    if (cd) {
      const cdHalves = halvesOf(cd.part);
      for (const h of contracted) {
        if (cdHalves.includes(h)) closed.push({ half: h, reason: 'company-day', deducted: cd.deducted, title: cd.title });
      }
    }
  }
  const closedSet = new Set(closed.map((c) => c.half));
  return { contracted, closed, open: contracted.filter((h) => !closedSet.has(h)) };
}

/** The date someone reaches `years` of service. */
export function serviceAnniversary(emp: Employment, years: number): ISODate {
  return addYears(emp.serviceStart ?? emp.startDate, years);
}
