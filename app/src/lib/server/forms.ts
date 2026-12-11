import { fail } from '@sveltejs/kit';
import { isValidDate, validatePattern, type DayPart, type Pattern } from '@fhp/rules';

export class FormError extends Error {}

export function text(fd: FormData, key: string, opts: { required?: boolean; max?: number } = {}): string {
	const v = String(fd.get(key) ?? '').trim();
	if (opts.required && !v) throw new FormError(`${label(key)} is required.`);
	if (v.length > (opts.max ?? 500)) throw new FormError(`${label(key)} is too long.`);
	return v;
}

export function optText(fd: FormData, key: string): string | null {
	return text(fd, key) || null;
}

export function date(fd: FormData, key: string): string {
	const v = text(fd, key, { required: true });
	if (!isValidDate(v)) throw new FormError(`${label(key)} is not a valid date.`);
	return v;
}

export function optDate(fd: FormData, key: string): string | null {
	const v = text(fd, key);
	if (!v) return null;
	if (!isValidDate(v)) throw new FormError(`${label(key)} is not a valid date.`);
	return v;
}

export function num(fd: FormData, key: string, opts: { min?: number; max?: number; step?: number } = {}): number {
	const raw = text(fd, key, { required: true });
	const v = Number(raw);
	if (!Number.isFinite(v)) throw new FormError(`${label(key)} must be a number.`);
	if (opts.min !== undefined && v < opts.min) throw new FormError(`${label(key)} must be at least ${opts.min}.`);
	if (opts.max !== undefined && v > opts.max) throw new FormError(`${label(key)} must be at most ${opts.max}.`);
	if (opts.step && Math.abs(Math.round(v / opts.step) * opts.step - v) > 1e-9) throw new FormError(`${label(key)} must be in steps of ${opts.step}.`);
	return v;
}

export function bool(fd: FormData, key: string): boolean {
	const v = fd.get(key);
	return v === 'on' || v === 'true' || v === '1';
}

export function oneOf<T extends string>(fd: FormData, key: string, allowed: readonly T[]): T {
	const v = text(fd, key, { required: true }) as T;
	if (!allowed.includes(v)) throw new FormError(`${label(key)} has an unexpected value.`);
	return v;
}

export function monthDay(fd: FormData, key: string): string {
	const v = text(fd, key, { required: true });
	if (!/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v)) throw new FormError(`${label(key)} must look like MM-DD, e.g. 04-01.`);
	return v;
}

const PARTS: DayPart[] = ['full', 'am', 'pm', 'off'];

/** A pattern posted as JSON from the pattern editor. */
export function pattern(fd: FormData, key: string): Pattern {
	let p: Pattern;
	try {
		p = JSON.parse(text(fd, key, { required: true, max: 20_000 }));
	} catch {
		throw new FormError('The working pattern could not be read.');
	}
	if (!p || !isValidDate(p.anchor) || !Array.isArray(p.weeks) || p.weeks.some((w) => !Array.isArray(w) || w.some((d) => !PARTS.includes(d)))) {
		throw new FormError('The working pattern is not valid.');
	}
	const errs = validatePattern(p);
	if (errs.length) throw new FormError(errs.join(' '));
	const home =
		Array.isArray(p.home) && p.home.length === p.weeks.length && p.home.every((w, i) => Array.isArray(w) && w.length === p.weeks[i]!.length)
			? p.home.map((w) => w.map(Boolean))
			: undefined;
	return home && home.some((w) => w.some(Boolean)) ? { anchor: p.anchor, weeks: p.weeks, home } : { anchor: p.anchor, weeks: p.weeks };
}

export function ids(fd: FormData, key: string): string[] {
	return fd.getAll(key).map(String).filter(Boolean);
}

