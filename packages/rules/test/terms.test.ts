import { describe, expect, it } from 'vitest';
import { closureClash, missingTerms, defaultBreakTitle, defaultTermTitle, halfTermTitle, shiftTerm, termBreaks, termClash, termProblem, type Term } from '../src/index.ts';

// An invented 2026/27 year shaped like a typical English school's published dates.
const year: Term[] = [
  { id: 'aut', title: 'Autumn term', start: '2026-09-03', end: '2026-12-18', halfTermStart: '2026-10-26', halfTermEnd: '2026-10-30' },
  { id: 'spr', title: 'Spring term', start: '2027-01-05', end: '2027-03-26', halfTermStart: '2027-02-15', halfTermEnd: '2027-02-19' },
  { id: 'sum', title: 'Summer term', start: '2027-04-12', end: '2027-07-21', halfTermStart: '2027-05-31', halfTermEnd: '2027-06-04', breakAfter: 'Summer holidays' }
];

describe('terms', () => {
  it('works out half terms and the breaks between terms', () => {
    expect(termBreaks(year).map((c) => [c.title, c.start, c.end, c.fromTerm?.type])).toEqual([
      ['Autumn half term', '2026-10-26', '2026-10-30', 'half-term'],
      ['Christmas holiday', '2026-12-21', '2027-01-04', 'break'],
      ['Spring half term', '2027-02-15', '2027-02-19', 'half-term'],
      ['Easter holiday', '2027-03-29', '2027-04-09', 'break'],
      ['Summer half term', '2027-05-31', '2027-06-04', 'half-term']
    ]);
  });

  it('implies nothing after the last term entered', () => {
    expect(termBreaks(year).some((c) => c.start > '2027-07-21')).toBe(false);
  });

  it('uses a renamed break and ignores entry order', () => {
    const next: Term = { id: 'aut27', title: 'Autumn term', start: '2027-09-02', end: '2027-12-17' };
    const breaks = termBreaks([next, ...year]);
    const summer = breaks.find((c) => c.id === 'break-sum')!;
    expect([summer.title, summer.start, summer.end]).toEqual(['Summer holidays', '2027-07-22', '2027-09-01']);
  });

  it('skips a gap that is only a weekend, and trims weekends off a break', () => {
    const t: Term[] = [
      { id: 'a1', title: 'Autumn 1', start: '2026-09-03', end: '2026-10-23' }, // Fri
      { id: 'a2', title: 'Autumn 2', start: '2026-10-26', end: '2026-12-18' } // Mon
    ];
    expect(termBreaks(t)).toEqual([]);
    // Ends Fri 18 Dec, next starts Tue 5 Jan: break is Mon 21 Dec to Mon 4 Jan, not from Sat 19 Dec.
    const b = termBreaks([t[1]!, { id: 's', title: 'Spring 1', start: '2027-01-05', end: '2027-02-12' }]);
    expect([b[0]!.start, b[0]!.end]).toEqual(['2026-12-21', '2027-01-04']);
  });

  it('assumes nothing across a gap where terms are missing', () => {
    const later: Term = { id: 'aut28', title: 'Autumn term', start: '2028-09-04', end: '2028-12-15' };
    const breaks = termBreaks([...year, later]);
    expect(breaks.some((c) => c.id === 'break-sum')).toBe(false);
    expect(missingTerms([...year, later]).map((m) => [m.after.id, m.before.id])).toEqual([['sum', 'aut28']]);
    expect(missingTerms(year)).toEqual([]);
  });

  it('names terms, breaks and half terms', () => {
    expect(defaultTermTitle('2026-09-03')).toBe('Autumn term');
    expect(defaultTermTitle('2027-01-05')).toBe('Spring term');
    expect(defaultTermTitle('2027-04-12')).toBe('Summer term');
    expect(defaultBreakTitle('2027-05-31', '2027-06-04')).toBe('May half term');
    expect(defaultBreakTitle('2027-07-22', '2027-09-01')).toBe('Summer holiday');
    expect(halfTermTitle({ title: 'Autumn 1' })).toBe('Autumn 1 half term');
  });

  it('checks a term on its own', () => {
    expect(termProblem(year[0]!)).toBeNull();
    expect(termProblem({ ...year[0]!, end: '2026-09-01' })).toMatch(/before the first/);
    expect(termProblem({ ...year[0]!, halfTermEnd: null })).toMatch(/both/);
    expect(termProblem({ ...year[0]!, halfTermStart: '2026-12-14', halfTermEnd: '2026-12-21' })).toMatch(/inside the term/);
  });

  it('refuses overlapping terms but not the term being edited', () => {
    expect(termClash(year, { title: 'x', start: '2026-12-01', end: '2027-01-10' })?.id).toBe('aut');
    expect(termClash(year, { ...year[0]!, end: '2026-12-17' })).toBeNull();
  });

  it('lets entered closures be checked against breaks from terms', () => {
    const breaks = termBreaks(year);
    expect(closureClash(breaks, { start: '2027-01-04', end: '2027-01-04', kind: 'inset', title: 'INSET day' })?.title).toBe('Christmas holiday');
    expect(closureClash(breaks, { start: '2027-01-05', end: '2027-01-05', kind: 'inset', title: 'INSET day' })).toBeNull();
  });

  it('moves a term 52 weeks on, keeping weekdays', () => {
    expect(shiftTerm(year[0]!)).toMatchObject({ start: '2027-09-02', end: '2027-12-17', halfTermStart: '2027-10-25', halfTermEnd: '2027-10-29' });
  });
});
