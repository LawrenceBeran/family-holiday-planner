import { describe, expect, it } from 'vitest';
import { academicYearOf, closureClash, draftNextYear, easterSunday, type Closure } from '../src/index.ts';

const c = (id: string, start: string, end: string, part: Closure['part'] = 'full'): Closure => ({ id, start, end, kind: 'holiday', title: id, part });

describe('closures', () => {
  it('puts a closure in the academic year it starts in', () => {
    expect(academicYearOf('2027-07-05')).toBe(2026); // summer holiday ends the 2026/27 year
    expect(academicYearOf('2027-09-01')).toBe(2027);
    expect(academicYearOf('2027-08-31')).toBe(2026);
  });

  it('finds an overlapping closure', () => {
    const list = [c('xmas', '2026-12-19', '2027-01-04'), c('inset', '2027-01-05', '2027-01-05')];
    expect(closureClash(list, c('new', '2027-01-04', '2027-01-06'))?.id).toBe('xmas');
    expect(closureClash(list, c('new', '2027-01-06', '2027-01-08'))).toBeNull();
  });

  it('ignores the closure being edited', () => {
    const list = [c('xmas', '2026-12-19', '2027-01-04')];
    expect(closureClash(list, c('xmas', '2026-12-18', '2027-01-04'))).toBeNull();
  });

  it('lets a morning and an afternoon closure share a day', () => {
    const list = [c('am', '2027-03-01', '2027-03-01', 'am')];
    expect(closureClash(list, c('pm', '2027-03-01', '2027-03-01', 'pm'))).toBeNull();
    expect(closureClash(list, c('full', '2027-03-01', '2027-03-01'))?.id).toBe('am');
  });

  it('drafts next year 52 weeks on, from the chosen academic year only', () => {
    const list = [c('summer26', '2026-07-06', '2026-09-02'), c('oct', '2026-10-19', '2026-10-30'), c('summer27', '2027-07-05', '2027-09-01')];
    const draft = draftNextYear(list, 2026);
    expect(draft.map((d) => [d.title, d.start, d.end])).toEqual([
      ['oct', '2027-10-18', '2027-10-29'],
      ['summer27', '2028-07-03', '2028-08-30']
    ]);
  });

  it('knows Easter Sunday (matches the GOV.UK Good Friday and Easter Monday dates)', () => {
    expect(easterSunday(2026)).toBe('2026-04-05');
    expect(easterSunday(2027)).toBe('2027-03-28');
    expect(easterSunday(2028)).toBe('2028-04-16');
    expect(easterSunday(2029)).toBe('2029-04-01');
  });
});
