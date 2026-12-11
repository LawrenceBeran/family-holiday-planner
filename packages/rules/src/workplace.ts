import { eachDay, intersectRange, type ISODate } from './dates.ts';
import { bankHolidayOn, companyDayOn, isEmployedOn, termOn, workdayInfo, type DateRange } from './employment.ts';
import { halvesOf, homeOn } from './pattern.ts';
import type { BankHoliday, DayChange, Employment, Half, WorkPlace } from './types.ts';

export function changesOn(changes: readonly DayChange[], personId: string, date: ISODate): DayChange[] {
  return changes.filter((c) => c.personId === personId && c.start <= date && date <= c.end);
}

/**
 * The halves someone works on a date and where: their pattern (less bank
 * holidays and company days), with home days from the pattern, then any day
 * changes on top. Leave is not taken off here.
 */
export function workingHalves(
  employments: readonly Employment[],
  bankHolidaysFor: (emp: Employment) => readonly BankHoliday[],
  changes: readonly DayChange[],
  personId: string,
  date: ISODate
): Map<Half, WorkPlace> {
  const out = new Map<Half, WorkPlace>();
  for (const emp of employments) {
    const info = workdayInfo(emp, bankHolidaysFor(emp), date);
    const term = termOn(emp, date);
    const place: WorkPlace = term && homeOn(term.pattern, date) ? 'home' : 'office';
    for (const h of info.open) out.set(h, place);
  }
  for (const c of changesOn(changes, personId, date)) for (const h of halvesOf(c.part)) out.set(h, c.place);
  return out;
}

/**
 * Days in lieu earned in a leave year: half a day for each half worked on a
 * bank holiday or company day through a day change marked "gives a day in lieu".
 */
export function lieuDays(emp: Employment, changes: readonly DayChange[], bankHolidays: readonly BankHoliday[], year: DateRange): number {
  let halves = 0;
  for (const c of changes) {
    if (c.personId !== emp.personId || !c.lieu) continue;
    const r = intersectRange(c.start, c.end, year.start, year.end);
    if (!r) continue;
    for (const date of eachDay(r.start, r.end)) {
      if (!isEmployedOn(emp, date)) continue;
      if (bankHolidayOn(bankHolidays, date)) halves += halvesOf(c.part).length;
      else {
        const cd = companyDayOn(emp, date);
        if (cd) halves += halvesOf(c.part).filter((h) => halvesOf(cd.part).includes(h)).length;
      }
    }
  }
  return halves * 0.5;
}
