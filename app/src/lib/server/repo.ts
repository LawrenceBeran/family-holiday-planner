import { randomUUID } from 'node:crypto';
import type {
	Adjustment,
	BankHoliday,
	Booking,
	Child,
	Closure,
	CoverAssignment,
	DayChange,
	Division,
	Employment,
	Enrolment,
	FamilyEvent,
	School,
	Term
} from '@fhp/rules';
import { termBreaks } from '@fhp/rules';
import { getDb } from './db.ts';

export const DIVISIONS: Division[] = ['england-and-wales', 'scotland', 'northern-ireland'];

export interface Person {
	id: string;
	name: string;
	role: 'adult' | 'child';
	dateOfBirth: string | null;
	disabilityAward: boolean;
	colour: string;
	sort: number;
	/** Children only: see Child.noCoverFrom and Child.canCoverFrom. */
	noCoverFrom?: string | null;
	canCoverFrom?: string | null;
}

export interface ParentalPrior {
	personId: string;
	childId: string;
	weeks: number;
}

export interface CoverPerson {
	id: string;
	name: string;
	notes: string | null;
}

export interface SchoolRecord extends School {
	url: string | null;
	terms: Term[];
}

export interface Household {
	name: string;
	division: Division;
	people: Person[];
	adults: Person[];
	children: (Child & { colour: string })[];
	employments: Employment[];
	adjustments: Adjustment[];
	bookings: Booking[];
	parentalPrior: ParentalPrior[];
	schools: SchoolRecord[];
	enrolments: Enrolment[];
	events: FamilyEvent[];
	coverPeople: CoverPerson[];
	cover: CoverAssignment[];
	dayChanges: DayChange[];
	/** Household setting: an adult working from home counts as cover. */
	homeWorkingCovers: boolean;
	bankHolidays: Record<Division, BankHoliday[]>;
}

export const newId = () => randomUUID();

const PALETTE = ['#2f6f73', '#c2571a', '#6b4fa0', '#b8326b', '#3a7d2c', '#8a6d1f', '#1f5fa8', '#7a3b2e'];

export function getSetting(key: string): string | null {
	const row = getDb().prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
	return row?.value ?? null;
}

export function setSetting(key: string, value: string): void {
	getDb().prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}

type Row = Record<string, unknown>;
const all = (sql: string, ...args: unknown[]) => getDb().prepare(sql).all(...args) as Row[];
const s = (v: unknown) => (v === null || v === undefined ? null : String(v));

function toPerson(r: Row): Person {
	return {
		id: String(r.id),
		name: String(r.name),
		role: r.role as Person['role'],
		dateOfBirth: s(r.date_of_birth),
		disabilityAward: !!r.disability_award,
		colour: String(r.colour),
		sort: Number(r.sort),
		noCoverFrom: s(r.no_cover_from),
		canCoverFrom: s(r.can_cover_from)
	};
}

export function listPeople(): Person[] {
	return all('SELECT * FROM people ORDER BY role, sort, name').map(toPerson);
}

