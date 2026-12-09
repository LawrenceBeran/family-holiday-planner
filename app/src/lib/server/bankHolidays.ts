import type { BankHoliday, Division } from '@fhp/rules';
import snapshot from './bank-holidays-snapshot.json' with { type: 'json' };
import { DIVISIONS, bankHolidayCount, getSetting, replaceBankHolidays, setSetting } from './repo.ts';

export const FEED_URL = 'https://www.gov.uk/bank-holidays.json';
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000;

type Feed = Record<string, { division: string; events: { title: string; date: string }[] }>;

/** GOV.UK titles use curly apostrophes; keep stored text plain ASCII. */
function clean(title: string): string {
	return title.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');
}

export function applyFeed(feed: Feed): number {
	let n = 0;
	for (const d of DIVISIONS) {
		const events = feed[d]?.events;
		if (!Array.isArray(events)) throw new Error(`Feed has no ${d} division`);
		const rows: BankHoliday[] = events
			.filter((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.date))
			.map((e) => ({ date: e.date, title: clean(String(e.title)) }));
		replaceBankHolidays(d as Division, rows);
		n += rows.length;
	}
	return n;
}

/** Loads the bundled snapshot the first time the app runs. */
export function ensureBankHolidays(): void {
	if (bankHolidayCount() === 0) {
		applyFeed(snapshot as Feed);
		setSetting('bank_holidays_source', 'Bundled snapshot of the GOV.UK feed (December 2026)');
	}
}

export async function refreshBankHolidays(fetchImpl: typeof fetch = fetch): Promise<{ ok: boolean; message: string }> {
	try {
		const res = await fetchImpl(FEED_URL, { signal: AbortSignal.timeout(10_000), headers: { accept: 'application/json' } });
		if (!res.ok) throw new Error(`GOV.UK returned HTTP ${res.status}`);
		const n = applyFeed((await res.json()) as Feed);
		const now = new Date().toISOString();
		setSetting('bank_holidays_fetched', now);
		setSetting('bank_holidays_source', `GOV.UK feed, fetched ${now.slice(0, 16).replace('T', ' ')} UTC`);
		return { ok: true, message: `Loaded ${n} bank holidays from GOV.UK.` };
	} catch (e) {
		setSetting('bank_holidays_last_error', `${new Date().toISOString()} ${(e as Error).message}`);
		return { ok: false, message: `Could not fetch bank holidays: ${(e as Error).message}` };
	}
}

let inFlight = false;

/** Refreshes in the background when the last fetch is over a week old. */
export function maybeRefreshBankHolidays(): void {
	if (process.env.BANK_HOLIDAY_REFRESH === 'off' || inFlight) return;
	const last = getSetting('bank_holidays_fetched');
	const lastTry = getSetting('bank_holidays_last_try');
	const now = Date.now();
	if (last && now - Date.parse(last) < REFRESH_MS) return;
	if (lastTry && now - Date.parse(lastTry) < 6 * 60 * 60 * 1000) return;
	setSetting('bank_holidays_last_try', new Date(now).toISOString());
	inFlight = true;
	void refreshBankHolidays().finally(() => {
		inFlight = false;
	});
}
