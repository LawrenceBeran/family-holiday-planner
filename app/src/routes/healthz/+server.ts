import { json } from '@sveltejs/kit';
import { getDb } from '#lib/server/db.ts';

export function GET() {
	getDb().prepare('SELECT 1').get();
	return json({ ok: true, version: __APP_VERSION__, commit: __APP_COMMIT__, built: __APP_BUILT__ });
}
