import { error, redirect } from '@sveltejs/kit';
import { academicYearOf, closureClash, defaultTermTitle, draftNextYear, shiftTerm, termClash, termProblem, type Closure, type Term } from '@fhp/rules';
import type { Actions, PageServerLoad } from './$types';
import { deleteClosure, deleteSchool, deleteTerm, loadHousehold, renameBreak, saveClosure, saveSchool, saveTerm } from '#lib/server/repo.ts';
import { getDb } from '#lib/server/db.ts';
import { FormError, date, handle, num, oneOf, optDate, text } from '#lib/server/forms.ts';
import { todayUK } from '#lib/server/calc.ts';
import { fmtDate } from '#lib/format.ts';

const KINDS = ['holiday', 'inset', 'exam', 'other'] as const;
const DEFAULT_TITLE = { holiday: 'School holiday', inset: 'INSET day', exam: 'Exam leave', other: 'Closed' };

/** One row of the copy preview: a term or an entered closure. */
export type CopyRow = { type: 'term'; term: Term } | { type: 'closure'; closure: Closure };

function schoolOr404(id: string) {
	const school = loadHousehold().schools.find((s) => s.id === id);
	if (!school) error(404, 'Not found');
	return school;
}

const entered = (closures: readonly Closure[]) => closures.filter((c) => !c.fromTerm);

/** Reads one closure from form fields with an optional suffix (for the copy preview rows). */
function closureFromForm(fd: FormData, suffix = ''): Closure {
	const start = date(fd, `start${suffix}`);
	const end = text(fd, `end${suffix}`) ? date(fd, `end${suffix}`) : start;
	if (end < start) throw new FormError(`The last day off (${fmtDate(end)}) is before the first (${fmtDate(start)}).`);
	const part = oneOf(fd, `part${suffix}`, ['full', 'am', 'pm'] as const);
	if (part !== 'full' && start !== end) throw new FormError('Half-day closures must be a single day.');
	const kind = oneOf(fd, `kind${suffix}`, KINDS);
	return { id: text(fd, `id${suffix}`) || undefined, start, end, kind, part, title: text(fd, `title${suffix}`, { max: 80 }) || DEFAULT_TITLE[kind] };
}

/** Reads one term from form fields, checks it on its own, and fills in a default name. */
function termFromForm(fd: FormData, suffix = ''): Term {
	const start = date(fd, `start${suffix}`);
	const t: Term = {
		id: text(fd, `id${suffix}`) || undefined,
		title: text(fd, `title${suffix}`, { max: 80 }) || defaultTermTitle(start),
		start,
		end: date(fd, `end${suffix}`),
		halfTermStart: optDate(fd, `halfStart${suffix}`),
		halfTermEnd: optDate(fd, `halfEnd${suffix}`),
		breakAfter: text(fd, `breakAfter${suffix}`, { max: 80 }) || null
	};
	const problem = termProblem(t);
	if (problem) throw new FormError(`${t.title}: ${problem}`);
	return t;
}

const span = (start: string, end: string) => (start === end ? fmtDate(start) : `${fmtDate(start)} to ${fmtDate(end)}`);
const clashMessage = (a: { title: string; start: string; end: string }, b: { title: string; start: string; end: string }) =>
	`${a.title} (${span(a.start, a.end)}) overlaps ${b.title} (${span(b.start, b.end)}).`;

/** Rows to copy from one school year: its terms and the closures entered by hand. */
function rowsForYear(terms: readonly Term[], closures: readonly Closure[], year: number): CopyRow[] {
	const rows: CopyRow[] = [
		...terms.filter((t) => academicYearOf(t.start) === year).map((t) => ({ type: 'term' as const, term: t })),
		...entered(closures).filter((c) => academicYearOf(c.start) === year).map((c) => ({ type: 'closure' as const, closure: c }))
	];
	const start = (r: CopyRow) => (r.type === 'term' ? r.term.start : r.closure.start);
	return rows.sort((a, b) => (start(a) < start(b) ? -1 : 1));
}

export const load: PageServerLoad = ({ params, url }) => {
	const school = schoolOr404(params.id);
	const byYear = new Map<number, { terms: number; closures: number }>();
	for (const t of school.terms) {
		const y = byYear.get(academicYearOf(t.start)) ?? { terms: 0, closures: 0 };
		y.terms++;
		byYear.set(academicYearOf(t.start), y);
	}
	for (const c of entered(school.closures)) {
		const y = byYear.get(academicYearOf(c.start)) ?? { terms: 0, closures: 0 };
		y.closures++;
		byYear.set(academicYearOf(c.start), y);
	}
	const years = [...byYear.entries()].sort(([a], [b]) => a - b).map(([year, n]) => ({ year, ...n }));
	const others = loadHousehold().schools.filter((s) => s.id !== school.id).map((s) => ({ id: s.id, name: s.name }));
	const q = url.searchParams;
	return {
		school,
		years,
		others,
		editing: entered(school.closures).find((c) => c.id === q.get('edit')) ?? null,
		editingTerm: school.terms.find((t) => t.id === q.get('term')) ?? null,
		renaming: school.terms.find((t) => t.id === q.get('rename')) ?? null,
		today: todayUK()
	};
};

