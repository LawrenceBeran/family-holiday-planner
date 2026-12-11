import { addDays, diffDays, dayOfWeek, mondayOf, type ISODate } from './dates.ts';
import type { DayPart, Half, Pattern } from './types.ts';

export const HALVES: readonly Half[] = ['am', 'pm'];

export function halvesOf(part: DayPart | undefined): Half[] {
  switch (part) {
    case 'full':
      return ['am', 'pm'];
    case 'am':
      return ['am'];
    case 'pm':
      return ['pm'];
    default:
      return [];
  }
}

export function partFromHalves(halves: Iterable<Half>): DayPart {
  const s = new Set(halves);
  if (s.has('am') && s.has('pm')) return 'full';
  if (s.has('am')) return 'am';
  if (s.has('pm')) return 'pm';
  return 'off';
}

export function partValue(part: DayPart): number {
  return halvesOf(part).length * 0.5;
}

/** Monday to Friday, full days. */
export function weekdaysPattern(anchor: ISODate = '2024-01-01'): Pattern {
  return { anchor, weeks: [['full', 'full', 'full', 'full', 'full', 'off', 'off']] };
}

export function validatePattern(p: Pattern): string[] {
  const errors: string[] = [];
  if (!p.weeks.length) errors.push('A pattern needs at least one week.');
  p.weeks.forEach((w, i) => {
    if (w.length !== 7) errors.push(`Week ${i + 1} must have 7 days.`);
  });
  return errors;
}

/** The part of a date worked (or attended) under a pattern. */
export function partOn(p: Pattern, date: ISODate): DayPart {
  const n = p.weeks.length;
  if (n === 0) return 'off';
  const weeksSince = Math.floor(diffDays(mondayOf(p.anchor), date) / 7);
  const idx = ((weeksSince % n) + n) % n;
  return p.weeks[idx]?.[dayOfWeek(date)] ?? 'off';
}

/** Whether a date's working day is worked from home under a pattern. */
export function homeOn(p: Pattern, date: ISODate): boolean {
  const n = p.weeks.length;
  if (n === 0 || !p.home) return false;
  const weeksSince = Math.floor(diffDays(mondayOf(p.anchor), date) / 7);
  const idx = ((weeksSince % n) + n) % n;
  return !!p.home[idx]?.[dayOfWeek(date)] && partOn(p, date) !== 'off';
}

/** Average days worked per week across the cycle (half days count 0.5). */
export function daysPerWeek(p: Pattern): number {
  if (!p.weeks.length) return 0;
  let total = 0;
  for (const w of p.weeks) for (const d of w) total += partValue(d);
  return total / p.weeks.length;
}

/**
 * Statutory minimum annual leave: 5.6 weeks, capped at 28 days
 * (GOV.UK holiday entitlement). Part-time is pro rata.
 */
export function statutoryMinimumDays(p: Pattern): number {
  return Math.min(28, Math.round(5.6 * daysPerWeek(p) * 100) / 100);
}

/** Dates in [start, end] that the pattern marks as worked, with their parts. */
export function workedDays(p: Pattern, start: ISODate, end: ISODate): { date: ISODate; part: DayPart }[] {
  const out: { date: ISODate; part: DayPart }[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const part = partOn(p, d);
    if (part !== 'off') out.push({ date: d, part });
  }
  return out;
}
