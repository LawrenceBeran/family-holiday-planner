import { describe, expect, it } from 'vitest';
import { adultFreeHalves, coverage, enrolmentWarnings, gapRanges, schoolDay, weekdaysPattern, type CoverageInput, type Enrolment, type School } from '../src/index.ts';
import { EW, MON_TO_WED, booking, child, employment } from './fixtures.ts';

const school1: School = { id: 's1', name: 'Hill Primary', closures: [{ start: '2027-05-31', end: '2027-06-04', kind: 'holiday', title: 'May half term' }] };
const school2: School = { id: 's2', name: 'Vale College', closures: [{ start: '2027-06-02', end: '2027-06-02', kind: 'inset', title: 'INSET day' }] };

function enrol(childId: string, schoolId: string, over: Partial<Enrolment> = {}): Enrolment {
  return { id: `e-${childId}`, childId, schoolId, from: '2026-09-01', to: null, attendance: weekdaysPattern(), ...over };
}

function input(over: Partial<CoverageInput> = {}): CoverageInput {
  return {
    start: '2027-05-29',
    end: '2027-06-06',
    children: [child({ id: 'c1', name: 'Sam' }), child({ id: 'c2', name: 'Alex' })],
    schools: [school1, school2],
    enrolments: [enrol('c1', 's1'), enrol('c2', 's2')],
    adults: [
      { personId: 'a1', name: 'Pat', employments: [employment({ id: 'e1', personId: 'a1' })] },
      { personId: 'a2', name: 'Jo', employments: [employment({ id: 'e2', personId: 'a2', terms: [{ from: '2015-01-01', pattern: MON_TO_WED, allowanceDays: 15 }] })] }
    ],
    bookings: [],
    bankHolidays: { 'england-and-wales': EW },
    householdDivision: 'england-and-wales',
    events: [],
    cover: [],
    ...over
  };
}

const statusByDate = (days: ReturnType<typeof coverage>) => Object.fromEntries(days.map((d) => [d.date, d.status]));

describe('school days', () => {
  it('treats bank holidays, closures and non-attendance as out of school', () => {
    const i = input();
    expect(schoolDay(i, 'c2', '2027-05-31').closed[0]!.reason).toBe('Spring bank holiday');
    expect(schoolDay(i, 'c2', '2027-06-02').closed.map((c) => c.reason)).toEqual(['INSET day', 'INSET day']);
    expect(schoolDay(i, 'c2', '2027-06-03').inSchool).toEqual(['am', 'pm']);
    expect(schoolDay(i, 'c2', '2027-06-05').closed).toEqual([]); // Saturday
  });

  it('supports half-day closures', () => {
    const s: School = { id: 's1', name: 'x', closures: [{ start: '2027-07-21', end: '2027-07-21', kind: 'other', title: 'Early finish', part: 'pm' }] };
    const sd = schoolDay(input({ schools: [s] }), 'c1', '2027-07-21');
    expect(sd.inSchool).toEqual(['am']);
  });
});

describe('adult availability', () => {
  it('is free on leave, non-working days and bank holidays; busy at a blocking event', () => {
    const i = input({ bookings: [booking('2027-06-01', '2027-06-01', { personId: 'a1', endHalf: 'am' })] });
    const pat = i.adults[0]!;
    const jo = i.adults[1]!;
    expect(adultFreeHalves(pat, i, '2027-06-01')).toEqual(['am']);
    expect(adultFreeHalves(jo, i, '2027-06-03')).toEqual(['am', 'pm']);
    expect(adultFreeHalves(pat, i, '2027-05-31')).toEqual(['am', 'pm']);
    const withEvent = { ...i, events: [{ id: 'ev', title: 'Conference', kind: 'other' as const, start: '2027-06-03', end: '2027-06-03', personIds: ['a2'], blocksCover: true, childAway: false }] };
    expect(adultFreeHalves(jo, withEvent, '2027-06-03')).toEqual([]);
  });
});

