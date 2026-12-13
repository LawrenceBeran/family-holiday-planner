import { beforeEach, describe, expect, it } from 'vitest';
import { weekdaysPattern } from '@fhp/rules';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { backupDb, checkBackup, getDb, openDb, restoreDb, setDb } from './db.ts';
import { applyFeed, ensureBankHolidays } from './bankHolidays.ts';
import { loadHousehold, saveBooking, saveClosure, saveEmployment, saveEnrolment, savePerson, saveSchool, saveTerm } from './repo.ts';
import { adultPositions, allWarnings, coverDays, plannerYear } from './calc.ts';
import { checkPassword, createSession, validSession } from './auth.ts';
import { employmentFromForm } from './forms.ts';

beforeEach(() => {
	setDb(openDb(':memory:'));
	ensureBankHolidays();
});

function household() {
	const adult = savePerson({ name: 'Pat', role: 'adult', dateOfBirth: null, disabilityAward: false });
	const child = savePerson({ name: 'Sam', role: 'child', dateOfBirth: '2015-05-15', disabilityAward: false });
	saveEmployment({
		id: '',
		personId: adult,
		employer: 'Acme',
		startDate: '2020-01-01',
		leaveYearStart: '01-01',
		terms: [{ from: '2020-01-01', pattern: weekdaysPattern(), allowanceDays: 25 }],
		bankHolidayDivision: 'england-and-wales',
		bankHolidaysIncluded: false,
		companyDays: [],
		serviceAwards: [],
		carryOverCap: 5,
		carryOverExpiry: { kind: 'fixed', monthDay: '03-31' },
		parentalWholeWeeks: true,
		parentalWeeksPerYearCap: 4
	});
	const school = saveSchool({ name: 'Hill', url: null });
	saveClosure(school, { start: '2027-05-31', end: '2027-06-04', kind: 'holiday', title: 'May half term' });
	saveEnrolment({ childId: child, schoolId: school, from: '2020-09-01', to: null, attendance: weekdaysPattern() });
	return { adult, child };
}

describe('database round trip', () => {
	it('seeds bank holidays from the bundled GOV.UK snapshot', () => {
		const h = loadHousehold();
		expect(h.bankHolidays['england-and-wales'].find((b) => b.date === '2027-05-31')?.title).toBe('Spring bank holiday');
		expect(h.bankHolidays.scotland.find((b) => b.date === '2027-11-30')?.title).toBe("St Andrew's Day");
		expect(h.bankHolidays.scotland.some((b) => b.date === '2027-03-29')).toBe(false); // no Easter Monday in Scotland
	});

	it('replaces bank holidays from a feed and keeps text ASCII', () => {
		applyFeed({
			'england-and-wales': { division: 'england-and-wales', events: [{ title: 'New Year\u2019s Day', date: '2030-01-01' }] },
			scotland: { division: 'scotland', events: [] },
			'northern-ireland': { division: 'northern-ireland', events: [] }
		});
		expect(loadHousehold().bankHolidays['england-and-wales']).toEqual([{ date: '2030-01-01', title: "New Year's Day" }]);
	});

	it('computes positions, cover and warnings from stored data', () => {
		const { adult, child } = household();
		saveBooking({ personId: adult, type: 'annual', start: '2027-06-01', end: '2027-06-02', startHalf: 'am', endHalf: 'pm', status: 'approved' });
		saveBooking({ personId: adult, type: 'parental', childId: child, start: '2027-06-08', end: '2027-06-10', startHalf: 'am', endHalf: 'pm', status: 'planned' });
		const h = loadHousehold();
		const pos = adultPositions(h, '2027-06-01', '2027-05-01');
		expect(pos[0]!.summary!.booked).toBe(2);
		expect(pos[0]!.summary!.remaining).toBe(23);
		const days = coverDays(h, '2027-05-31', '2027-06-04');
		expect(days.map((d) => d.status)).toEqual(['covered', 'covered', 'covered', 'gap', 'gap']);
		const codes = allWarnings(h, pos, '2027-05-01').map((w) => w.code);
		expect(codes).toContain('parental-not-whole-weeks');
		const grid = plannerYear(h, 2027);
		const jun1 = grid.months[5]!.days[0]!;
		expect(jun1.adults).toHaveLength(1);
		expect(jun1.cover).toBe('covered');
		expect(grid.months[1]!.days).toHaveLength(28);
	});
});

describe('term dates', () => {
	it('turns terms into holidays that count for cover', () => {
		const { child } = household();
		const school = loadHousehold().schools[0]!.id;
		saveTerm(school, { title: 'Spring term', start: '2027-01-05', end: '2027-03-26', halfTermStart: '2027-02-15', halfTermEnd: '2027-02-19' });
		saveTerm(school, { title: 'Summer term', start: '2027-04-12', end: '2027-07-21', breakAfter: null });
		const h = loadHousehold();
		const titles = h.schools[0]!.closures.map((c) => `${c.title} ${c.start}`);
		expect(titles).toEqual(['Spring half term 2027-02-15', 'Easter holiday 2027-03-29', 'May half term 2027-05-31']);
		const days = coverDays(h, '2027-03-29', '2027-04-09').filter((d) => d.children.some((c) => c.childId === child));
		expect(days.length).toBe(10); // Mon 29 Mar to Fri 9 Apr
	});
});

