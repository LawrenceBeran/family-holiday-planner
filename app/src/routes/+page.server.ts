import { addDays, addMonths } from '@fhp/rules';
import type { PageServerLoad } from './$types';
import { loadHousehold } from '#lib/server/repo.ts';
import { adultPositions, allWarnings, coverDays, gapRanges, todayUK } from '#lib/server/calc.ts';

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
