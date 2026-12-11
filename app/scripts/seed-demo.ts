/**
 * Fills an empty database with an invented example household so the app can
 * be explored. Run: DATABASE_PATH=data/demo.db npm run seed:demo
 * All names, schools and dates here are made up.
 */
import { weekdaysPattern, type Pattern } from '@fhp/rules';
import { getDb } from '../src/lib/server/db.ts';
import { ensureBankHolidays } from '../src/lib/server/bankHolidays.ts';
import {
	saveAdjustment,
	saveDayChange,
	saveBooking,
	saveClosure,
	saveCover,
	saveCoverPerson,
	saveEmployment,
	saveEnrolment,
	saveEvent,
	savePerson,
	saveSchool,
	saveTerm,
	setParentalPrior,
	setSetting
} from '../src/lib/server/repo.ts';

const db = getDb();
const count = (db.prepare('SELECT COUNT(*) AS n FROM people').get() as { n: number }).n;
if (count > 0) {
	console.error('This database already has people in it. Use an empty DATABASE_PATH for the demo.');
	process.exit(1);
}

ensureBankHolidays();
setSetting('household_name', 'Example family');
setSetting('division', 'england-and-wales');

const alex = savePerson({ name: 'Alex', role: 'adult', dateOfBirth: null, disabilityAward: false });
const sam = savePerson({ name: 'Sam', role: 'adult', dateOfBirth: null, disabilityAward: false });
const jamie = savePerson({ name: 'Jamie', role: 'child', dateOfBirth: '2012-05-10', disabilityAward: false });
const robin = savePerson({ name: 'Robin', role: 'child', dateOfBirth: '2016-09-20', disabilityAward: false });

const monToWed: Pattern = { anchor: '2024-01-01', weeks: [['full', 'full', 'full', 'off', 'off', 'off', 'off']] };

saveEmployment({
	id: '',
	personId: alex,
	employer: 'Northfield Engineering',
	startDate: '2018-03-01',
	endDate: null,
	serviceStart: null,
	leaveYearStart: '01-01',
	terms: [{ from: '2018-03-01', pattern: { ...weekdaysPattern('2018-03-05'), home: [[false, true, false, true, false, false, false]] }, allowanceDays: 25 }],
	bankHolidayDivision: 'england-and-wales',
	bankHolidaysIncluded: false,
	companyDays: [
		{ title: 'Christmas Eve afternoon', monthDay: '12-24', part: 'pm', deducted: false },
		{ title: "New Year's Eve afternoon", monthDay: '12-31', part: 'pm', deducted: true }
	],
	serviceAwards: [{ afterYears: 5, extraDays: 1 }],
	carryOverCap: 5,
	carryOverExpiry: { kind: 'fixed', monthDay: '03-31' },
	parentalWholeWeeks: true,
	parentalWeeksPerYearCap: 4
});

saveEmployment({
	id: '',
	personId: sam,
	employer: 'County Library Service',
	startDate: '2020-09-01',
	endDate: null,
	serviceStart: null,
	leaveYearStart: '04-01',
	terms: [{ from: '2020-09-01', pattern: monToWed, allowanceDays: 16.8 }],
	bankHolidayDivision: 'england-and-wales',
	bankHolidaysIncluded: true,
	companyDays: [],
	serviceAwards: [],
	carryOverCap: 3,
	carryOverExpiry: { kind: 'months', months: 3 },
	parentalWholeWeeks: true,
	parentalWeeksPerYearCap: 4
});

saveAdjustment({ personId: alex, leaveYearStart: '2027-01-01', kind: 'carried', days: 5, expiry: '2027-03-31', note: 'From 2026' });
saveAdjustment({ personId: alex, leaveYearStart: '2027-01-01', kind: 'bought', days: 2, note: 'Flexible holiday purchase' });
setParentalPrior(alex, jamie, 3);

