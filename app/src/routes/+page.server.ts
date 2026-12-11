import { addDays, addMonths, carryOverOffer, type CarryOverOffer } from '@fhp/rules';
import type { Actions, PageServerLoad } from './$types';
import { getSetting, loadHousehold, saveAdjustment, setSetting, type Household } from '#lib/server/repo.ts';
import { adultPositions, allWarnings, coverDays, employmentFor, gapRanges, todayUK } from '#lib/server/calc.ts';
import { FormError, handle, num, text } from '#lib/server/forms.ts';

const dismissKey = (o: Pick<CarryOverOffer, 'personId' | 'intoYear'>) => `carry_dismissed:${o.personId}:${o.intoYear.start}`;

/** Carry-over offers for adults whose new leave year has started with days left from the last one. */
function carryOffers(h: Household, today: string): (CarryOverOffer & { name: string })[] {
	return h.adults.flatMap((a) => {
		const emp = employmentFor(h, a.id, today);
		if (!emp) return [];
		const o = carryOverOffer({ employment: emp, bookings: h.bookings, adjustments: h.adjustments, bankHolidays: h.bankHolidays[emp.bankHolidayDivision], today, dayChanges: h.dayChanges });
		return o && !getSetting(dismissKey(o)) ? [{ ...o, name: a.name }] : [];
	});
}

export const load: PageServerLoad = ({ url }) => {
	const h = loadHousehold();
	const today = todayUK();
	const at = url.searchParams.get('at') && /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get('at')!) ? url.searchParams.get('at')! : today;
	const positions = adultPositions(h, at, today);
	const horizon = addMonths(today, 6);
	const days = coverDays(h, today, horizon);
	const names = Object.fromEntries(h.people.map((p) => [p.id, p.name]));
	return {
		at,
		today,
		setupNeeded: { adults: h.adults.length === 0, children: h.children.length === 0, schools: h.schools.length === 0, enrolments: h.enrolments.length === 0 },
		positions: positions.map((p) => ({
			...p,
			summary: p.summary ? { ...p.summary, deductions: undefined } : null
		})),
		warnings: allWarnings(h, positions, today),
		carryOffers: carryOffers(h, today),
		gaps: gapRanges(days).slice(0, 12),
		coverTotals: {
			days: days.length,
			gap: days.filter((d) => d.status === 'gap').length,
			partial: days.filter((d) => d.status === 'partial').length,
			horizon
		},
		upcoming: h.bookings
			.filter((b) => b.end >= today && b.start <= addDays(today, 90) && b.status !== 'cancelled')
			.map((b) => ({ ...b, personName: names[b.personId] ?? '', childName: b.childId ? names[b.childId] : null }))
	};
};

export const actions: Actions = {
	carryOver: ({ request }) =>
		handle('carry', async () => {
			const fd = await request.formData();
			const personId = text(fd, 'personId', { required: true });
			const offer = carryOffers(loadHousehold(), todayUK()).find((o) => o.personId === personId);
			if (!offer) throw new FormError('There is nothing to carry over now.');
			const days = num(fd, 'days', { min: 0.5, max: offer.remaining, step: 0.5 });
			saveAdjustment({
				personId,
				leaveYearStart: offer.intoYear.start,
				kind: 'carried',
				days,
				expiry: offer.expiry,
				note: `Carried from the leave year ending ${offer.fromYear.end}${days > offer.cap ? `, above the usual cap of ${offer.cap}` : ''}`
			});
			return { form: 'carry', message: `Carried ${days} days into ${offer.name}'s new leave year.` };
		}),
	dismissCarry: ({ request }) =>
		handle('carry', async () => {
			const fd = await request.formData();
			const personId = text(fd, 'personId', { required: true });
			const offer = carryOffers(loadHousehold(), todayUK()).find((o) => o.personId === personId);
			if (offer) setSetting(dismissKey(offer), '1');
			return { form: 'carry', message: 'Dismissed. You can still add carried days on the adult\'s Setup page.' };
		})
};