export const actions: Actions = {
	rename: ({ request, params }) =>
		handle('school', async () => {
			const fd = await request.formData();
			saveSchool({ id: params.id, name: text(fd, 'name', { required: true, max: 100 }), url: text(fd, 'url') || null });
			return { form: 'school', message: 'Saved.' };
		}),
	remove: ({ params }) =>
		handle('school', async () => {
			deleteSchool(params.id);
			redirect(303, '/schools');
		}),
	saveTerm: ({ request, params }) =>
		handle('term', async () => {
			const fd = await request.formData();
			const school = schoolOr404(params.id);
			const t = termFromForm(fd);
			const old = school.terms.find((x) => x.id === t.id);
			if (old) t.breakAfter = old.breakAfter ?? null;
			const clash = termClash(school.terms, t);
			if (clash) throw new FormError(clashMessage(t, clash));
			saveTerm(params.id, t);
			if (t.id) redirect(303, `/schools/${params.id}`);
			return { form: 'term', message: `Added ${t.title}.` };
		}),
	deleteTerm: ({ request }) =>
		handle('term', async () => {
			const fd = await request.formData();
			deleteTerm(text(fd, 'id', { required: true }));
			return { form: 'term', message: 'Removed.' };
		}),
	renameBreak: ({ request, params }) =>
		handle('term', async () => {
			const fd = await request.formData();
			renameBreak(text(fd, 'termId', { required: true }), text(fd, 'title', { max: 80 }) || null);
			redirect(303, `/schools/${params.id}`);
		}),
	saveClosure: ({ request, params }) =>
		handle('closure', async () => {
			const fd = await request.formData();
			const c = closureFromForm(fd);
			const clash = closureClash(schoolOr404(params.id).closures, c);
			if (clash) throw new FormError(clashMessage(c, clash));
			saveClosure(params.id, c);
			if (c.id) redirect(303, `/schools/${params.id}`);
			return { form: 'closure', message: `Added ${c.title}.` };
		}),
	deleteClosure: ({ request }) =>
		handle('closure', async () => {
			const fd = await request.formData();
			deleteClosure(text(fd, 'id', { required: true }));
			return { form: 'closure', message: 'Removed.' };
		}),
	/** Step 1: show the drafted terms and closures for checking. Nothing is saved. */
	previewCopy: ({ request, params }) =>
		handle('copy', async () => {
			const fd = await request.formData();
			const from = num(fd, 'year', { min: 2000, max: 2100, step: 1 });
			const sourceId = text(fd, 'source') || params.id;
			const source = loadHousehold().schools.find((s) => s.id === sourceId);
			if (!source) throw new FormError('Pick a school to copy from.');
			// Copying from another school keeps the same year; copying this school's year moves it on 52 weeks.
			const sameSchool = source.id === params.id;
			let rows = rowsForYear(source.terms, source.closures, from);
			if (sameSchool) {
				const moved = draftNextYear(entered(source.closures), from);
				let i = 0;
				rows = rows.map((r) => (r.type === 'term' ? { type: 'term', term: shiftTerm(r.term) } : { type: 'closure', closure: moved[i++]! }));
			} else {
				rows = rows.map((r) => (r.type === 'term' ? { type: 'term', term: { ...r.term, id: undefined } } : { type: 'closure', closure: { ...r.closure, id: undefined } }));
			}
			if (!rows.length) throw new FormError('That year has no terms or closures to copy.');
			return { form: 'copy', preview: rows, target: sameSchool ? from + 1 : from, sourceName: sameSchool ? null : source.name };
		}),
	/** Step 2: save the checked and edited rows. */
	confirmCopy: ({ request, params }) =>
		handle('copy', async () => {
			const fd = await request.formData();
			const n = num(fd, 'rows', { min: 1, max: 200, step: 1 });
			const school = schoolOr404(params.id);
			const terms: Term[] = [];
			const closures: Closure[] = [];
			for (let i = 0; i < n; i++) {
				if (!fd.get(`include_${i}`)) continue;
				if (text(fd, `type_${i}`) === 'term') {
					const t = { ...termFromForm(fd, `_${i}`), id: undefined };
					const clash = termClash([...school.terms, ...terms], t);
					if (clash) throw new FormError(`Nothing was saved. ${clashMessage(t, clash)}`);
					terms.push(t);
				} else {
					const c = { ...closureFromForm(fd, `_${i}`), id: undefined };
					const clash = closureClash([...entered(school.closures), ...closures], c);
					if (clash) throw new FormError(`Nothing was saved. ${clashMessage(c, clash)}`);
					closures.push(c);
				}
			}
			if (!terms.length && !closures.length) throw new FormError('No rows were ticked, so nothing was saved.');
			getDb().transaction(() => {
				terms.forEach((t) => saveTerm(params.id, t));
				closures.forEach((c) => saveClosure(params.id, c));
			})();
			const parts = [terms.length ? `${terms.length} term${terms.length === 1 ? '' : 's'}` : '', closures.length ? `${closures.length} closure${closures.length === 1 ? '' : 's'}` : ''].filter(Boolean);
			return { form: 'copy', message: `Saved ${parts.join(' and ')}.` };
		})
};
