import { eachDay, isWeekend, type ISODate } from './dates.ts';
import { bookedHalves, isActive } from './bookings.ts';
import { bankHolidayOn } from './employment.ts';
import { halvesOf, partOn } from './pattern.ts';
import type { BankHoliday, Booking, Child, CoverAssignment, DayChange, Division, Employment, Enrolment, FamilyEvent, Half, School } from './types.ts';
import { workingHalves } from './workplace.ts';

export type CoverStatus = 'covered' | 'partial' | 'gap';

export interface AdultInput {
  personId: string;
  name: string;
  employments: Employment[];
}

export interface CoverageInput {
  start: ISODate;
  end: ISODate;
  children: Child[];
  schools: School[];
  enrolments: Enrolment[];
  adults: AdultInput[];
  bookings: Booking[];
  /** Bank holidays by GOV.UK division. */
  bankHolidays: Partial<Record<Division, BankHoliday[]>>;
  /** Division that decides when schools close for bank holidays. */
  householdDivision: Division;
  events: FamilyEvent[];
  cover: CoverAssignment[];
  /** One-off changes to adults' working days. */
  dayChanges?: DayChange[];
  /** Whether an adult working from home counts as cover. Default true. */
  homeWorkingCovers?: boolean;
}

export function enrolmentOn(enrolments: readonly Enrolment[], childId: string, date: ISODate): Enrolment | null {
  return enrolments.find((e) => e.childId === childId && e.from <= date && (!e.to || date <= e.to)) ?? null;
}

/** True when a child has left one school before this date and starts another after it. */
export function betweenSchools(enrolments: readonly Enrolment[], childId: string, date: ISODate): boolean {
  const own = enrolments.filter((e) => e.childId === childId);
  return own.some((e) => e.to && e.to < date) && own.some((e) => e.from > date);
}

export interface SchoolDay {
  enrolled: boolean;
  /** Halves the child is in school. */
  inSchool: Half[];
  /** Halves the child is not in school on a weekday, with a reason for each. */
  closed: { half: Half; reason: string }[];
}

/**
 * Whether a child is in school on a date, half by half. Weekends are never
 * school days. Weekdays with no school because the child is between schools
 * count as closed; before the first school or after the last, nothing is known.
 */
export function schoolDay(input: Pick<CoverageInput, 'schools' | 'enrolments' | 'bankHolidays' | 'householdDivision'>, childId: string, date: ISODate): SchoolDay {
  const enr = enrolmentOn(input.enrolments, childId, date);
  if (isWeekend(date)) return { enrolled: !!enr, inSchool: [], closed: [] };
  if (!enr) {
    // Between leaving one school and starting the next, every weekday needs cover.
    return betweenSchools(input.enrolments, childId, date)
      ? { enrolled: false, inSchool: [], closed: (['am', 'pm'] as Half[]).map((half) => ({ half, reason: 'Between schools' })) }
      : { enrolled: false, inSchool: [], closed: [] };
  }
  const reasons = new Map<Half, string>();
  const bh = bankHolidayOn(input.bankHolidays[input.householdDivision] ?? [], date);
  if (bh) for (const h of ['am', 'pm'] as Half[]) reasons.set(h, bh.title);
  const school = input.schools.find((s) => s.id === enr.schoolId);
  for (const c of school?.closures ?? []) {
    if (date < c.start || date > c.end) continue;
    for (const h of halvesOf(c.part ?? 'full')) if (!reasons.has(h)) reasons.set(h, c.title);
  }
  const attends = halvesOf(partOn(enr.attendance, date));
  for (const h of ['am', 'pm'] as Half[]) if (!attends.includes(h) && !reasons.has(h)) reasons.set(h, 'Not a school day');
  const closed = [...reasons.entries()].map(([half, reason]) => ({ half, reason }));
  return { enrolled: true, inSchool: (['am', 'pm'] as Half[]).filter((h) => !reasons.has(h)), closed };
}

/**
 * An adult's day, half by half: free (not working: leave, non-working day,
 * bank holiday or company day) or working from home. Both are empty when
 * the adult is at an event that blocks cover.
 */
export function adultDay(adult: AdultInput, input: Pick<CoverageInput, 'bookings' | 'bankHolidays' | 'events' | 'dayChanges'>, date: ISODate): { free: Half[]; home: Half[] } {
  if (input.events.some((e) => e.blocksCover && e.personIds.includes(adult.personId) && e.start <= date && date <= e.end)) return { free: [], home: [] };
  const working = workingHalves(adult.employments, (emp) => input.bankHolidays[emp.bankHolidayDivision] ?? [], input.dayChanges ?? [], adult.personId, date);
  for (const b of input.bookings) {
    if (b.personId !== adult.personId || !isActive(b)) continue;
    for (const h of bookedHalves(b, date)) working.delete(h);
  }
  const halves: Half[] = ['am', 'pm'];
  return { free: halves.filter((h) => !working.has(h)), home: halves.filter((h) => working.get(h) === 'home') };
}

/** Halves an adult is free to look after children on a date. */
export function adultFreeHalves(adult: AdultInput, input: Pick<CoverageInput, 'bookings' | 'bankHolidays' | 'events' | 'dayChanges'>, date: ISODate): Half[] {
  return adultDay(adult, input, date).free;
}