export function loadHousehold(): Household {
	const people = listPeople();
	const employments = all('SELECT * FROM employments').map((r) => ({ ...JSON.parse(String(r.data)), id: String(r.id), personId: String(r.person_id) }) as Employment);
	const adjustments: Adjustment[] = all('SELECT * FROM adjustments ORDER BY leave_year_start').map((r) => ({
		id: String(r.id),
		personId: String(r.person_id),
		leaveYearStart: String(r.leave_year_start),
		kind: r.kind as Adjustment['kind'],
		days: Number(r.days),
		expiry: s(r.expiry),
		note: s(r.note)
	}));
	const bookings: Booking[] = all('SELECT * FROM bookings ORDER BY start_date').map((r) => ({
		id: String(r.id),
		personId: String(r.person_id),
		type: r.type as Booking['type'],
		start: String(r.start_date),
		end: String(r.end_date),
		startHalf: r.start_half as Booking['startHalf'],
		endHalf: r.end_half as Booking['endHalf'],
		status: r.status as Booking['status'],
		childId: s(r.child_id),
		notes: s(r.notes)
	}));
	const closures = all('SELECT * FROM closures ORDER BY start_date');
	const terms = all('SELECT * FROM terms ORDER BY start_date');
	const schools: SchoolRecord[] = all('SELECT * FROM schools ORDER BY name').map((r) => {
		const entered: Closure[] = closures
			.filter((c) => c.school_id === r.id)
			.map((c) => ({ id: String(c.id), start: String(c.start_date), end: String(c.end_date), kind: c.kind as Closure['kind'], title: String(c.title), part: c.part as Closure['part'] }));
		const schoolTerms: Term[] = terms
			.filter((t) => t.school_id === r.id)
			.map((t) => ({ id: String(t.id), title: String(t.title), start: String(t.start_date), end: String(t.end_date), halfTermStart: s(t.half_start), halfTermEnd: s(t.half_end), breakAfter: s(t.break_after) }));
		return {
			id: String(r.id),
			name: String(r.name),
			url: s(r.url),
			terms: schoolTerms,
			closures: [...entered, ...termBreaks(schoolTerms)].sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0))
		};
	});
	const enrolments: Enrolment[] = all('SELECT * FROM enrolments ORDER BY from_date').map((r) => ({
		id: String(r.id),
		childId: String(r.child_id),
		schoolId: String(r.school_id),
		from: String(r.from_date),
		to: s(r.to_date),
		attendance: JSON.parse(String(r.attendance))
	}));
	const events: FamilyEvent[] = all('SELECT * FROM events ORDER BY start_date').map((r) => ({
		id: String(r.id),
		title: String(r.title),
		kind: r.kind as FamilyEvent['kind'],
		start: String(r.start_date),
		end: String(r.end_date),
		personIds: JSON.parse(String(r.person_ids)),
		blocksCover: !!r.blocks_cover,
		childAway: !!r.child_away
	}));
	const cover: CoverAssignment[] = all('SELECT * FROM cover ORDER BY start_date').map((r) => ({
		id: String(r.id),
		name: String(r.name),
		start: String(r.start_date),
		end: String(r.end_date),
		part: r.part as CoverAssignment['part'],
		childIds: JSON.parse(String(r.child_ids))
	}));
	const bankHolidays = Object.fromEntries(DIVISIONS.map((d) => [d, [] as BankHoliday[]])) as Record<Division, BankHoliday[]>;
	for (const r of all('SELECT * FROM bank_holidays ORDER BY date')) {
		bankHolidays[r.division as Division]?.push({ date: String(r.date), title: String(r.title) });
	}
	return {
		name: getSetting('household_name') ?? 'Our family',
		division: (getSetting('division') as Division | null) ?? 'england-and-wales',
		people,
		adults: people.filter((p) => p.role === 'adult'),
		children: people
			.filter((p) => p.role === 'child')
			.map((p) => ({ id: p.id, name: p.name, dateOfBirth: p.dateOfBirth ?? '2000-01-01', disabilityAward: p.disabilityAward, colour: p.colour, noCoverFrom: p.noCoverFrom ?? null, canCoverFrom: p.canCoverFrom ?? null })),
		employments,
		adjustments,
		bookings,
		parentalPrior: all('SELECT * FROM parental_prior').map((r) => ({ personId: String(r.person_id), childId: String(r.child_id), weeks: Number(r.weeks) })),
		schools,
		enrolments,
		events,
		coverPeople: all('SELECT * FROM cover_people ORDER BY name').map((r) => ({ id: String(r.id), name: String(r.name), notes: s(r.notes) })),
		cover,
		dayChanges: all('SELECT * FROM day_changes ORDER BY start_date').map((r) => ({
			id: String(r.id),
			personId: String(r.person_id),
			start: String(r.start_date),
			end: String(r.end_date),
			part: r.part as DayChange['part'],
			place: r.place as DayChange['place'],
			lieu: !!r.lieu,
			note: s(r.note)
		})),
		homeWorkingCovers: getSetting('home_working_covers') !== '0',
		bankHolidays
	};
}

/* Day changes */

export function saveDayChange(c: Omit<DayChange, 'id'> & { id?: string }): void {
	getDb()
		.prepare(
			`INSERT INTO day_changes (id, person_id, start_date, end_date, part, place, lieu, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT(id) DO UPDATE SET start_date = excluded.start_date, end_date = excluded.end_date, part = excluded.part, place = excluded.place, lieu = excluded.lieu, note = excluded.note`
		)
		.run(c.id || newId(), c.personId, c.start, c.end, c.part, c.place, c.lieu ? 1 : 0, c.note ?? null);
}

export function deleteDayChange(id: string): void {
	getDb().prepare('DELETE FROM day_changes WHERE id = ?').run(id);
}