const hill = saveSchool({ name: 'Hill Academy (example)', url: null });
const vale = saveSchool({ name: 'Vale School (example, independent)', url: null });
// Hill uses term dates (the holidays are worked out from them); Vale has closures entered directly.
const hillTerms: [string, string, string, string, string | null, string | null][] = [
	['Autumn term', '2026-09-03', '2026-12-18', '2026-10-26', '2026-10-30', null],
	['Spring term', '2027-01-04', '2027-03-26', '2027-02-15', '2027-02-19', null],
	['Summer term', '2027-04-12', '2027-07-21', '2027-05-31', '2027-06-04', null],
	['Autumn term', '2027-09-03', '2027-12-17', '2027-10-25', '2027-10-29', null]
];
for (const [title, start, end, halfTermStart, halfTermEnd, breakAfter] of hillTerms) saveTerm(hill, { title, start, end, halfTermStart, halfTermEnd, breakAfter });
const closures: [string, string, string, string, string][] = [
	[hill, '2027-01-04', '2027-01-04', 'inset', 'INSET day'],
	[hill, '2027-06-07', '2027-06-07', 'inset', 'INSET day'],
	[vale, '2026-12-12', '2027-01-06', 'holiday', 'Christmas holiday'],
	[vale, '2027-02-12', '2027-02-21', 'holiday', 'February half term'],
	[vale, '2027-03-20', '2027-04-13', 'holiday', 'Easter holiday'],
	[vale, '2027-05-28', '2027-06-06', 'holiday', 'May half term'],
	[vale, '2027-07-03', '2027-09-06', 'holiday', 'Summer holiday'],
	[vale, '2027-10-16', '2027-11-01', 'holiday', 'October half term']
];
for (const [school, start, end, kind, title] of closures) saveClosure(school, { start, end, kind: kind as 'holiday', title });

// Sam works the Spring bank holiday on site and gets a day in lieu; Alex works one Wednesday from home.
saveDayChange({ personId: sam, start: '2027-05-31', end: '2027-05-31', part: 'full', place: 'office', lieu: true, note: 'Stocktake' });
saveDayChange({ personId: alex, start: '2027-02-17', end: '2027-02-17', part: 'full', place: 'home', lieu: false, note: 'Half term' });

saveEnrolment({ childId: jamie, schoolId: hill, from: '2023-09-01', to: null, attendance: weekdaysPattern() });
saveEnrolment({ childId: robin, schoolId: vale, from: '2021-09-01', to: null, attendance: weekdaysPattern() });

saveBooking({ personId: alex, type: 'annual', start: '2027-02-15', end: '2027-02-19', startHalf: 'am', endHalf: 'pm', status: 'approved', notes: 'Half term' });
saveBooking({ personId: alex, type: 'annual', start: '2027-04-05', end: '2027-04-09', startHalf: 'am', endHalf: 'pm', status: 'requested', notes: null });
saveBooking({ personId: alex, type: 'parental', childId: jamie, start: '2027-05-31', end: '2027-06-04', startHalf: 'am', endHalf: 'pm', status: 'planned', notes: 'Half term week' });
saveBooking({ personId: sam, type: 'annual', start: '2027-07-26', end: '2027-08-06', startHalf: 'am', endHalf: 'pm', status: 'approved', notes: 'Summer' });
saveBooking({ personId: alex, type: 'annual', start: '2027-08-02', end: '2027-08-06', startHalf: 'am', endHalf: 'pm', status: 'planned', notes: 'Summer' });
saveBooking({ personId: alex, type: 'annual', start: '2027-10-29', end: '2027-10-29', startHalf: 'pm', endHalf: 'pm', status: 'planned', notes: null });

saveCoverPerson('Grandma and Grandad');
saveCoverPerson('Riverside holiday club');
saveCover({ name: 'Grandma and Grandad', start: '2027-08-09', end: '2027-08-13', part: 'full', childIds: [] });
saveCover({ name: 'Riverside holiday club', start: '2027-07-05', end: '2027-07-09', part: 'full', childIds: [robin] });

saveEvent({ title: 'Cornwall', kind: 'family-trip', start: '2027-07-17', end: '2027-07-24', personIds: [alex, sam, jamie, robin], blocksCover: false, childAway: false });
saveEvent({ title: 'Scout camp', kind: 'club-trip', start: '2027-08-16', end: '2027-08-20', personIds: [jamie], blocksCover: false, childAway: true });
saveEvent({ title: 'GCSE exams (example window)', kind: 'exam', start: '2027-05-10', end: '2027-06-18', personIds: [jamie], blocksCover: false, childAway: false });

console.log('Example household added.');
