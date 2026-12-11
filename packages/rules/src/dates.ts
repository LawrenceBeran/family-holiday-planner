/**
 * Calendar date helpers. Dates are ISO strings (YYYY-MM-DD) with no time or
 * time zone, so every calculation is done on whole UTC days.
 */
export type ISODate = string;

const DAY_MS = 86_400_000;
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Days since 1970-01-01 for an ISO date. Throws on malformed input. */
export function toDayNumber(date: ISODate): number {
  const m = ISO_RE.exec(date);
  if (!m) throw new Error(`Invalid date: ${date}`);
  const [, y, mo, d] = m;
  const ms = Date.UTC(Number(y), Number(mo) - 1, Number(d));
  const back = new Date(ms);
  if (back.getUTCDate() !== Number(d) || back.getUTCMonth() !== Number(mo) - 1) {
    throw new Error(`Invalid date: ${date}`);
  }
  return Math.round(ms / DAY_MS);
}

export function fromDayNumber(n: number): ISODate {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

export function isValidDate(date: string): boolean {
  try {
    toDayNumber(date);
    return true;
  } catch {
    return false;
  }
}

export function addDays(date: ISODate, days: number): ISODate {
  return fromDayNumber(toDayNumber(date) + days);
}

/** Number of days from a to b (b - a). */
export function diffDays(a: ISODate, b: ISODate): number {
  return toDayNumber(b) - toDayNumber(a);
}

/** Day of week, 0 = Monday ... 6 = Sunday. */
export function dayOfWeek(date: ISODate): number {
  // 1970-01-01 was a Thursday (index 3).
  return (((toDayNumber(date) + 3) % 7) + 7) % 7;
}

export function isWeekend(date: ISODate): boolean {
  return dayOfWeek(date) >= 5;
}

export function mondayOf(date: ISODate): ISODate {
  return addDays(date, -dayOfWeek(date));
}

/** Every date from start to end inclusive. Empty if end is before start. */
export function eachDay(start: ISODate, end: ISODate): ISODate[] {
  const out: ISODate[] = [];
  const a = toDayNumber(start);
  const b = toDayNumber(end);
  for (let n = a; n <= b; n++) out.push(fromDayNumber(n));
  return out;
}

export function minDate(a: ISODate, b: ISODate): ISODate {
  return a <= b ? a : b;
}

export function maxDate(a: ISODate, b: ISODate): ISODate {
  return a >= b ? a : b;
}

/** True when the two inclusive ranges share at least one day. */
export function rangesOverlap(aStart: ISODate, aEnd: ISODate, bStart: ISODate, bEnd: ISODate): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

/** Inclusive overlap of two ranges, or null. */
export function intersectRange(
  aStart: ISODate,
  aEnd: ISODate,
  bStart: ISODate,
  bEnd: ISODate
): { start: ISODate; end: ISODate } | null {
  const start = maxDate(aStart, bStart);
  const end = minDate(aEnd, bEnd);
  return start <= end ? { start, end } : null;
}

function ymd(date: ISODate): [number, number, number] {
  toDayNumber(date);
  return [Number(date.slice(0, 4)), Number(date.slice(5, 7)), Number(date.slice(8, 10))];
}

function build(y: number, m: number, d: number): ISODate {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * Adds whole years. A 29 February start lands on 1 March in a non-leap year,
 * which is the usual reading for birthdays in England and Wales (inference:
 * statute does not say; contracts may differ).
 */
export function addYears(date: ISODate, years: number): ISODate {
  const [y, m, d] = ymd(date);
  if (m === 2 && d === 29 && daysInMonth(y + years, 2) === 28) return build(y + years, 3, 1);
  return build(y + years, m, d);
}

/** Adds whole months, clamping to the last day of the target month. */
export function addMonths(date: ISODate, months: number): ISODate {
  const [y, m, d] = ymd(date);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return build(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

/** A month-day such as "04-01" placed in a given year (29 Feb becomes 28 Feb when needed). */
export function monthDayInYear(monthDay: string, year: number): ISODate {
  const m = Number(monthDay.slice(0, 2));
  const d = Number(monthDay.slice(3, 5));
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) throw new Error(`Invalid month-day: ${monthDay}`);
  return build(year, m, Math.min(d, daysInMonth(year, m)));
}

export function yearOf(date: ISODate): number {
  return Number(date.slice(0, 4));
}

export function monthDayOf(date: ISODate): string {
  return date.slice(5, 10);
}
