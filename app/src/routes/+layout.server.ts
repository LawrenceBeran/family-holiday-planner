import type { LayoutServerLoad } from './$types';
import { getSetting } from '#lib/server/repo.ts';
import { passwordRequired } from '#lib/server/auth.ts';
import { todayUK } from '#lib/server/calc.ts';

export const load: LayoutServerLoad = ({ locals }) => {
	return {
		householdName: locals.authenticated ? (getSetting('household_name') ?? 'Our family') : 'Family Holiday Planner',
		authenticated: locals.authenticated,
		passwordRequired: passwordRequired(),
		today: todayUK()
	};
};
