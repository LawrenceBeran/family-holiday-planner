import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { getSetting, setSetting } from './repo.ts';

export const COOKIE = 'fhp_session';
export const SESSION_DAYS = 30;

export function passwordRequired(): boolean {
	return !!process.env.APP_PASSWORD;
}

function secret(): string {
	if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
	let s = getSetting('session_secret');
	if (!s) {
		s = randomBytes(32).toString('hex');
		setSetting('session_secret', s);
	}
	return s;
}

function sign(payload: string): string {
	return createHmac('sha256', secret()).update(payload).digest('hex');
}

function safeEqual(a: string, b: string): boolean {
	const x = Buffer.from(a);
	const y = Buffer.from(b);
	return x.length === y.length && timingSafeEqual(x, y);
}

export function checkPassword(given: string): boolean {
	const expected = process.env.APP_PASSWORD ?? '';
	// Compare HMACs so length differences do not leak timing.
	return !!expected && safeEqual(sign('pw:' + given), sign('pw:' + expected));
}

export function createSession(now = Date.now()): string {
	const issued = String(now);
	return `${issued}.${sign('session:' + issued)}`;
}

export function validSession(token: string | undefined, now = Date.now()): boolean {
	if (!token) return false;
	const [issued, mac] = token.split('.');
	if (!issued || !mac || !/^\d+$/.test(issued)) return false;
	if (now - Number(issued) > SESSION_DAYS * 86_400_000) return false;
	return safeEqual(mac, sign('session:' + issued));
}
