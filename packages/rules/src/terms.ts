import { addDays, diffDays, isWeekend, rangesOverlap, toDayNumber, fromDayNumber, type ISODate } from './dates.ts';
import type { Closure, Term } from './types.ts';

const month = (d: ISODate) => Number(d.slice(5, 7));

/** A suggested name for a term starting on a date (England's three-term year). */
export function defaultTermTitle(start: ISODate): string {
  const m = month(start);
  if (m >= 8 && m <= 11) return 'Autumn term';
  if (m === 12 || m <= 3) return 'Spring term';
  return 'Summer term';
}

/** An automatic name for a break between terms, from the month at its middle. */
export function defaultBreakTitle(start: ISODate, end: ISODate): string {
  const mid = fromDayNumber(Math.floor((toDayNumber(start) + toDayNumber(end)) / 2));
  const m = month(mid);
  if (m === 10 || m === 11) return 'October half term';
  if (m === 12 || m === 1) return 'Christmas holiday';
  if (m === 2) return 'February half term';
  if (m === 3 || m === 4) return 'Easter holiday';
  if (m === 5 || m === 6) return 'May half term';
  if (m >= 7 && m <= 9) return 'Summer holiday';
  return 'School holiday';
}

/** "Autumn term" gives "Autumn half term"; "Autumn 1" gives "Autumn 1 half term". */
export function halfTermTitle(term: Pick<Term, 'title'>): string {
  return `${term.title.replace(/\s+term$/i, '').trim() || 'Term'} half term`;
}

/** Trims a date range to its first and last weekdays; null if it holds none. */
function weekdaysOnly(start: ISODate, end: ISODate): [ISODate, ISODate] | null {
  let s = start;
  let e = end;
  while (s <= e && isWeekend(s)) s = addDays(s, 1);
  while (e >= s && isWeekend(e)) e = addDays(e, -1);
  return s <= e ? [s, e] : null;
}

/**
 * The longest gap between terms read as a holiday (11 weeks; independent
 * schools' summers run to about 10). A longer gap means terms are missing,
 * so nothing is assumed about it.
 */
export const MAX_BREAK_DAYS = 77;

export function sortTerms<T extends Term>(terms: readonly T[]): T[] {
  return [...terms].sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

/**
 * The days off implied by term dates: each half term, and each gap between
 * one term's last day and the next term's first day that holds a weekday.
 * Nothing is implied before the first term, after the last one, or across a
 * gap longer than MAX_BREAK_DAYS (see missingTerms).
 */
export function termBreaks(terms: readonly Term[]): Closure[] {
  const sorted = sortTerms(terms);
  const out: Closure[] = [];
  sorted.forEach((t, i) => {
    if (t.halfTermStart && t.halfTermEnd) {
      const r = weekdaysOnly(t.halfTermStart, t.halfTermEnd);
      if (r) out.push({ id: t.id ? `half-${t.id}` : undefined, start: r[0], end: r[1], kind: 'holiday', title: halfTermTitle(t), part: 'full', fromTerm: { termId: t.id, type: 'half-term' } });
    }
    const next = sorted[i + 1];
    if (!next || diffDays(t.end, next.start) - 1 > MAX_BREAK_DAYS) return;
    const r = weekdaysOnly(addDays(t.end, 1), addDays(next.start, -1));
    if (r) out.push({ id: t.id ? `break-${t.id}` : undefined, start: r[0], end: r[1], kind: 'holiday', title: t.breakAfter?.trim() || defaultBreakTitle(r[0], r[1]), part: 'full', fromTerm: { termId: t.id, type: 'break' } });
  });
  return out.sort((a, b) => (a.start < b.start ? -1 : 1));
}

/** Problems with one term on its own, or null if it is fine. */
export function termProblem(t: Term): string | null {
  if (t.end < t.start) return 'The last day is before the first day.';
  const hs = t.halfTermStart ?? null;
  const he = t.halfTermEnd ?? null;
  if (!hs !== !he) return 'Give both the first and last day of the half term, or neither.';
  if (hs && he) {
    if (he < hs) return 'The half term ends before it starts.';
    if (hs <= t.start || he >= t.end || he <= t.start) return 'The half term must fall inside the term, with teaching days before and after it.';
  }
  return null;
}

/** The first existing term that overlaps a new or edited one. */
export function termClash<T extends Term>(existing: readonly T[], candidate: Term): T | null {
  return existing.find((t) => !(candidate.id && t.id === candidate.id) && rangesOverlap(t.start, t.end, candidate.start, candidate.end)) ?? null;
}

/** Moves a term 52 weeks (364 days) on so every date keeps its weekday. */
export function shiftTerm(t: Term, days = 364): Term {
  return {
    title: t.title,
    start: addDays(t.start, days),
    end: addDays(t.end, days),
    halfTermStart: t.halfTermStart ? addDays(t.halfTermStart, days) : null,
    halfTermEnd: t.halfTermEnd ? addDays(t.halfTermEnd, days) : null,
    breakAfter: t.breakAfter ?? null
  };
}

/** Gaps between terms too long to be a holiday: terms that still need entering. */
export function missingTerms(terms: readonly Term[]): { after: Term; before: Term }[] {
  const sorted = sortTerms(terms);
  return sorted.slice(1).flatMap((next, i) => (diffDays(sorted[i]!.end, next.start) - 1 > MAX_BREAK_DAYS ? [{ after: sorted[i]!, before: next }] : []));
}
