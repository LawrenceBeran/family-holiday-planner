import { describe, expect, it } from 'vitest';
import { draftFrom, freeRange, moveHandle, snapWeekday, withHalfTerm, type TermDraft } from '../src/index.ts';

const year = { start: '2026-09-01', end: '2027-08-31' };
const free = { min: '2026-09-01', max: '2027-08-31' };
const autumn: TermDraft = { start: '2026-09-03', end: '2026-12-18', halfStart: '2026-10-26', halfEnd: '2026-10-30' };

describe('term bar', () => {
  it('snaps to weekdays in the direction of travel', () => {
    expect(snapWeekday('2026-10-24', 1)).toBe('2026-10-26'); // Sat to Mon
    expect(snapWeekday('2026-10-24', -1)).toBe('2026-10-23'); // Sat to Fri
  });

  it('starts a draft from a click: six weeks to a Friday', () => {
    expect(draftFrom('2026-09-05', free)).toEqual({ start: '2026-09-07', end: '2026-10-16', halfStart: null, halfEnd: null });
    expect(draftFrom('2026-09-03', { min: '2026-09-01', max: '2026-09-25' })!.end).toBe('2026-09-25');
  });

  it('puts a half term in the middle week', () => {
    expect(withHalfTerm({ start: '2026-09-03', end: '2026-12-18', halfStart: null, halfEnd: null })).toMatchObject({ halfStart: '2026-10-26', halfEnd: '2026-10-30' });
    expect(withHalfTerm({ start: '2026-09-07', end: '2026-09-11', halfStart: null, halfEnd: null }).halfStart).toBeNull();
  });

  it('moves handles onto weekdays without crossing', () => {
    expect(moveHandle(autumn, 'end', '2026-12-19', free).end).toBe('2026-12-21'); // Sat, moving later: Mon
    expect(moveHandle(autumn, 'end', '2026-12-13', free).end).toBe('2026-12-11'); // Sun, moving earlier: Fri
    expect(moveHandle(autumn, 'start', '2026-11-20', free).start).toBe('2026-10-23'); // stops before the half term
    expect(moveHandle(autumn, 'halfEnd', '2026-10-20', free).halfEnd).toBe('2026-10-26'); // not before half term start
    expect(moveHandle(autumn, 'halfStart', '2026-08-01', free).halfStart).toBe('2026-09-04'); // a teaching day stays before it
    expect(moveHandle(autumn, 'end', '2027-01-20', { ...free, max: '2027-01-04' }).end).toBe('2027-01-04'); // not into the next term
  });

  it('finds the free gap around a day', () => {
    const terms = [{ start: '2026-09-03', end: '2026-12-18' }, { start: '2027-04-12', end: '2027-07-21' }];
    expect(freeRange(terms, '2027-01-10', year)).toEqual({ min: '2026-12-19', max: '2027-04-11' });
    expect(freeRange(terms, '2026-10-01', year)).toBeNull();
  });
});