describe('coverage', () => {
  it('marks each closure day covered or gap', () => {
    const days = coverage(input());
    expect(statusByDate(days)).toEqual({
      '2027-05-31': 'covered', // bank holiday: both adults home
      '2027-06-01': 'gap',
      '2027-06-02': 'gap',
      '2027-06-03': 'covered', // Jo does not work Thursdays
      '2027-06-04': 'covered'
    });
    expect(days.find((d) => d.date === '2027-06-03')!.children[0]!.halves[0]!.parents).toEqual(['Jo']);
  });

  it('turns a gap covered when a parent books leave', () => {
    const days = coverage(input({ bookings: [booking('2027-06-01', '2027-06-01', { personId: 'a1' })] }));
    expect(statusByDate(days)['2027-06-01']).toBe('covered');
  });

  it('counts planned leave but not cancelled leave', () => {
    const days = coverage(input({ bookings: [booking('2027-06-01', '2027-06-01', { personId: 'a1', status: 'cancelled' })] }));
    expect(statusByDate(days)['2027-06-01']).toBe('gap');
  });

  it('shows partly covered when only some children or half days are covered', () => {
    const days = coverage(input({ cover: [{ id: 'x', name: 'Grandma', start: '2027-06-02', end: '2027-06-02', part: 'full', childIds: ['c2'] }] }));
    const wed = days.find((d) => d.date === '2027-06-02')!;
    expect(wed.status).toBe('partial');
    expect(wed.children.find((c) => c.childId === 'c2')!.status).toBe('covered');
    expect(wed.usesExternal).toBe(true);

    const half = coverage(input({ cover: [{ id: 'y', name: 'Holiday club', start: '2027-06-01', end: '2027-06-01', part: 'am', childIds: [] }] }));
    expect(statusByDate(half)['2027-06-01']).toBe('partial');
  });

  it('needs no cover for a child away on a trip', () => {
    const days = coverage(
      input({ events: [{ id: 't', title: 'Scout camp', kind: 'club-trip', start: '2027-06-01', end: '2027-06-02', personIds: ['c1'], blocksCover: false, childAway: true }] })
    );
    expect(statusByDate(days)['2027-06-01']).toBe('covered');
    expect(statusByDate(days)['2027-06-02']).toBe('partial'); // Alex still has an INSET day with nobody home
  });

  it('counts an adult on the same trip as the child as cover', () => {
    const days = coverage(
      input({ events: [{ id: 'f', title: 'Cornwall', kind: 'family-trip', start: '2027-06-01', end: '2027-06-01', personIds: ['a1', 'c1'], blocksCover: false, childAway: false }] })
    );
    const tue = days.find((d) => d.date === '2027-06-01')!;
    expect(tue.status).toBe('covered');
    expect(tue.children[0]!.halves[0]!.parents).toEqual(['Pat']);
  });

  it('drops an adult at an event that blocks cover', () => {
    const days = coverage(
      input({ events: [{ id: 'e', title: 'Work trip', kind: 'other', start: '2027-06-03', end: '2027-06-03', personIds: ['a2'], blocksCover: true, childAway: false }] })
    );
    expect(statusByDate(days)['2027-06-03']).toBe('gap');
  });

  it('needs cover for non-attended half days in term time', () => {
    const partTimeSchool = enrol('c2', 's2', { attendance: { anchor: '2024-01-01', weeks: [['full', 'full', 'full', 'full', 'am', 'off', 'off']] } });
    const days = coverage(input({ start: '2027-06-07', end: '2027-06-11', enrolments: [enrol('c1', 's1'), partTimeSchool], adults: [input().adults[0]!] }));
    expect(days).toHaveLength(1);
    expect(days[0]).toMatchObject({ date: '2027-06-11', status: 'gap' });
    expect(days[0]!.children[0]!.halves.map((h) => h.half)).toEqual(['pm']);
  });

  it('ignores children with no enrolment', () => {
    const days = coverage(input({ enrolments: [] }));
    expect(days).toEqual([]);
  });

  it('counts an older sibling at home as cover, from the date they can give it', () => {
    const alex = { ...child({ id: 'c2', name: 'Alex' }), canCoverFrom: '2027-01-01', noCoverFrom: '2027-01-01' };
    const days = coverage(input({ children: [child({ id: 'c1', name: 'Sam' }), alex] }));
    const sam = (date: string) => days.find((d) => d.date === date)!.children.find((c) => c.childId === 'c1')!;
    expect(sam('2027-06-02').status).toBe('covered'); // Alex is off for an INSET day
    expect(sam('2027-06-02').halves[0]!.parents).toEqual(['Alex']);
    expect(sam('2027-06-01').status).toBe('gap'); // Alex is in school
    // Alex needs no cover himself.
    expect(days.some((d) => d.children.some((c) => c.childId === 'c2'))).toBe(false);
    // Before the date, Alex gives no cover.
    const earlier = coverage(input({ children: [child({ id: 'c1', name: 'Sam' }), { ...alex, canCoverFrom: '2027-07-01' }] }));
    expect(earlier.find((d) => d.date === '2027-06-02')!.children.find((c) => c.childId === 'c1')!.status).toBe('gap');
    // A child who still needs cover themselves cannot cover anyone else.
    const notAlone = coverage(input({ children: [child({ id: 'c1', name: 'Sam' }), { ...alex, noCoverFrom: null }] }));
    expect(notAlone.find((d) => d.date === '2027-06-02')!.children.find((c) => c.childId === 'c1')!.status).toBe('gap');
  });

  it('stops needing cover for a child from the date they can be home alone', () => {
    const sam = { ...child({ id: 'c1', name: 'Sam' }), noCoverFrom: '2027-06-02' };
    const days = coverage(input({ children: [sam] }));
    expect(days.map((d) => d.date)).toEqual(['2027-05-31', '2027-06-01']);
  });

  it('groups gaps into ranges across weekends', () => {
    const s: School = { id: 's1', name: 'x', closures: [{ start: '2027-07-23', end: '2027-07-27', kind: 'holiday', title: 'Summer' }] };
    const days = coverage(input({ start: '2027-07-23', end: '2027-07-27', schools: [s], enrolments: [enrol('c1', 's1')], adults: [input().adults[0]!] }));
    expect(gapRanges(days)).toEqual([{ start: '2027-07-23', end: '2027-07-27', status: 'gap', days: 3 }]);
  });
});

