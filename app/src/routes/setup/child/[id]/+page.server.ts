import { error } from '@sveltejs/kit';
import { parentalEntitlementEnds } from '@fhp/rules';
import type { Actions, PageServerLoad } from './$types';
import { deleteEnrolment, loadHousehold, saveEnrolment, savePerson } from '#lib/server/repo.ts';
import { todayUK } from '#lib/server/calc.ts';
import { FormError, bool, date, handle, optDate, pattern, text } from '#lib/server/forms.ts';

export const load: PageServerLoad = ({ params }) => {
	const h = loadHousehold();
	const child = h.children.find((c) => c.id === params.id);
	if (!child) error(404, 'Not found');
	return {
		child,
		parentalEnds: parentalEntitlementEnds(child),
		enrolments: h.enrolments.filter((e) => e.childId === child.id),
		schools: h.schools.map((s) => ({ id: s.id, name: s.name })),
		today: todayUK()
	};
};

export const actions: Actions = {
	save: ({ request, params }) =>
		handle('child', async () => {
			const fd = await request.formData();
			const dob = date(fd, 'dateOfBirth');
			if (dob > todayUK()) throw new FormError('A date of birth cannot be in the future.');
			const noCoverFrom = bool(fd, 'noCover') ? optDate(fd, 'noCoverFrom') ?? todayUK() : null;
			const canCoverFrom = bool(fd, 'canCover') ? optDate(fd, 'canCoverFrom') ?? todayUK() : null;
			if ((noCoverFrom && noCoverFrom < dob) || (canCoverFrom && canCoverFrom < dob)) throw new FormError('A cover date is before the date of birth.');
			if (canCoverFrom && (!noCoverFrom || canCoverFrom < noCoverFrom))
				throw new FormError('A child can only look after brothers and sisters from a date on which they can also be at home without an adult.');
			savePerson({
				id: params.id,
				role: 'child',
				name: text(fd, 'name', { required: true, max: 60 }),
				dateOfBirth: dob,
				disabilityAward: bool(fd, 'disabilityAward'),
				colour: text(fd, 'colour') || undefined,
				noCoverFrom,
				canCoverFrom
			});
			return { form: 'child', message: 'Saved.' };
		}),
	enrol: ({ request, params }) =>
		handle('enrol', async () => {
			const fd = await request.formData();
			const from = date(fd, 'from');
			const to = optDate(fd, 'to');
			if (to && to < from) throw new FormError('The end date is before the start date.');
			saveEnrolment({
				id: text(fd, 'id') || undefined,
				childId: params.id,
				schoolId: text(fd, 'schoolId', { required: true }),
				from,
				to,
				attendance: pattern(fd, 'attendance')
			});
			return { form: 'enrol', message: 'Saved.' };
		}),
	unenrol: ({ request }) =>
		handle('enrol', async () => {
			const fd = await request.formData();
			deleteEnrolment(text(fd, 'id', { required: true }));
			return { form: 'enrol', message: 'Removed.' };
		})
};