/* People */

export function savePerson(p: Omit<Person, 'id' | 'colour' | 'sort'> & { id?: string; colour?: string }): string {
	const db = getDb();
	if (p.id) {
		db.prepare('UPDATE people SET name = ?, date_of_birth = ?, disability_award = ?, colour = COALESCE(?, colour), no_cover_from = ?, can_cover_from = ? WHERE id = ?').run(
			p.name,
			p.dateOfBirth,
			p.disabilityAward ? 1 : 0,
			p.colour ?? null,
			p.noCoverFrom ?? null,
			p.canCoverFrom ?? null,
			p.id
		);
		return p.id;
	}
	const id = newId();
	const count = (db.prepare('SELECT COUNT(*) AS n FROM people').get() as { n: number }).n;
	db.prepare('INSERT INTO people (id, name, role, date_of_birth, disability_award, colour, sort) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
		id,
		p.name,
		p.role,
		p.dateOfBirth,
		p.disabilityAward ? 1 : 0,
		p.colour ?? PALETTE[count % PALETTE.length],
		count
	);
	return id;
}

export function deletePerson(id: string): void {
	getDb().prepare('DELETE FROM people WHERE id = ?').run(id);
}

/* Employment */

export function saveEmployment(e: Employment): string {
	const id = e.id || newId();
	const { id: _id, personId, ...data } = e;
	getDb()
		.prepare('INSERT INTO employments (id, person_id, data) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, person_id = excluded.person_id')
		.run(id, personId, JSON.stringify(data));
	return id;
}

export function deleteEmployment(id: string): void {
	getDb().prepare('DELETE FROM employments WHERE id = ?').run(id);
}

/* Adjustments */

export function saveAdjustment(a: Omit<Adjustment, 'id'> & { id?: string }): void {
	getDb()
		.prepare(
			`INSERT INTO adjustments (id, person_id, leave_year_start, kind, days, expiry, note) VALUES (@id, @personId, @leaveYearStart, @kind, @days, @expiry, @note)
			 ON CONFLICT(id) DO UPDATE SET leave_year_start = excluded.leave_year_start, kind = excluded.kind, days = excluded.days, expiry = excluded.expiry, note = excluded.note`
		)
		.run({ ...a, id: a.id || newId(), expiry: a.expiry ?? null, note: a.note ?? null });
}

export function deleteAdjustment(id: string): void {
	getDb().prepare('DELETE FROM adjustments WHERE id = ?').run(id);
}

export function setParentalPrior(personId: string, childId: string, weeks: number): void {
	getDb()
		.prepare('INSERT INTO parental_prior (person_id, child_id, weeks) VALUES (?, ?, ?) ON CONFLICT(person_id, child_id) DO UPDATE SET weeks = excluded.weeks')
		.run(personId, childId, weeks);
}

/* Bookings */

export function saveBooking(b: Omit<Booking, 'id'> & { id?: string }): string {
	const id = b.id || newId();
	getDb()
		.prepare(
			`INSERT INTO bookings (id, person_id, type, start_date, end_date, start_half, end_half, status, child_id, notes)
			 VALUES (@id, @personId, @type, @start, @end, @startHalf, @endHalf, @status, @childId, @notes)
			 ON CONFLICT(id) DO UPDATE SET person_id = excluded.person_id, type = excluded.type, start_date = excluded.start_date, end_date = excluded.end_date,
			 start_half = excluded.start_half, end_half = excluded.end_half, status = excluded.status, child_id = excluded.child_id, notes = excluded.notes`
		)
		.run({ ...b, id, childId: b.childId ?? null, notes: b.notes ?? null });
	return id;
}

export function deleteBooking(id: string): void {
	getDb().prepare('DELETE FROM bookings WHERE id = ?').run(id);
}

/* Schools */

export function saveSchool(sc: { id?: string; name: string; url: string | null }): string {
	const id = sc.id || newId();
	getDb()
		.prepare('INSERT INTO schools (id, name, url) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, url = excluded.url')
		.run(id, sc.name, sc.url);
	return id;
}

export function deleteSchool(id: string): void {
	getDb().prepare('DELETE FROM schools WHERE id = ?').run(id);
}

