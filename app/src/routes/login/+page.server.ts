import { fail, redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { COOKIE, SESSION_DAYS, checkPassword, createSession, passwordRequired } from '#lib/server/auth.ts';

export const load: PageServerLoad = ({ locals }) => {
	if (locals.authenticated && passwordRequired()) redirect(303, '/');
	return {};
};

// Simple brute-force brake: 5 failures per address per 15 minutes.
const failures = new Map<string, number[]>();
const WINDOW_MS = 15 * 60 * 1000;

function recentFailures(ip: string): number[] {
	const now = Date.now();
	const list = (failures.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
	failures.set(ip, list);
	return list;
}

function safeNext(next: string | null): string {
	return next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

export const actions: Actions = {
	login: async ({ request, cookies, url, getClientAddress }) => {
		const ip = getClientAddress();
		if (recentFailures(ip).length >= 5) return fail(429, { error: 'Too many attempts. Try again in 15 minutes.' });
		const fd = await request.formData();
		if (!checkPassword(String(fd.get('password') ?? ''))) {
			recentFailures(ip).push(Date.now());
			return fail(400, { error: 'That password is not right.' });
		}
		failures.delete(ip);
		cookies.set(COOKIE, createSession(), {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			secure: url.protocol === 'https:',
			maxAge: SESSION_DAYS * 86_400
		});
		redirect(303, safeNext(url.searchParams.get('next')));
	},
	logout: ({ cookies }) => {
		cookies.delete(COOKIE, { path: '/' });
		redirect(303, '/login');
	}
};
