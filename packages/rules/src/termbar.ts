import { addDays, diffDays, isWeekend, maxDate, minDate, mondayOf, type ISODate } from './dates.ts';

/** A term being drawn on the term bar. */
export interface TermDraft {
  start: ISODate;
  end: ISODate;
  halfStart: ISODate | null;
  halfEnd: ISODate | null;
}

export type TermHandle = 'start' | 'end' | 'halfStart' | 'halfEnd';

/** The nearest weekday on or after (dir 1) or on or before (dir -1) a date. */
export function snapWeekday(date: ISODate, dir: 1 | -1): ISODate {
  let d = date;
  while (isWeekend(d)) d = addDays(d, dir);
  return d;
}

/** Where a handle may go: between its neighbours, inside the free range. */
export function handleRange(d: TermDraft, h: TermHandle, free: { min: ISODate; max: ISODate }): { lo: ISODate; hi: ISODate } {
  switch (h) {
    case 'start':
      return { lo: free.min, hi: d.halfStart ? addDays(d.halfStart, -1) : d.end };
    case 'end':
      return { lo: d.halfEnd ? addDays(d.halfEnd, 1) : d.start, hi: free.max };
    case 'halfStart':
      return { lo: addDays(d.start, 1), hi: d.halfEnd ?? addDays(d.end, -1) };
    case 'halfEnd':
      return { lo: d.halfStart ?? addDays(d.start, 1), hi: addDays(d.end, -1) };
  }
}

/**
 * Moves one handle towards a date. It stops at its neighbours (so a term
 * never turns inside out or overlaps another) and lands on a weekday,
 * preferring the direction of travel. Returns the draft unchanged if
 * there is no weekday it can use.
 */
export function moveHandle(d: TermDraft, h: TermHandle, to: ISODate, free: { min: ISODate; max: ISODate }): TermDraft {
  const current = d[h];
  if (!current) return d;
  const { lo, hi } = handleRange(d, h, free);
  if (lo > hi) return d;
  const target = minDate(maxDate(to, lo), hi);
  const dir: 1 | -1 = target >= current ? 1 : -1;
  let snapped = snapWeekday(target, dir);
  if (snapped < lo || snapped > hi) snapped = snapWeekday(target, dir === 1 ? -1 : 1);
  if (snapped < lo || snapped > hi) return d;
  return { ...d, [h]: snapped };
}

/** A starting draft from a clicked day: that weekday to the Friday of its sixth week, inside the free range. */
export function draftFrom(date: ISODate, free: { min: ISODate; max: ISODate }): TermDraft | null {
  const start = snapWeekday(maxDate(date, free.min), 1);
  if (start > free.max) return null;
  const end = snapWeekday(minDate(addDays(mondayOf(start), 5 * 7 + 4), free.max), -1);
  if (end < start) return null;
  return { start, end, halfStart: null, halfEnd: null };
}

/** Adds a Monday-to-Friday half term in the middle week, if the term is long enough for teaching days either side. */
export function withHalfTerm(d: TermDraft): TermDraft {
  const mid = addDays(d.start, Math.floor(diffDays(d.start, d.end) / 2));
  const mon = mondayOf(mid);
  const fri = addDays(mon, 4);
  if (mon <= d.start || fri >= d.end) return d;
  return { ...d, halfStart: mon, halfEnd: fri };
}

/** The free range around a day: from the day after the previous term to the day before the next, within the school year. */
export function freeRange(terms: readonly { start: ISODate; end: ISODate }[], around: ISODate, year: { start: ISODate; end: ISODate }): { min: ISODate; max: ISODate } | null {
  if (terms.some((t) => t.start <= around && around <= t.end)) return null;
  let min = year.start;
  let max = year.end;
  for (const t of terms) {
    if (t.end < around) min = maxDate(min, addDays(t.end, 1));
    if (t.start > around) max = minDate(max, addDays(t.start, -1));
  }
  return { min, max };
}
