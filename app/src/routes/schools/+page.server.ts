import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { loadHousehold, saveSchool } from '#lib/server/repo.ts';
import { handle, text } from '#lib/server/forms.ts';

export const load: PageServerLoad = () => {
	const h = loadHousehold();
	return {
		schools: h.schools.map((s) => ({
			id: s.id,
			name: s.name,
			url: s.url,
			terms: s.terms.length,
			closures: s.closures.filter((c) => !c.fromTerm).length,
			// Dates are known up to the end of the last term, or the last closure entered.
			knownTo: [...s.terms.map((t) => t.end), ...s.closures.map((c) => c.end)].sort().pop() ?? null,
			children: h.enrolments.filter((e) => e.schoolId === s.id).map((e) => h.children.find((c) => c.id === e.childId)?.name).filter(Boolean)
		}))
	};
};

export const actions: Actions = {
	add: ({ request }) =>
		handle('school', async () => {
			const fd = await request.formData();
			const id = saveSchool({ name: text(fd, 'name', { required: true, max: 100 }), url: text(fd, 'url') || null });
			redirect(303, `/schools/${id}`);
		})
};