describe('school changeover', () => {
  // Sam leaves Hill on Wed 21 Jul 2027 and starts Vale on Mon 6 Sep 2027.
  const changeover = [enrol('c1', 's1', { id: 'a', to: '2027-07-21' }), enrol('c1', 's2', { id: 'b', from: '2027-09-06' })];
  const i = input({ children: [child({ id: 'c1', name: 'Sam' })], enrolments: changeover, start: '2027-07-19', end: '2027-09-10' });

  it('needs cover on weekdays between leaving one school and starting the next', () => {
    expect(schoolDay(i, 'c1', '2027-07-22').closed.map((c) => c.reason)).toEqual(['Between schools', 'Between schools']);
    expect(schoolDay(i, 'c1', '2027-07-24').closed).toEqual([]); // Saturday
    const days = coverage(i).filter((d) => d.children.some((c) => c.childId === 'c1'));
    expect(days[0]!.date).toBe('2027-07-22');
    expect(days[days.length - 1]!.date).toBe('2027-09-03');
  });

  it('knows nothing after the last school ends', () => {
    expect(schoolDay({ ...i, enrolments: [changeover[0]!] }, 'c1', '2027-07-22').closed).toEqual([]);
  });

  it('warns about overlapping schools and a missing next school', () => {
    const names = { s1: 'Hill', s2: 'Vale' };
    const kids = [child({ id: 'c1', name: 'Sam' }), child({ id: 'c2', name: 'Alex' })];
    expect(enrolmentWarnings(kids, changeover, names).map((w) => w.code)).toEqual(['no-enrolment']);
    const overlap = [enrol('c1', 's1', { id: 'a' }), enrol('c1', 's2', { id: 'b', from: '2027-09-06' })];
    expect(enrolmentWarnings(kids.slice(0, 1), overlap, names)[0]!.message).toMatch(/Hill and Vale at the same time from 2027-09-06/);
    const leaving = [enrol('c1', 's1', { id: 'a', to: '2027-07-21' })];
    expect(enrolmentWarnings(kids.slice(0, 1), leaving, names)[0]!.code).toBe('no-next-school');
    expect(enrolmentWarnings([{ ...kids[0]!, noCoverFrom: '2027-07-01' }], leaving, names)).toEqual([]);
  });
});