describe('employment form', () => {
	it('parses company days, service awards and pattern periods', () => {
		const fd = new FormData();
		const set = (k: string, v: string) => fd.set(k, v);
		set('employer', 'Acme');
		set('startDate', '2020-01-06');
		set('leaveYearStart', '04-01');
		set('bankHolidayDivision', 'england-and-wales');
		set('bankHolidaysIncluded', 'on');
		set('termCount', '2');
		set('term_from_0', '2027-07-01');
		set('term_allowance_0', '15');
		set('term_pattern_0', JSON.stringify({ anchor: '2024-01-01', weeks: [['full', 'full', 'full', 'off', 'off', 'off', 'off']] }));
		set('term_from_1', '2020-01-06');
		set('term_allowance_1', '25');
		set('term_pattern_1', JSON.stringify(weekdaysPattern()));
		set('companyDays', '12-24 | pm | free | Christmas Eve\n2027-12-31 | full | deducted | Shutdown');
		set('serviceAwards', '5 = 1\n10 = 2');
		set('carryOverCap', '5');
		set('carryOverExpiryKind', 'months');
		set('carryOverMonths', '3');
		set('parentalWeeksPerYearCap', '4');
		const e = employmentFromForm(fd, 'p1');
		expect(e.terms.map((t) => t.from)).toEqual(['2020-01-06', '2027-07-01']);
		expect(e.companyDays).toEqual([
			{ title: 'Christmas Eve', part: 'pm', deducted: false, monthDay: '12-24' },
			{ title: 'Shutdown', part: 'full', deducted: true, date: '2027-12-31' }
		]);
		expect(e.serviceAwards).toEqual([{ afterYears: 5, extraDays: 1 }, { afterYears: 10, extraDays: 2 }]);
		expect(e.carryOverExpiry).toEqual({ kind: 'months', months: 3 });
		expect(e.bankHolidaysIncluded).toBe(true);
		expect(e.parentalWholeWeeks).toBe(false);
	});

	it('rejects a bad company day line', () => {
		const fd = new FormData();
		fd.set('termCount', '1');
		fd.set('term_from_0', '2020-01-01');
		fd.set('term_allowance_0', '25');
		fd.set('term_pattern_0', JSON.stringify(weekdaysPattern()));
		fd.set('startDate', '2020-01-01');
		fd.set('companyDays', 'Christmas | all day');
		expect(() => employmentFromForm(fd, 'p1')).toThrow(/Company day/);
	});
});

describe('auth', () => {
	it('signs and checks sessions', () => {
		const t = createSession(1_000_000);
		expect(validSession(t, 1_000_000 + 1000)).toBe(true);
		expect(validSession(t.replace(/.$/, (c) => (c === '0' ? '1' : '0')), 1_000_000)).toBe(false);
		expect(validSession(t, 1_000_000 + 31 * 86_400_000)).toBe(false);
		expect(validSession(undefined)).toBe(false);
	});

	it('checks the password from the environment', () => {
		process.env.APP_PASSWORD = 'correct horse';
		expect(checkPassword('correct horse')).toBe(true);
		expect(checkPassword('wrong')).toBe(false);
		delete process.env.APP_PASSWORD;
		expect(checkPassword('')).toBe(false);
	});
});

describe('backup and restore', () => {
	it('restores a backup over changed data and keeps the replaced data', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'fhp-test-'));
		const old = process.env.DATABASE_PATH;
		process.env.DATABASE_PATH = join(dir, 'planner.db');
		try {
			setDb(openDb(process.env.DATABASE_PATH));
			ensureBankHolidays();
			household();
			const backup = join(dir, 'copy.db');
			await backupDb(backup);
			expect(checkBackup(backup)).toBeNull();

			savePerson({ name: 'Extra', role: 'adult', dateOfBirth: null, disabilityAward: false });
			expect(loadHousehold().adults.map((a) => a.name)).toContain('Extra');

			const session = createSession();
			const copy = new Database(backup);
			copy.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('session_secret', 'from-elsewhere')").run();
			copy.close();

			await restoreDb(backup, new Date('2026-12-13T10:00:00Z'));
			expect(loadHousehold().adults.map((a) => a.name)).toEqual(['Pat']);
			expect(validSession(session)).toBe(true);
			expect(readdirSync(dir)).toContain('planner-before-restore-2026-12-13-10-00.db');
			getDb().close();
		} finally {
			if (old === undefined) delete process.env.DATABASE_PATH;
			else process.env.DATABASE_PATH = old;
			rmSync(dir, { recursive: true, force: true });
		}
	});

	it('rejects files that are not planner backups', () => {
		const dir = mkdtempSync(join(tmpdir(), 'fhp-test-'));
		try {
			const junk = join(dir, 'junk.db');
			writeFileSync(junk, 'not a database');
			expect(checkBackup(junk)).toMatch(/not a holiday planner backup/);

			const other = join(dir, 'other.db');
			const o = new Database(other);
			o.exec('CREATE TABLE x (y)');
			o.pragma('user_version = 1');
			o.close();
			expect(checkBackup(other)).toMatch(/not a holiday planner backup/);

			const newer = join(dir, 'newer.db');
			const n = openDb(newer);
			n.pragma('user_version = 999');
			n.close();
			expect(checkBackup(newer)).toMatch(/newer version/);
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});
});
