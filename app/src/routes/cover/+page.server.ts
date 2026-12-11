import { addMonths, isValidDate } from '@fhp/rules';
import type { Actions, PageServerLoad } from './$types';
import { deleteCover, loadHousehold, saveCover, saveCoverPerson } from '#lib/server/repo.ts';
import { coverDays, gapRanges, todayUK } from '#lib/server/calc.ts';
import { FormError, bool, date, handle, ids, oneOf, text } from '#lib/server/forms.ts';

export const load: PageServerLoad = ({ url }) => {
	const h = loadHousehold();
	const today = todayUK();
	const fromQ = url.searchParams.get('from') ?? '';
	const toQ = url.searchParams.get('to') ?? '';
	const from = isValidDate(fromQ) ? fromQ : today;
	let to = isValidDate(toQ) && toQ >= from ? toQ : addMonths(from, 3);
	if (to > addMonths(from, 24)) to = addMonths(from, 24);
	const onlyGaps = url.searchParams.has('gaps');
	const days = coverDays(h, from, to);
	return {
		from,
		to,
		onlyGaps,
		days: onlyGaps ? days.filter((d) => d.status !== 'covered') : days,
		ranges: gapRanges(days),
		totals: { all: days.length, gap: days.filter((d) => d.status === 'gap').length, partial: days.filter((d) => d.status === 'partial').length },
		children: h.children.map((c) => ({ id: c.id, name: c.name, colour: c.colour })),
		coverPeople: h.coverPeople,
		cover: h.cover.filter((c) => c.end >= from && c.start <= to),
		hasAdults: h.adults.length > 0,
		homeWorkingCovers: h.homeWorkingCovers
	};
};

export const actions: Actions = {
	add: ({ request }) =>
		handle('cover', async () => {
			const fd = await request.formData();
			const picked = text(fd, 'saved');
			const typed = text(fd, 'name', { max: 80 });
			const name = typed || picked;
			if (!name) throw new FormError('Pick someone from the saved list or type a name.');
			const start = date(fd, 'start');
			const end = text(fd, 'end') ? date(fd, 'end') : start;
			if (end < start) throw new FormError('The end date is before the start date.');
			if (typed && bool(fd, 'remember')) saveCoverPerson(typed);
			saveCover({ name, start, end, part: oneOf(fd, 'part', ['full', 'am', 'pm'] as const), childIds: ids(fd, 'childIds') });
			return { form: 'cover', message: `Added ${name}.` };
		}),
	delete: ({ request }) =>
		handle('cover', async () => {
			const fd = await request.formData();
			deleteCover(text(fd, 'id', { required: true }));
			return { form: 'cover', message: 'Removed.' };
		})
};
