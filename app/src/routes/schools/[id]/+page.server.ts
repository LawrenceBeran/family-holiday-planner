import { error, redirect } from '@sveltejs/kit';
import { academicYearOf, closureClash, draftNextYear, type Closure } from '@fhp/rules';
import type { Actions, PageServerLoad } from './$types';
import { deleteClosure, deleteSchool, loadHousehold, saveClosure, saveSchool } from '#lib/server/repo.ts';
import { getDb } from '#lib/server/db.ts';
import { FormError, date, handle, num, oneOf, text } from '#lib/server/forms.ts';
import { todayUK } from '#lib/server/calc.ts';
import { fmtDate } from '#lib/format.ts';

const KINDS = ['holiday', 'inset', 'exam', 'other'] as const;
const DEFAULT_TITLE = { holiday: 'School holiday', inset: 'INSET day', exam: 'Exam leave', other: 'Closed' };

function schoolOr404(id: string) {
	const school = loadHousehold().schools.find((s) => s.id === id);
	if (!school) error(404, 'Not found');
	return school;
}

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

function clashMessage(c: Closure, other: Closure): string {
	return `${c.title} (${fmtDate(c.start)} to ${fmtDate(c.end)}) overlaps ${other.title} (${fmtDate(other.start)} to ${fmtDate(other.end)}).`;
}

export const load: PageServerLoad = ({ params, url }) => {
	const school = schoolOr404(params.id);
	const byYear = new Map<number, Closure[]>();
	for (const c of school.closures) {
		const y = academicYearOf(c.start);
		byYear.set(y, [...(byYear.get(y) ?? []), c]);
	}
	const years = [...byYear.entries()]
		.sort(([a], [b]) => a - b)
		.map(([year, list]) => ({ year, count: list.length, first: list[0]!.title, last: list[list.length - 1]!.title }));
	const others = loadHousehold().schools.filter((s) => s.id !== school.id).map((s) => ({ id: s.id, name: s.name }));
	return { school, years, others, editing: school.closures.find((c) => c.id === url.searchParams.get('edit')) ?? null, today: todayUK() };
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
	/** Step 1: show the drafted closures for checking. Nothing is saved. */
	previewCopy: ({ request, params }) =>
		handle('copy', async () => {
			const fd = await request.formData();
			const from = num(fd, 'year', { min: 2000, max: 2100, step: 1 });
			const sourceId = text(fd, 'source') || params.id;
			const source = loadHousehold().schools.find((s) => s.id === sourceId);
			if (!source) throw new FormError('Pick a school to copy from.');
			// Copying from another school keeps the same year; copying this school's year moves it on a year.
			const sameSchool = source.id === params.id;
			const rows = sameSchool
				? draftNextYear(source.closures, from)
				: source.closures.filter((c) => academicYearOf(c.start) === from).map((c) => ({ start: c.start, end: c.end, kind: c.kind, title: c.title, part: c.part ?? 'full' }));
			if (!rows.length) throw new FormError('That year has no closures to copy.');
			const target = sameSchool ? from + 1 : from;
			return { form: 'copy', preview: rows, target, sourceName: sameSchool ? null : source.name };
		}),
	/** Step 2: save the checked and edited rows. */
	confirmCopy: ({ request, params }) =>
		handle('copy', async () => {
			const fd = await request.formData();
			const n = num(fd, 'rows', { min: 1, max: 200, step: 1 });
			const existing = [...schoolOr404(params.id).closures];
			const toSave: Closure[] = [];
			for (let i = 0; i < n; i++) {
				if (!fd.get(`include_${i}`)) continue;
				const c = closureFromForm(fd, `_${i}`);
				const clash = closureClash([...existing, ...toSave], c);
				if (clash) throw new FormError(`Nothing was saved. ${clashMessage(c, clash)}`);
				toSave.push(c);
			}
			if (!toSave.length) throw new FormError('No rows were ticked, so nothing was saved.');
			getDb().transaction(() => toSave.forEach((c) => saveClosure(params.id, c)))();
			return { form: 'copy', message: `Saved ${toSave.length} closures.` };
		})
};
