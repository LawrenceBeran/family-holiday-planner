import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db.ts';

export function GET() {
	getDb().prepare('SELECT 1').get();
	return json({ ok: true });
}
