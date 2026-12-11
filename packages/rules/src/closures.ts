import { addDays, rangesOverlap, yearOf, type ISODate } from './dates.ts';
import { halvesOf } from './pattern.ts';
import type { Closure } from './types.ts';

/** Academic years run 1 September to 31 August; returns the starting calendar year. */
export function academicYearOf(date: ISODate): number {
  return date.slice(5) >= '09-01' ? yearOf(date) : yearOf(date) - 1;
}

/**
 * The first existing closure that clashes with a new or edited one. Two
 * single-day closures on the same day clash only if their halves overlap
 * (an AM and a PM closure can sit side by side).
 */
export function closureClash(existing: readonly Closure[], candidate: Closure): Closure | null {
  for (const c of existing) {
    if (candidate.id && c.id === candidate.id) continue;
    if (!rangesOverlap(c.start, c.end, candidate.start, candidate.end)) continue;
    const single = c.start === c.end && candidate.start === candidate.end;
    if (single) {
      const a = halvesOf(c.part ?? 'full');
      const b = halvesOf(candidate.part ?? 'full');
      if (!a.some((h) => b.includes(h))) continue;
    }
    return c;
  }
  return null;
}

/**
 * Draft copies of one academic year's closures for the next year, each moved
 * 52 weeks (364 days) so it keeps its weekday. A starting point only: Easter
 * and summer dates need checking against the school's published dates.
 */
export function draftNextYear(closures: readonly Closure[], fromYear: number): Closure[] {
  return closures
    .filter((c) => academicYearOf(c.start) === fromYear)
    .sort((a, b) => (a.start < b.start ? -1 : 1))
    .map((c) => ({ start: addDays(c.start, 364), end: addDays(c.end, 364), kind: c.kind, title: c.title, part: c.part ?? 'full' }));
}

/** Easter Sunday (Gregorian), by the anonymous Gregorian algorithm. Easter moves spring and summer term dates. */
export function easterSunday(year: number): ISODate {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
