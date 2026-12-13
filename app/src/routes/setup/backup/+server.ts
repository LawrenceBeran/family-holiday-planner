import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backupDb } from '#lib/server/db.ts';
import { todayUK } from '#lib/server/calc.ts';

/** Downloads a consistent copy of the whole database: every setting, person, booking and school. */
export async function GET() {
	const dir = mkdtempSync(join(tmpdir(), 'planner-backup-'));
	try {
		const file = join(dir, 'planner.db');
		await backupDb(file);
		const body = readFileSync(file);
		return new Response(body, {
			headers: {
				'Content-Type': 'application/vnd.sqlite3',
				'Content-Disposition': `attachment; filename="holiday-planner-${todayUK()}.db"`,
				'Cache-Control': 'no-store'
			}
		});
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}
