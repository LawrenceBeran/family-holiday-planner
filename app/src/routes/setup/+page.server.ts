import { redirect } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { DIVISIONS, deleteCoverPerson, deletePerson, getSetting, loadHousehold, saveCoverPerson, savePerson, setSetting } from '#lib/server/repo.ts';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { refreshBankHolidays } from '#lib/server/bankHolidays.ts';
import { checkBackup, restoreDb } from '#lib/server/db.ts';
import { todayUK } from '#lib/server/calc.ts';
import { FormError, handle, oneOf, optDate, text } from '#lib/server/forms.ts';

export const load: PageServerLoad = () => {
	const h = loadHousehold();
	const years = new Map<string, number>();
	for (const b of h.bankHolidays[h.division]) years.set(b.date.slice(0, 4), (years.get(b.date.slice(0, 4)) ?? 0) + 1);
	return {
		name: h.name,
		division: h.division,
		homeWorkingCovers: h.homeWorkingCovers,
		adults: h.adults,
		children: h.children,
		coverPeople: h.coverPeople,
		employments: h.employments.map((e) => ({ personId: e.personId, employer: e.employer, endDate: e.endDate })),
		enrolments: h.enrolments.map((e) => ({ childId: e.childId, schoolId: e.schoolId, to: e.to })),
		schools: h.schools.map((s) => ({ id: s.id, name: s.name })),
		bankHolidayYears: [...years.entries()],
		bankHolidaySource: getSetting('bank_holidays_source'),
		bankHolidayError: getSetting('bank_holidays_last_error'),
		today: todayUK()
	};
};

export const actions: Actions = {
	household: ({ request }) =>
		handle('household', async () => {
			const fd = await request.formData();
			setSetting('household_name', text(fd, 'name', { required: true, max: 80 }));
			setSetting('division', oneOf(fd, 'division', DIVISIONS));
			setSetting('home_working_covers', fd.get('homeWorkingCovers') ? '1' : '0');
			return { form: 'household', message: 'Saved.' };
		}),
	addPerson: ({ request }) =>
		handle('people', async () => {
			const fd = await request.formData();
			const role = oneOf(fd, 'role', ['adult', 'child'] as const);
			const name = text(fd, 'name', { required: true, max: 60 });
			const dob = optDate(fd, 'dateOfBirth');
			if (role === 'child' && !dob) throw new FormError('A child needs a date of birth (it sets their parental leave years).');
			if (dob && dob > todayUK()) throw new FormError('A date of birth cannot be in the future.');
			const id = savePerson({ name, role, dateOfBirth: dob, disabilityAward: false });
			redirect(303, `/setup/${role}/${id}`);
		}),
	deletePerson: ({ request }) =>
		handle('people', async () => {
			const fd = await request.formData();
			deletePerson(text(fd, 'id', { required: true }));
			return { form: 'people', message: 'Removed, with their bookings and settings.' };
		}),
	addCoverPerson: ({ request }) =>
		handle('cover', async () => {
			const fd = await request.formData();
			saveCoverPerson(text(fd, 'name', { required: true, max: 80 }), text(fd, 'notes') || null);
			return { form: 'cover', message: 'Added.' };
		}),
	deleteCoverPerson: ({ request }) =>
		handle('cover', async () => {
			const fd = await request.formData();
			deleteCoverPerson(text(fd, 'id', { required: true }));
			return { form: 'cover', message: 'Removed.' };
		}),
	restore: ({ request }) =>
		handle('backup', async () => {
			const fd = await request.formData();
			const file = fd.get('file');
			if (!(file instanceof File) || file.size === 0) throw new FormError('Choose a backup file to restore.');
			if (!fd.get('confirm')) throw new FormError('Tick the box to confirm that all current data will be replaced.');
			const dir = mkdtempSync(join(tmpdir(), 'planner-restore-'));
			try {
				const tmp = join(dir, 'upload.db');
				writeFileSync(tmp, Buffer.from(await file.arrayBuffer()));
				const problem = checkBackup(tmp);
				if (problem) throw new FormError(problem);
				const saved = await restoreDb(tmp);
				return { form: 'backup', message: `Restored. The data it replaced was saved as ${basename(saved)} in the data folder.` };
			} finally {
				rmSync(dir, { recursive: true, force: true });
			}
		}),
	refreshBankHolidays: () =>
		handle('bh', async () => {
			const r = await refreshBankHolidays();
			return r.ok ? { form: 'bh', message: r.message } : { form: 'bh', error: r.message };
		})
};