/** Halves of a weekday a child is at home: not in school and not away or at an event. */
export function childHomeHalves(input: Pick<CoverageInput, 'schools' | 'enrolments' | 'bankHolidays' | 'householdDivision' | 'events'>, childId: string, date: ISODate): Half[] {
  if (input.events.some((e) => e.personIds.includes(childId) && e.start <= date && date <= e.end)) return [];
  const sd = schoolDay(input, childId, date);
  return sd.enrolled ? sd.closed.map((c) => c.half) : ['am', 'pm'];
}

export interface HalfCover {
  half: Half;
  reason: string;
  parents: string[];
  /** Adults working from home this half. */
  home: string[];
  external: string[];
}

export interface ChildDayCover {
  childId: string;
  childName: string;
  away: boolean;
  halves: HalfCover[];
  status: CoverStatus;
}

export interface CoverDay {
  date: ISODate;
  children: ChildDayCover[];
  status: CoverStatus;
  /** True when any half relies on external cover. */
  usesExternal: boolean;
}

function combine(statuses: CoverStatus[]): CoverStatus {
  if (statuses.every((s) => s === 'covered')) return 'covered';
  if (statuses.every((s) => s === 'gap')) return 'gap';
  return 'partial';
}

/**
 * Every weekday on which at least one child is out of school, with who is
 * home for each half day. A half is covered when an adult is not working
 * (leave, non-working day, bank holiday, company day) and not at an event that
 * blocks cover, when an adult is at the same event as the child, or when
 * external cover is booked, or when a brother or sister who can give cover
 * (canCoverFrom) is at home, or (unless switched off) when an adult is
 * working from home. A child away on a trip needs no cover, nor does
 * one who can be at home alone (noCoverFrom).
 */
export function coverage(input: CoverageInput): CoverDay[] {
  const days: CoverDay[] = [];
  for (const date of eachDay(input.start, input.end)) {
    if (isWeekend(date)) continue;
    const freeByAdult = input.adults.map((a) => ({ name: a.name, ...adultDay(a, input, date) }));
    const homeCovers = input.homeWorkingCovers ?? true;
    // Older children who can look after siblings, and the halves they are at home.
    const carers = input.children
      .filter((c) => c.canCoverFrom && c.canCoverFrom <= date && c.noCoverFrom && c.noCoverFrom <= date)
      .map((c) => ({ id: c.id, name: c.name, free: childHomeHalves(input, c.id, date) }));
    const children: ChildDayCover[] = [];
    for (const child of input.children) {
      if (child.noCoverFrom && child.noCoverFrom <= date) continue;
      const sd = schoolDay(input, child.id, date);
      if (!sd.closed.length) continue;
      const todays = input.events.filter((e) => e.personIds.includes(child.id) && e.start <= date && date <= e.end);
      const away = todays.some((e) => e.childAway);
      // An adult on the same trip or event as the child is looking after them.
      const withChild = input.adults.filter((a) => todays.some((e) => e.personIds.includes(a.personId))).map((a) => a.name);
      const halves: HalfCover[] = sd.closed.map(({ half, reason }) => ({
        half,
        reason,
        parents: away
          ? []
          : [
              ...new Set([
                ...freeByAdult.filter((a) => a.free.includes(half)).map((a) => a.name),
                ...withChild,
                ...carers.filter((c) => c.id !== child.id && c.free.includes(half)).map((c) => c.name)
              ])
            ],
        home: away ? [] : freeByAdult.filter((a) => a.home.includes(half) && !a.free.includes(half)).map((a) => a.name),
        external: away
          ? []
          : input.cover
              .filter((c) => c.start <= date && date <= c.end && halvesOf(c.part).includes(half) && (c.childIds.length === 0 || c.childIds.includes(child.id)))
              .map((c) => c.name)
      }));
      const status: CoverStatus = away
        ? 'covered'
        : combine(halves.map((h) => (h.parents.length || h.external.length || (homeCovers && h.home.length) ? 'covered' : 'gap')));
      children.push({ childId: child.id, childName: child.name, away, halves, status });
    }
    if (!children.length) continue;
    days.push({
      date,
      children,
      status: combine(children.map((c) => c.status)),
      usesExternal: children.some((c) => c.halves.some((h) => !h.parents.length && !(homeCovers && h.home.length) && h.external.length))
    });
  }
  return days;
}

/** Consecutive gap or partial days grouped into ranges, for a "gaps to fill" list. */
export function gapRanges(days: readonly CoverDay[]): { start: ISODate; end: ISODate; status: CoverStatus; days: number }[] {
  const out: { start: ISODate; end: ISODate; status: CoverStatus; days: number }[] = [];
  for (const d of days) {
    if (d.status === 'covered') continue;
    const last = out[out.length - 1];
    if (last && last.status === d.status && isNextWeekday(last.end, d.date)) {
      last.end = d.date;
      last.days++;
    } else out.push({ start: d.date, end: d.date, status: d.status, days: 1 });
  }
  return out;
}

function isNextWeekday(a: ISODate, b: ISODate): boolean {
  const days = eachDay(a, b).slice(1, -1);
  return a < b && days.every(isWeekend);
}
