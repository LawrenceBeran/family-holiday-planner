import { error, redirect } from '@sveltejs/kit';
import { addDays, carryOverExpiryDate, leaveYearContaining, leaveYearStarting } from '@fhp/rules';
import type { Actions, PageServerLoad } from './$types';
import {
	deleteAdjustment,
	deleteDayChange,
	deleteEmployment,
	loadHousehold,
	saveAdjustment,
	saveDayChange,
	saveEmployment,
	savePerson,
	setParentalPrior
} from '#lib/server/repo.ts';
import { adultPositions, employmentFor, todayUK } from '#lib/server/calc.ts';
import { FormError, bool, date, employmentFromForm, handle, num, oneOf, optDate, text } from '#lib/server/forms.ts';

export const load: PageServerLoad = ({ params, url }) => {
	const h = loadHousehold();
	const person = h.adults.find((p) => p.id === params.id);
	if (!person) error(404, 'Not found');
	const today = todayUK();
	const employments = h.employments.filter((e) => e.personId === person.id).sort((a, b) => (a.startDate < b.startDate ? 1 : -1));
	const current = employmentFor(h, person.id, today);
	const leaveYears = current
		? [-1, 0, 1].map((o) => {
				const y = leaveYearContaining(current.leaveYearStart, today);
				const r = leaveYearStarting(current.leaveYearStart, Number(y.start.slice(0, 4)) + o);
				return { ...r, carryExpiry: carryOverExpiryDate(current, r) };
			})
		: [];
	const position = adultPositions(h, today, today).find((p) => p.personId === person.id) ?? null;
	const bh = new Map(h.bankHolidays[current?.bankHolidayDivision ?? h.division].map((b) => [b.date, b.title]));
	const dayChanges = h.dayChanges
		.filter((c) => c.personId === person.id)
		.map((c) => ({ ...c, bankHolidays: [...bh.entries()].filter(([d]) => c.start <= d && d <= c.end).map(([, t]) => t) }))
		.reverse();
	return {
		person,
		dayChanges,
		employments,
		editing: url.searchParams.get('edit'),
		adding: url.searchParams.has('add') || employments.length === 0,
		adjustments: h.adjustments.filter((a) => a.personId === person.id).reverse(),
		children: h.children,
		prior: h.parentalPrior.filter((p) => p.personId === person.id),
		leaveYears,
		suggestion: position?.summary
			? { days: position.suggestedCarry, expiry: position.suggestedCarryExpiry, into: position.nextYearStart, remaining: position.summary.remaining }
			: null,
		today
	};
};

export const actions: Actions = {
	rename: ({ request, params }) =>
		handle('person', async () => {
			const fd = await request.formData();
			savePerson({ id: params.id, role: 'adult', name: text(fd, 'name', { required: true, max: 60 }), dateOfBirth: null, disabilityAward: false, colour: text(fd, 'colour') || undefined });
			return { form: 'person', message: 'Saved.' };
		}),
	saveEmployment: ({ request, params }) =>
		handle('employment', async () => {
			const fd = await request.formData();
			saveEmployment(employmentFromForm(fd, params.id));
			redirect(303, `/setup/adult/${params.id}`);
		}),
	deleteEmployment: ({ request }) =>
		handle('employment', async () => {
			const fd = await request.formData();
			deleteEmployment(text(fd, 'id', { required: true }));
			return { form: 'employment', message: 'Employment removed.' };
		}),
	addAdjustment: ({ request, params }) =>
		handle('adjustment', async () => {
			const fd = await request.formData();
			const kind = oneOf(fd, 'kind', ['carried', 'bought', 'manual'] as const);
			const expiry = optDate(fd, 'expiry');
			const leaveYearStart = date(fd, 'leaveYearStart');
			if (expiry && expiry < leaveYearStart) throw new FormError('The expiry date is before the leave year starts.');
			saveAdjustment({
				personId: params.id,
				leaveYearStart,
				kind,
				days: num(fd, 'days', { min: kind === 'manual' ? -366 : 0, max: 366, step: 0.5 }),
				expiry: kind === 'carried' ? (expiry ?? addDays(leaveYearStart, 364)) : null,
				note: text(fd, 'note') || null
			});
			return { form: 'adjustment', message: 'Added.' };
		}),
	saveDayChange: ({ request, params }) =>
		handle('daychange', async () => {
			const fd = await request.formData();
			const start = date(fd, 'start');
			const end = text(fd, 'end') ? date(fd, 'end') : start;
			if (end < start) throw new FormError('The last day is before the first.');
			const part = oneOf(fd, 'part', ['full', 'am', 'pm'] as const);
			if (part !== 'full' && start !== end) throw new FormError('A half-day change must be a single day.');
			saveDayChange({
				personId: params.id,
				start,
				end,
				part,
				place: oneOf(fd, 'place', ['office', 'home'] as const),
				lieu: bool(fd, 'lieu'),
				note: text(fd, 'note', { max: 120 }) || null
			});
			return { form: 'daychange', message: 'Saved.' };
		}),
	deleteDayChange: ({ request }) =>
		handle('daychange', async () => {
			const fd = await request.formData();
			deleteDayChange(text(fd, 'id', { required: true }));
			return { form: 'daychange', message: 'Removed.' };
		}),
	deleteAdjustment: ({ request }) =>
		handle('adjustment', async () => {
			const fd = await request.formData();
			deleteAdjustment(text(fd, 'id', { required: true }));
			return { form: 'adjustment', message: 'Removed.' };
		}),
	prior: ({ request, params }) =>
		handle('prior', async () => {
			const fd = await request.formData();
			setParentalPrior(params.id, text(fd, 'childId', { required: true }), num(fd, 'weeks', { min: 0, max: 18, step: 0.1 }));
			return { form: 'prior', message: 'Saved.' };
		})
};
