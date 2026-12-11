import { redirect } from '@sveltejs/kit';
import { validateBooking, type Booking } from '@fhp/rules';
import type { Actions, PageServerLoad } from './$types';
import { deleteBooking, loadHousehold, saveBooking } from '#lib/server/repo.ts';
import { getDb } from '#lib/server/db.ts';
import { adultPositions, allWarnings, bookingCost, todayUK } from '#lib/server/calc.ts';
import { FormError, date, handle, oneOf, text } from '#lib/server/forms.ts';

const TYPES = ['annual', 'parental', 'unpaid', 'other'] as const;
const STATUSES = ['planned', 'requested', 'approved', 'postponed', 'taken', 'cancelled'] as const;

export const load: PageServerLoad = ({ url }) => {
	const h = loadHousehold();
	const today = todayUK();
	const year = Number(url.searchParams.get('year')) || Number(today.slice(0, 4));
	const person = url.searchParams.get('person') ?? '';
	const names = Object.fromEntries(h.people.map((p) => [p.id, p.name]));
	const bookings = h.bookings
		.filter((b) => b.end >= `${year}-01-01` && b.start <= `${year}-12-31` && (!person || b.personId === person))
		.map((b) => ({ ...b, personName: names[b.personId] ?? '', childName: b.childId ? (names[b.childId] ?? '') : '', cost: bookingCost(h, b) }));
	const editId = url.searchParams.get('edit');
	const warnings = allWarnings(h, adultPositions(h, today, today), today).filter((w) => w.bookingId);
	return {
		year,
		person,
		adults: h.adults,
		children: h.children,
		bookings,
		editing: editId ? (h.bookings.find((b) => b.id === editId) ?? null) : null,
		prefill: {
			start: url.searchParams.get('start') ?? '',
			end: url.searchParams.get('end') ?? '',
			personId: url.searchParams.get('for') ?? ''
		},
		warnings
	};
};

function bookingFromForm(fd: FormData): Omit<Booking, 'id'> & { id?: string } {
	const type = oneOf(fd, 'type', TYPES);
	const b = {
		id: text(fd, 'id') || undefined,
		personId: text(fd, 'personId', { required: true }),
		type,
		start: date(fd, 'start'),
		end: text(fd, 'end') ? date(fd, 'end') : date(fd, 'start'),
		startHalf: oneOf(fd, 'startHalf', ['am', 'pm'] as const),
		endHalf: oneOf(fd, 'endHalf', ['am', 'pm'] as const),
		status: oneOf(fd, 'status', STATUSES),
		childId: type === 'parental' ? text(fd, 'childId', { required: true }) : null,
		notes: text(fd, 'notes', { max: 200 }) || null
	};
	const errs = validateBooking({ ...b, id: b.id ?? 'new' });
	if (errs.length) throw new FormError(errs.join(' '));
	return b;
}

export const actions: Actions = {
	save: ({ request }) =>
		handle('booking', async () => {
			const fd = await request.formData();
			const b = bookingFromForm(fd);
			// A new booking can be for several adults at once (joint holiday): one booking each, same details.
			const extra = b.id ? [] : fd.getAll('alsoFor').map(String).filter((id) => id && id !== b.personId);
			const known = new Set(loadHousehold().adults.map((a) => a.id));
			if (extra.some((id) => !known.has(id))) throw new FormError('Pick adults from the list.');
			getDb().transaction(() => {
				saveBooking(b);
				for (const personId of extra) saveBooking({ ...b, personId });
			})();
			const back = text(fd, 'back');
			if (back.startsWith('/') && !back.startsWith('//')) redirect(303, back);
			redirect(303, `/bookings?year=${b.start.slice(0, 4)}`);
		}),
	delete: ({ request }) =>
		handle('booking', async () => {
			const fd = await request.formData();
			deleteBooking(text(fd, 'id', { required: true }));
			return { form: 'booking', message: 'Booking deleted.' };
		})
};
