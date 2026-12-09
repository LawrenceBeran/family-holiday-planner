import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { COOKIE, passwordRequired, validSession } from '#lib/server/auth.ts';
import { ensureBankHolidays, maybeRefreshBankHolidays } from '#lib/server/bankHolidays.ts';

let initialised = false;

export const handle: Handle = async ({ event, resolve }) => {
	if (!initialised) {
		ensureBankHolidays();
		initialised = true;
	}
	maybeRefreshBankHolidays();

	const path = event.url.pathname;
	event.locals.authenticated = !passwordRequired() || validSession(event.cookies.get(COOKIE));
	if (!event.locals.authenticated && path !== '/login' && path !== '/healthz') {
		redirect(303, `/login?next=${encodeURIComponent(path + event.url.search)}`);
	}
	const response = await resolve(event);
	response.headers.set('X-Frame-Options', 'SAMEORIGIN');
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'same-origin');
	return response;
};