export function saveClosure(schoolId: string, c: Closure): void {
	getDb()
		.prepare(
			`INSERT INTO closures (id, school_id, start_date, end_date, kind, title, part) VALUES (?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT(id) DO UPDATE SET start_date = excluded.start_date, end_date = excluded.end_date, kind = excluded.kind, title = excluded.title, part = excluded.part`
		)
		.run(c.id || newId(), schoolId, c.start, c.end, c.kind, c.title, c.part ?? 'full');
}

export function saveTerm(schoolId: string, t: Term): void {
	getDb()
		.prepare(
			`INSERT INTO terms (id, school_id, title, start_date, end_date, half_start, half_end, break_after) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT(id) DO UPDATE SET title = excluded.title, start_date = excluded.start_date, end_date = excluded.end_date, half_start = excluded.half_start, half_end = excluded.half_end, break_after = excluded.break_after`
		)
		.run(t.id || newId(), schoolId, t.title, t.start, t.end, t.halfTermStart ?? null, t.halfTermEnd ?? null, t.breakAfter ?? null);
}

export function renameBreak(termId: string, title: string | null): void {
	getDb().prepare('UPDATE terms SET break_after = ? WHERE id = ?').run(title, termId);
}

export function deleteTerm(id: string): void {
	getDb().prepare('DELETE FROM terms WHERE id = ?').run(id);
}

export function deleteClosure(id: string): void {
	getDb().prepare('DELETE FROM closures WHERE id = ?').run(id);
}

export function saveEnrolment(e: Omit<Enrolment, 'id'> & { id?: string }): void {
	getDb()
		.prepare(
			`INSERT INTO enrolments (id, child_id, school_id, from_date, to_date, attendance) VALUES (?, ?, ?, ?, ?, ?)
			 ON CONFLICT(id) DO UPDATE SET school_id = excluded.school_id, from_date = excluded.from_date, to_date = excluded.to_date, attendance = excluded.attendance`
		)
		.run(e.id || newId(), e.childId, e.schoolId, e.from, e.to ?? null, JSON.stringify(e.attendance));
}

export function deleteEnrolment(id: string): void {
	getDb().prepare('DELETE FROM enrolments WHERE id = ?').run(id);
}

/* Events and cover */

export function saveEvent(e: Omit<FamilyEvent, 'id'> & { id?: string }): void {
	getDb()
		.prepare(
			`INSERT INTO events (id, title, kind, start_date, end_date, person_ids, blocks_cover, child_away) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
			 ON CONFLICT(id) DO UPDATE SET title = excluded.title, kind = excluded.kind, start_date = excluded.start_date, end_date = excluded.end_date,
			 person_ids = excluded.person_ids, blocks_cover = excluded.blocks_cover, child_away = excluded.child_away`
		)
		.run(e.id || newId(), e.title, e.kind, e.start, e.end, JSON.stringify(e.personIds), e.blocksCover ? 1 : 0, e.childAway ? 1 : 0);
}

export function deleteEvent(id: string): void {
	getDb().prepare('DELETE FROM events WHERE id = ?').run(id);
}

export function saveCoverPerson(name: string, notes: string | null = null): void {
	getDb().prepare('INSERT INTO cover_people (id, name, notes) VALUES (?, ?, ?) ON CONFLICT(name) DO NOTHING').run(newId(), name, notes);
}

export function deleteCoverPerson(id: string): void {
	getDb().prepare('DELETE FROM cover_people WHERE id = ?').run(id);
}

export function saveCover(c: Omit<CoverAssignment, 'id'> & { id?: string }): void {
	getDb()
		.prepare('INSERT INTO cover (id, name, start_date, end_date, part, child_ids) VALUES (?, ?, ?, ?, ?, ?)')
		.run(c.id || newId(), c.name, c.start, c.end, c.part, JSON.stringify(c.childIds));
}

export function deleteCover(id: string): void {
	getDb().prepare('DELETE FROM cover WHERE id = ?').run(id);
}

/* Bank holidays */

export function replaceBankHolidays(division: Division, events: BankHoliday[]): void {
	const db = getDb();
	db.transaction(() => {
		db.prepare('DELETE FROM bank_holidays WHERE division = ?').run(division);
		const ins = db.prepare('INSERT INTO bank_holidays (division, date, title) VALUES (?, ?, ?)');
		for (const e of events) ins.run(division, e.date, e.title);
	})();
}

export function bankHolidayCount(): number {
	return (getDb().prepare('SELECT COUNT(*) AS n FROM bank_holidays').get() as { n: number }).n;
}
