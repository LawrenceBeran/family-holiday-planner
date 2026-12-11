import { diffDays, eachDay, type ISODate } from './dates.ts';
import { overlappingBookings } from './bookings.ts';
import type { AnnualSummary } from './annual.ts';
import { schoolDay, type CoverageInput } from './coverage.ts';
import type { Booking, Child, Division, Employment, Enrolment, FamilyEvent, RuleWarning } from './types.ts';

/** Days before expiry at which unused carry-over is flagged. */
export const CARRY_OVER_WARNING_DAYS = 60;

/** Penalty notice rules for unauthorised term-time absence, by nation. */
export const TERM_TIME_RULES: Record<Division, string> = {
  'england-and-wales':
    'In England, schools must consider a penalty notice after 10 or more unauthorised sessions (5 days): GBP 80 per parent per child if paid within 21 days, GBP 160 within 28 days, and GBP 160 for a second notice within 3 years (DfE, August 2024). Wales sets its own rules.',
  scotland: 'Absence rules for Scotland are not modelled yet; check with the school.',
  'northern-ireland': 'Absence rules for Northern Ireland are not modelled yet; check with the school.'
};

export function annualWarnings(s: AnnualSummary, personName: string, today: ISODate): RuleWarning[] {
  const out: RuleWarning[] = [];
  if (s.remaining < 0) {
    out.push({ code: 'annual-over', severity: 'error', personId: s.personId, message: `${personName} has booked ${-s.remaining} days more than their allowance for the leave year starting ${s.year.start}.` });
  }
  for (const b of s.carriedBuckets) {
    if (b.expired) {
      out.push({ code: 'carry-expired', severity: 'info', personId: s.personId, date: b.expiry, message: `${personName} lost ${b.unused} carried-over days that expired on ${b.expiry}.` });
    } else if (b.unused > 0 && diffDays(today, b.expiry) <= CARRY_OVER_WARNING_DAYS) {
      out.push({ code: 'carry-expiring', severity: 'warning', personId: s.personId, date: b.expiry, message: `${personName} has ${b.unused} carried-over days not yet booked. They must be used by ${b.expiry}.` });
    }
  }
  return out;
}

export function overlapWarnings(bookings: readonly Booking[], names: Record<string, string>): RuleWarning[] {
  return overlappingBookings(bookings).map(([a, b]) => ({
    code: 'booking-overlap',
    severity: 'warning' as const,
    personId: a.personId,
    bookingId: b.id,
    date: b.start,
    message: `${names[a.personId] ?? 'Someone'} has two bookings that overlap (${a.start} to ${a.end} and ${b.start} to ${b.end}).`
  }));
}

/**
 * A family trip that overlaps a school day for a child on the trip. If the
 * event lists no children, every enrolled child is assumed to go.
 */
export function termTimeWarnings(
  events: readonly FamilyEvent[],
  children: readonly Child[],
  ctx: Pick<CoverageInput, 'schools' | 'enrolments' | 'bankHolidays' | 'householdDivision'>
): RuleWarning[] {
  const out: RuleWarning[] = [];
  for (const e of events) {
    if (e.kind !== 'family-trip') continue;
    const listed = children.filter((c) => e.personIds.includes(c.id));
    const going = listed.length ? listed : children;
    for (const child of going) {
      const schoolDates = eachDay(e.start, e.end).filter((d) => schoolDay(ctx, child.id, d).inSchool.length > 0);
      if (!schoolDates.length) continue;
      const sessions = eachDay(e.start, e.end).reduce((s, d) => s + schoolDay(ctx, child.id, d).inSchool.length, 0);
      out.push({
        code: 'term-time-trip',
        severity: 'warning',
        childId: child.id,
        eventId: e.id,
        date: schoolDates[0],
        message: `"${e.title}" takes ${child.name} out of school for ${sessions} sessions (${schoolDates.length} days, from ${schoolDates[0]}). ${TERM_TIME_RULES[ctx.householdDivision]}`
      });
    }
  }
  return out;
}

const ORDER = { error: 0, warning: 1, info: 2 } as const;

/**
 * School changeover checks for each child: enrolments that overlap, and a
 * last school with an end date but no next school entered (days after it are
 * not checked for cover). Children who no longer need cover by then are skipped.
 */
export function enrolmentWarnings(children: readonly Child[], enrolments: readonly Enrolment[], schoolNames: Record<string, string>): RuleWarning[] {
  const out: RuleWarning[] = [];
  for (const c of children) {
    const own = enrolments.filter((e) => e.childId === c.id).sort((a, b) => (a.from < b.from ? -1 : 1));
    if (!own.length) {
      out.push({ code: 'no-enrolment', severity: 'info', childId: c.id, message: `${c.name} is not linked to a school, so their school holidays are not checked.` });
      continue;
    }
    for (let i = 1; i < own.length; i++) {
      const prev = own[i - 1]!;
      const cur = own[i]!;
      if (!prev.to || prev.to >= cur.from) {
        out.push({
          code: 'enrolment-overlap',
          severity: 'warning',
          childId: c.id,
          message: `${c.name} is at ${schoolNames[prev.schoolId] ?? 'one school'} and ${schoolNames[cur.schoolId] ?? 'another'} at the same time from ${cur.from}. Set an end date for the first school.`
        });
      }
    }
    const last = own[own.length - 1]!;
    if (last.to && !(c.noCoverFrom && c.noCoverFrom <= last.to)) {
      out.push({
        code: 'no-next-school',
        severity: 'info',
        childId: c.id,
        date: last.to,
        message: `${c.name} leaves ${schoolNames[last.schoolId] ?? 'school'} on ${last.to} with no next school entered, so later days are not checked for cover.`
      });
    }
  }
  return out;
}

/**
 * An adult who is not employed on a date is free to give cover (between jobs,
 * before the first or after the last). Flag a last job that has an end date,
 * so an unentered next job does not silently count as cover.
 */
export function employmentGapWarnings(adults: readonly { id: string; name: string }[], employments: readonly Employment[], today: ISODate): RuleWarning[] {
  const out: RuleWarning[] = [];
  for (const a of adults) {
    const own = employments.filter((e) => e.personId === a.id).sort((x, y) => (x.startDate < y.startDate ? -1 : 1));
    const last = own[own.length - 1];
    if (last?.endDate && last.endDate >= today) {
      out.push({
        code: 'no-next-job',
        severity: 'info',
        personId: a.id,
        date: last.endDate,
        message: `${a.name} leaves ${last.employer} on ${last.endDate} with no next job entered, so from then on ${a.name} counts as free to cover school holidays.`
      });
    }
  }
  return out;
}

export function sortWarnings(ws: RuleWarning[]): RuleWarning[] {
  return [...ws].sort((a, b) => ORDER[a.severity] - ORDER[b.severity] || (a.date ?? '').localeCompare(b.date ?? ''));
}
