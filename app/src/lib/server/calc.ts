import {
	addDays,
	annualSummary,
	annualWarnings,
	bookedHalves,
	bookingTotalDays,
	carryOverExpiryDate,
	contractedHalves,
	coverage,
	eachDay,
	gapRanges,
	isActive,
	leaveYearContaining,
	overlapWarnings,
	parentalBookingWeeks,
	parentalSummary,
	partFromHalves,
	partOn,
	schoolDay,
	sortWarnings,
	enrolmentWarnings,
	employmentGapWarnings,
	suggestedCarryOver,
	termOn,
	termTimeWarnings,
	type AnnualSummary,
	type Booking,
	type CoverDay,
	type CoverageInput,
	type DayPart,
	type Employment,
	type ISODate,
	type ParentalSummary,
	type RuleWarning
} from '@fhp/rules';
import type { Household } from './repo.ts';

/** Today's date in the UK. */
export function todayUK(now = new Date()): ISODate {
	return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** The employment in force on a date, else the most recent one that started before it. */
export function employmentFor(h: Household, personId: string, date: ISODate): Employment | null {
	const mine = h.employments.filter((e) => e.personId === personId).sort((a, b) => (a.startDate < b.startDate ? 1 : -1));
	return mine.find((e) => e.startDate <= date && (!e.endDate || date <= e.endDate)) ?? mine.find((e) => e.startDate <= date) ?? mine[0] ?? null;
}

export function coverageInput(h: Household, start: ISODate, end: ISODate): CoverageInput {
	return {
		start,
		end,
		children: h.children,
		schools: h.schools,
		enrolments: h.enrolments,
		adults: h.adults.map((a) => ({ personId: a.id, name: a.name, employments: h.employments.filter((e) => e.personId === a.id) })),
		bookings: h.bookings,
		bankHolidays: h.bankHolidays,
		householdDivision: h.division,
		events: h.events,
		cover: h.cover,
		dayChanges: h.dayChanges,
		homeWorkingCovers: h.homeWorkingCovers
	};
}

export interface AdultPosition {
	personId: string;
	name: string;
	colour: string;
	employment: Employment | null;
	summary: AnnualSummary | null;
	nextYearStart: ISODate | null;
	suggestedCarry: number | null;
	suggestedCarryExpiry: ISODate | null;
	parental: (ParentalSummary & { childName: string })[];
}

export function adultPositions(h: Household, at: ISODate, today: ISODate): AdultPosition[] {
	return h.adults.map((a) => {
		const emp = employmentFor(h, a.id, at);
		let summary: AnnualSummary | null = null;
		let nextYearStart: ISODate | null = null;
		let suggestedCarry: number | null = null;
		let suggestedCarryExpiry: ISODate | null = null;
		if (emp) {
			const year = leaveYearContaining(emp.leaveYearStart, at);
			summary = annualSummary({
				employment: emp,
				bookings: h.bookings,
				adjustments: h.adjustments,
				bankHolidays: h.bankHolidays[emp.bankHolidayDivision],
				year,
				today,
				dayChanges: h.dayChanges
			});
			nextYearStart = addDays(year.end, 1);
			suggestedCarry = suggestedCarryOver(summary.remaining, emp.carryOverCap);
			suggestedCarryExpiry = carryOverExpiryDate(emp, leaveYearContaining(emp.leaveYearStart, nextYearStart));
		}
		const parental = h.children.map((c) => ({
			...parentalSummary({
				personId: a.id,
				child: c,
				employment: emp,
				bookings: h.bookings,
				bankHolidays: emp ? h.bankHolidays[emp.bankHolidayDivision] : [],
				priorWeeks: h.parentalPrior.find((p) => p.personId === a.id && p.childId === c.id)?.weeks ?? 0,
				today
			}),
			childName: c.name
		}));
		return { personId: a.id, name: a.name, colour: a.colour, employment: emp, summary, nextYearStart, suggestedCarry, suggestedCarryExpiry, parental };
	});
}

export function allWarnings(h: Household, positions: AdultPosition[], today: ISODate): RuleWarning[] {
	const names = Object.fromEntries(h.people.map((p) => [p.id, p.name]));
	const out: RuleWarning[] = [];
	for (const p of positions) {
		if (!p.employment) {
			out.push({ code: 'no-employment', severity: 'info', personId: p.personId, message: `${p.name} has no employment set up, so they count as at home every day.` });
		}
		if (p.summary) out.push(...annualWarnings(p.summary, p.name, today));
		for (const ps of p.parental) out.push(...ps.warnings.map((w) => ({ ...w, message: `${p.name}: ${w.message}` })));
	}
	out.push(...overlapWarnings(h.bookings, names));
	const upcomingEvents = h.events.filter((e) => e.end >= today);
	out.push(...termTimeWarnings(upcomingEvents, h.children, coverageInput(h, today, today)));
	out.push(...employmentGapWarnings(h.adults, h.employments, today));
	out.push(...enrolmentWarnings(h.children, h.enrolments, Object.fromEntries(h.schools.map((s) => [s.id, s.name]))));
	return sortWarnings(out);
}

export function coverDays(h: Household, start: ISODate, end: ISODate): CoverDay[] {
	return coverage(coverageInput(h, start, end));
}

export { gapRanges };

/* Year planner grid */

export interface PlannerAdultCell {
	personId: string;
	part: DayPart;
	type: Booking['type'];
	status: Booking['status'];
	bookingId: string;
}

export interface PlannerDay {
	date: ISODate;
	dow: number;
	bankHoliday: string | null;
	adults: PlannerAdultCell[];
	/** Adults not contracted to work (part-time days). */
	offAdults: string[];
	children: { childId: string; part: DayPart; reason: string }[];
	events: { id: string; title: string; kind: string }[];
	cover: CoverDay['status'] | null;
	/** Day changes: working from home or in the office, or working a day normally off. */
	changes: { personId: string; place: 'office' | 'home'; part: DayPart }[];
}

export function plannerYear(h: Household, year: number): { months: { month: number; days: PlannerDay[] }[] } {
	const start = `${year}-01-01`;
	const end = `${year}-12-31`;
	const cov = new Map(coverDays(h, start, end).map((d) => [d.date, d.status]));
	const ctx = coverageInput(h, start, end);
	const bh = new Map(h.bankHolidays[h.division].map((b) => [b.date, b.title]));
	const active = h.bookings.filter((b) => isActive(b) && b.end >= start && b.start <= end);
	const months: { month: number; days: PlannerDay[] }[] = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, days: [] }));
	for (const date of eachDay(start, end)) {
		const dow = (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
		const adults: PlannerAdultCell[] = [];
		for (const b of active) {
			// Show leave only on days the person would otherwise work (or always, with no employment set up).
			const emp = employmentFor(h, b.personId, date);
			const contracted = emp ? contractedHalves(emp, date) : (['am', 'pm'] as const);
			const halves = bookedHalves(b, date).filter((x) => contracted.includes(x));
			if (halves.length) adults.push({ personId: b.personId, part: partFromHalves(halves), type: b.type, status: b.status, bookingId: b.id });
		}
		const offAdults =
			dow < 5
				? h.adults
						.filter((a) => {
							const emp = employmentFor(h, a.id, date);
							const term = emp ? termOn(emp, date) : null;
							return term ? partOn(term.pattern, date) === 'off' : false;
						})
						.map((a) => a.id)
				: [];
		const children = h.children.flatMap((c) => {
			const sd = schoolDay(ctx, c.id, date);
			if (!sd.closed.length) return [];
			return [{ childId: c.id, part: partFromHalves(sd.closed.map((x) => x.half)), reason: sd.closed[0]!.reason }];
		});
		const events = h.events.filter((e) => e.start <= date && date <= e.end).map((e) => ({ id: e.id, title: e.title, kind: e.kind }));
		const changes = h.dayChanges.filter((c) => c.start <= date && date <= c.end).map((c) => ({ personId: c.personId, place: c.place, part: c.part }));
		months[Number(date.slice(5, 7)) - 1]!.days.push({
			date,
			dow,
			bankHoliday: bh.get(date) ?? null,
			adults,
			offAdults: offAdults.filter((id) => !changes.some((c) => c.personId === id)),
			children,
			events,
			cover: cov.get(date) ?? null,
			changes
		});
	}
	return { months };
}

/* Booking helpers for the UI */

export function bookingCost(h: Household, b: Booking, childName?: string): string {
	const emp = employmentFor(h, b.personId, b.start);
	if (!emp) return '';
	const bhs = h.bankHolidays[emp.bankHolidayDivision];
	if (b.type === 'parental') {
		const child = h.children.find((c) => c.id === b.childId);
		if (!child) return '';
		const r = parentalBookingWeeks(b, emp, child, bhs);
		const w = Number.isInteger(r.weeks) ? r.weeks : r.weeks.toFixed(1);
		return `${w} week${r.weeks === 1 ? '' : 's'}${r.valid ? '' : ' (not whole weeks)'}${childName ? ` for ${childName}` : ''}`;
	}
	const d = bookingTotalDays(b, emp, bhs);
	return `${d} day${d === 1 ? '' : 's'}`;
}
