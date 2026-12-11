import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { deleteEvent, loadHousehold, saveEvent } from '#lib/server/repo.ts';
import { todayUK } from '#lib/server/calc.ts';
import { FormError, bool, date, handle, ids, oneOf, text } from '#lib/server/forms.ts';
import { termTimeWarnings } from '@fhp/rules';
import { coverageInput } from '#lib/server/calc.ts';

const KINDS = ['school-trip', 'club-trip', 'club', 'school-event', 'family-trip', 'exam', 'other'] as const;

export const load: PageServerLoad = ({ url }) => {
	const h = loadHousehold();
	const today = todayUK();
	const showPast = url.searchParams.has('past');
	const events = h.events.filter((e) => showPast || e.end >= today);
	return {
		events,
		people: h.people.map((p) => ({ id: p.id, name: p.name, role: p.role, colour: p.colour })),
		editing: h.events.find((e) => e.id === url.searchParams.get('edit')) ?? null,
		showPast,
		warnings: termTimeWarnings(events, h.children, coverageInput(h, today, today))
	};
};

export const actions: Actions = {
	save: ({ request, url }) =>
		handle('event', async () => {
			const fd = await request.formData();
			const start = date(fd, 'start');
			const end = text(fd, 'end') ? date(fd, 'end') : start;
			if (end < start) throw new FormError('The end date is before the start date.');
			saveEvent({
				id: text(fd, 'id') || undefined,
				title: text(fd, 'title', { required: true, max: 100 }),
				kind: oneOf(fd, 'kind', KINDS),
				start,
				end,
				personIds: ids(fd, 'personIds'),
				blocksCover: bool(fd, 'blocksCover'),
				childAway: bool(fd, 'childAway')
			});
			redirect(303, url.searchParams.has('past') ? '/events?past' : '/events');
		}),
	delete: ({ request }) =>
		handle('event', async () => {
			const fd = await request.formData();
			deleteEvent(text(fd, 'id', { required: true }));
			return { form: 'event', message: 'Deleted.' };
		})
};
