import type { PageServerLoad } from './$types';
import { loadHousehold } from '#lib/server/repo.ts';
import { plannerYear, todayUK } from '#lib/server/calc.ts';

export const load: PageServerLoad = ({ url }) => {
	const h = loadHousehold();
	const today = todayUK();
	const y = Number(url.searchParams.get('year'));
	const year = Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : Number(today.slice(0, 4));
	return {
		year,
		today,
		adults: h.adults.map((a) => ({ id: a.id, name: a.name, colour: a.colour })),
		children: h.children.map((c) => ({ id: c.id, name: c.name, colour: c.colour })),
		...plannerYear(h, year)
	};
};
