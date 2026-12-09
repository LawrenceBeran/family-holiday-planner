import { error, redirect } from '@sveltejs/kit';
import { addDays } from '@fhp/rules';
import type { Actions, PageServerLoad } from './$types';
import { copyClosures, deleteClosure, deleteSchool, loadHousehold, saveClosure, saveSchool } from '#lib/server/repo.ts';
import { FormError, date, handle, oneOf, text } from '#lib/server/forms.ts';
import { todayUK } from '#lib/server/calc.ts';

const KINDS = ['holiday', 'half-term', 'inset', 'exam', 'other'] as const;

/** Academic years run 1 September to 31 August. */
function academicYearStart(d: string): number {
	const y = Number(d.slice(0, 4));
	return d.slice(5) >= '09-01' ? y : y - 1;
}

export const load: PageServerLoad = ({ params }) => {
	const h = loadHousehold();
	const school = h.schools.find((s) => s.id === params.id);
	if (!school) error(404, 'Not found');
	const years = [...new Set(school.closures.map((c) => academicYearStart(c.start)))].sort();
	return { school, years, today: todayUK() };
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
	addClosure: ({ request, params }) =>
		handle('closure', async () => {
			const fd = await request.formData();
			const start = date(fd, 'start');
			const end = text(fd, 'end') ? date(fd, 'end') : start;
			if (end < start) throw new FormError('The end date is before the start date.');
			const part = oneOf(fd, 'part', ['full', 'am', 'pm'] as const);
			if (part !== 'full' && start !== end) throw new FormError('Half-day closures must be a single day.');
			const kind = oneOf(fd, 'kind', KINDS);
			const defaults = { holiday: 'Holiday', 'half-term': 'Half term', inset: 'INSET day', exam: 'Exam leave', other: 'Closed' };
			saveClosure(params.id, { start, end, kind, part, title: text(fd, 'title', { max: 80 }) || defaults[kind] });
			return { form: 'closure', message: 'Added.' };
		}),
	deleteClosure: ({ request }) =>
		handle('closure', async () => {
			const fd = await request.formData();
			deleteClosure(text(fd, 'id', { required: true }));
			return { form: 'closure', message: 'Removed.' };
		}),
	copyYear: ({ request, params }) =>
		handle('copy', async () => {
			const fd = await request.formData();
			const from = Number(text(fd, 'year', { required: true }));
			if (!Number.isInteger(from)) throw new FormError('Pick a year to copy.');
			const start = `${from}-09-01`;
			const end = `${from + 1}-08-31`;
			// 52 weeks keeps each date on the same weekday.
			const shift = 364;
			const n = copyClosures(params.id, start, end, shift, addDays);
			if (!n) throw new FormError('That year has no closures to copy.');
			const target = academicYearStart(addDays(start, shift + 7));
			return { form: 'copy', message: `Copied ${n} closures into ${target}/${String(target + 1).slice(2)}, moved 52 weeks on so they keep their weekdays. Check them against the school's published dates.` };
		})
};