function label(key: string): string {
	const s = key.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ');
	return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

/** Runs an action body, turning FormError into a 400 with a message for the form. */
export async function handle<T>(form: string, fn: () => T | Promise<T>) {
	try {
		const r = await fn();
		return r ?? { ok: true, form };
	} catch (e) {
		if (e instanceof FormError) return fail(400, { form, error: e.message });
		throw e;
	}
}

/** Parses the employment form shared by the adult setup page. */
export function employmentFromForm(fd: FormData, personId: string): import('@fhp/rules').Employment {
	const count = num(fd, 'termCount', { min: 1, max: 50 });
	const terms = Array.from({ length: count }, (_, i) => ({
		from: date(fd, `term_from_${i}`),
		allowanceDays: num(fd, `term_allowance_${i}`, { min: 0, max: 366 }),
		pattern: pattern(fd, `term_pattern_${i}`)
	})).sort((a, b) => (a.from < b.from ? -1 : 1));
	const startDate = date(fd, 'startDate');
	const endDate = optDate(fd, 'endDate');
	if (endDate && endDate < startDate) throw new FormError('The leaving date is before the start date.');
	if (terms[0]!.from > startDate) terms[0]!.from = startDate;

	const companyDays = text(fd, 'companyDays', { max: 5000 })
		.split('\n')
		.map((l) => l.trim())
		.filter(Boolean)
		.map((line) => {
			const [when = '', part = 'full', ded = 'free', ...rest] = line.split('|').map((x) => x.trim());
			const title = rest.join(' | ') || 'Company day';
			if (!['full', 'am', 'pm'].includes(part)) throw new FormError(`Company day "${line}": part must be full, am or pm.`);
			if (!['free', 'deducted'].includes(ded)) throw new FormError(`Company day "${line}": say free or deducted.`);
			const base = { title, part: part as 'full' | 'am' | 'pm', deducted: ded === 'deducted' };
			if (/^\d{4}-\d{2}-\d{2}$/.test(when) && isValidDate(when)) return { ...base, date: when };
			if (/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(when)) return { ...base, monthDay: when };
			throw new FormError(`Company day "${line}": the date must be YYYY-MM-DD or MM-DD.`);
		});

	const serviceAwards = text(fd, 'serviceAwards', { max: 2000 })
		.split('\n')
		.map((l) => l.trim())
		.filter(Boolean)
		.map((line) => {
			const m = /^(\d+(?:\.\d+)?)\s*=\s*(\d+(?:\.\d+)?)$/.exec(line);
			if (!m) throw new FormError(`Service award "${line}" should look like "5 = 1".`);
			return { afterYears: Number(m[1]), extraDays: Number(m[2]) };
		});

	const kind = oneOf(fd, 'carryOverExpiryKind', ['fixed', 'months', 'none'] as const);
	const carryOverExpiry =
		kind === 'fixed'
			? { kind, monthDay: monthDay(fd, 'carryOverMonthDay') }
			: kind === 'months'
				? { kind, months: num(fd, 'carryOverMonths', { min: 1, max: 24, step: 1 }) }
				: { kind };

	return {
		id: text(fd, 'id'),
		personId,
		employer: text(fd, 'employer', { required: true, max: 80 }),
		startDate,
		endDate,
		serviceStart: optDate(fd, 'serviceStart'),
		leaveYearStart: monthDay(fd, 'leaveYearStart'),
		terms,
		bankHolidayDivision: oneOf(fd, 'bankHolidayDivision', ['england-and-wales', 'scotland', 'northern-ireland'] as const),
		bankHolidaysIncluded: bool(fd, 'bankHolidaysIncluded'),
		companyDays,
		serviceAwards,
		carryOverCap: num(fd, 'carryOverCap', { min: 0, max: 366, step: 0.5 }),
		carryOverExpiry,
		parentalWholeWeeks: bool(fd, 'parentalWholeWeeks'),
		parentalWeeksPerYearCap: num(fd, 'parentalWeeksPerYearCap', { min: 1, max: 18, step: 1 })
	};
}
