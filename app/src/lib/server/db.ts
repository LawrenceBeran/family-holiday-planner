import Database from 'better-sqlite3';
import { copyFileSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

type DB = Database.Database;

/**
 * Schema migrations, applied in order and tracked with PRAGMA user_version.
 * Never edit a released migration: add a new one.
 */
const MIGRATIONS: string[] = [
	`
	CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
	CREATE TABLE people (
		id TEXT PRIMARY KEY,
		name TEXT NOT NULL,
		role TEXT NOT NULL CHECK (role IN ('adult', 'child')),
		date_of_birth TEXT,
		disability_award INTEGER NOT NULL DEFAULT 0,
		colour TEXT NOT NULL,
		sort INTEGER NOT NULL DEFAULT 0
	);
	CREATE TABLE employments (
		id TEXT PRIMARY KEY,
		person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
		data TEXT NOT NULL
	);
	CREATE TABLE adjustments (
		id TEXT PRIMARY KEY,
		person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
		leave_year_start TEXT NOT NULL,
		kind TEXT NOT NULL CHECK (kind IN ('carried', 'bought', 'manual')),
		days REAL NOT NULL,
		expiry TEXT,
		note TEXT
	);
	CREATE TABLE bookings (
		id TEXT PRIMARY KEY,
		person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
		type TEXT NOT NULL,
		start_date TEXT NOT NULL,
		end_date TEXT NOT NULL,
		start_half TEXT NOT NULL DEFAULT 'am',
		end_half TEXT NOT NULL DEFAULT 'pm',
		status TEXT NOT NULL,
		child_id TEXT REFERENCES people(id) ON DELETE SET NULL,
		notes TEXT
	);
	CREATE INDEX bookings_dates ON bookings(start_date, end_date);
	CREATE TABLE parental_prior (
		person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
		child_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
		weeks REAL NOT NULL,
		PRIMARY KEY (person_id, child_id)
	);
	CREATE TABLE schools (id TEXT PRIMARY KEY, name TEXT NOT NULL, url TEXT);
	CREATE TABLE closures (
		id TEXT PRIMARY KEY,
		school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
		start_date TEXT NOT NULL,
		end_date TEXT NOT NULL,
		kind TEXT NOT NULL,
		title TEXT NOT NULL,
		part TEXT NOT NULL DEFAULT 'full'
	);
	CREATE TABLE enrolments (
		id TEXT PRIMARY KEY,
		child_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
		school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
		from_date TEXT NOT NULL,
		to_date TEXT,
		attendance TEXT NOT NULL
	);
	CREATE TABLE events (
		id TEXT PRIMARY KEY,
		title TEXT NOT NULL,
		kind TEXT NOT NULL,
		start_date TEXT NOT NULL,
		end_date TEXT NOT NULL,
		person_ids TEXT NOT NULL DEFAULT '[]',
		blocks_cover INTEGER NOT NULL DEFAULT 0,
		child_away INTEGER NOT NULL DEFAULT 0
	);
	CREATE TABLE cover_people (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, notes TEXT);
	CREATE TABLE cover (
		id TEXT PRIMARY KEY,
		name TEXT NOT NULL,
		start_date TEXT NOT NULL,
		end_date TEXT NOT NULL,
		part TEXT NOT NULL DEFAULT 'full',
		child_ids TEXT NOT NULL DEFAULT '[]'
	);
	CREATE TABLE bank_holidays (
		division TEXT NOT NULL,
		date TEXT NOT NULL,
		title TEXT NOT NULL,
		PRIMARY KEY (division, date)
	);
	`,
	// v2: "Holiday" and "Half term" were labels only; merge them into one type.
	`UPDATE closures SET kind = 'holiday' WHERE kind = 'half-term';`,
	// v3: term dates, from which half terms and holidays are worked out.
	`
	CREATE TABLE terms (
		id TEXT PRIMARY KEY,
		school_id TEXT NOT NULL REFERENCES schools(id) ON DELETE CASCADE,
		title TEXT NOT NULL,
		start_date TEXT NOT NULL,
		end_date TEXT NOT NULL,
		half_start TEXT,
		half_end TEXT,
		break_after TEXT
	);
	CREATE INDEX terms_school ON terms(school_id, start_date);
	`,
	// v4: per-child cover settings, each from a date.
	`
	ALTER TABLE people ADD COLUMN no_cover_from TEXT;
	ALTER TABLE people ADD COLUMN can_cover_from TEXT;
	`,
	// v5: one-off changes to working days (home, office, working a day off or bank holiday).
	`
	CREATE TABLE day_changes (
		id TEXT PRIMARY KEY,
		person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
		start_date TEXT NOT NULL,
		end_date TEXT NOT NULL,
		part TEXT NOT NULL DEFAULT 'full',
		place TEXT NOT NULL,
		lieu INTEGER NOT NULL DEFAULT 0,
		note TEXT
	);
	CREATE INDEX day_changes_person ON day_changes(person_id, start_date);
	`
];

export function migrate(db: DB): void {
	const current = db.pragma('user_version', { simple: true }) as number;
	for (let v = current; v < MIGRATIONS.length; v++) {
		db.transaction(() => {
			db.exec(MIGRATIONS[v]!);
			db.pragma(`user_version = ${v + 1}`);
		})();
	}
}

export function openDb(file: string): DB {
	if (file !== ':memory:') mkdirSync(dirname(resolve(file)), { recursive: true });
	const db = new Database(file);
	db.pragma('journal_mode = WAL');
	db.pragma('foreign_keys = ON');
	migrate(db);
	return db;
}

let instance: DB | null = null;

export function databasePath(): string {
	return resolve(process.env.DATABASE_PATH ?? 'data/planner.db');
}

/** The app database, opened lazily so builds never touch it. */
export function getDb(): DB {
	if (!instance) instance = openDb(databasePath());
	return instance;
}

/** A consistent copy of the live database, safe while the app is in use. */
export async function backupDb(dest: string): Promise<void> {
	await getDb().backup(dest);
}

const REQUIRED_TABLES = ['settings', 'people', 'bookings', 'schools'];

/**
 * Checks that a file is a planner database this version can open.
 * Returns an error message, or null when it is fine.
 */
export function checkBackup(file: string): string | null {
	let db: DB | null = null;
	try {
		db = new Database(file, { readonly: true, fileMustExist: true });
		const version = db.pragma('user_version', { simple: true }) as number;
		if (version > MIGRATIONS.length) return 'That backup comes from a newer version of the planner. Update this install first.';
		const tables = new Set((db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((t) => t.name));
		if (version < 1 || !REQUIRED_TABLES.every((t) => tables.has(t))) return 'That file is not a holiday planner backup.';
		const ok = db.pragma('integrity_check', { simple: true });
		if (ok !== 'ok') return 'That backup is damaged (SQLite integrity check failed).';
		return null;
	} catch {
		return 'That file is not a holiday planner backup.';
	} finally {
		db?.close();
	}
}

/**
 * Replaces the live database with a checked backup file. The current data is
 * saved next to it first; returns that file's path.
 */
export async function restoreDb(file: string, now = new Date()): Promise<string> {
	const live = databasePath();
	const stamp = now.toISOString().replace(/[:T]/g, '-').slice(0, 16);
	const saved = live.replace(/\.db$/, '') + `-before-restore-${stamp}.db`;
	await backupDb(saved);
	// Keep this install's login key so people already logged in here stay logged in.
	const key = getDb().prepare("SELECT value FROM settings WHERE key = 'session_secret'").get() as { value: string } | undefined;
	instance?.close();
	instance = null;
	for (const f of [live, live + '-wal', live + '-shm']) rmSync(f, { force: true });
	copyFileSync(file, live);
	const db = getDb();
	if (key) db.prepare("INSERT INTO settings (key, value) VALUES ('session_secret', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key.value);
	else db.prepare("DELETE FROM settings WHERE key = 'session_secret'").run();
	return saved;
}

/** For tests. */
export function setDb(db: DB): void {
	instance = db;
}
