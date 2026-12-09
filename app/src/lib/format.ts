const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const monthName = (m: number) => MONTHS[m - 1] ?? '';
export const dayName = (dow: number) => DAYS[dow] ?? '';

/** 2027-08-02 -> "Mon 2 Aug 2027" */
export function fmtDate(iso: string | null | undefined, withDay = true): string {
	if (!iso) return '';
	const d = new Date(iso + 'T00:00:00Z');
	const dow = (d.getUTCDay() + 6) % 7;
	const s = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]!.slice(0, 3)} ${d.getUTCFullYear()}`;
	return withDay ? `${DAYS[dow]} ${s}` : s;
}

export function fmtRange(a: string, b: string): string {
	return a === b ? fmtDate(a) : `${fmtDate(a)} to ${fmtDate(b)}`;
}

/** Up to two decimal places, no trailing zeros, and never "-0". */
export function fmtNum(n: number): string {
	const r = Math.round(n * 100) / 100;
	return String(Object.is(r, -0) ? 0 : r);
}

/** "-3" for a deduction, "0" when there is none. */
export function fmtMinus(n: number): string {
	return Math.abs(n) < 1e-9 ? '0' : `-${fmtNum(n)}`;
}

/** Replaces ISO dates inside rule messages with readable ones. */
export function prettyDates(text: string): string {
	return text.replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (m) => fmtDate(m));
}

export const STATUS_LABEL: Record<string, string> = {
	planned: 'Planned',
	requested: 'Requested',
	approved: 'Approved',
	postponed: 'Postponed',
	taken: 'Taken',
	cancelled: 'Cancelled'
};

export const TYPE_LABEL: Record<string, string> = {
	annual: 'Annual leave',
	parental: 'Parental leave',
	unpaid: 'Other unpaid leave',
	other: 'Other time off'
};

export const PART_LABEL: Record<string, string> = { full: 'Full day', am: 'Morning', pm: 'Afternoon', off: 'Off' };

export const EVENT_KIND_LABEL: Record<string, string> = {
	'school-trip': 'School trip',
	'club-trip': 'Club trip',
	club: 'Club',
	'school-event': 'School event',
	'family-trip': 'Family trip',
	exam: 'Exam',
	other: 'Other'
};

export const CLOSURE_KIND_LABEL: Record<string, string> = {
	holiday: 'Holiday',
	'half-term': 'Half term',
	inset: 'INSET day',
	exam: 'Exam leave',
	other: 'Other closure'
};

export const DIVISION_LABEL: Record<string, string> = {
	'england-and-wales': 'England and Wales',
	scotland: 'Scotland',
	'northern-ireland': 'Northern Ireland'
};

/** A form action URL that keeps the page's own query (filters, year) so the page reloads the same view. */
export function actionUrl(url: { searchParams: Iterable<[string, string]> }, name: string): string {
	const q = new URLSearchParams();
	for (const [k, v] of url.searchParams) if (!k.startsWith('/') && k !== 'edit') q.append(k, v);
	const rest = q.toString();
	return `?/${name}${rest ? `&${rest}` : ''}`;
}
