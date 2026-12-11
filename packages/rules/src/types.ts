import type { ISODate } from './dates.ts';

export type { ISODate };

/** A part of a day: the whole day, morning only, afternoon only, or none. */
export type DayPart = 'full' | 'am' | 'pm' | 'off';
export type Half = 'am' | 'pm';

/** GOV.UK bank holiday divisions. Wales uses england-and-wales. */
export type Division = 'england-and-wales' | 'scotland' | 'northern-ireland';

/**
 * A repeating cycle of one or more weeks. Each week has seven entries,
 * Monday first. The cycle starts on the Monday of the week containing
 * `anchor`. A 9-day fortnight is two weeks; a shift rota can be any length.
 */
export interface Pattern {
  anchor: ISODate;
  weeks: DayPart[][];
  /** Same shape as weeks: true where that working day is worked from home. */
  home?: boolean[][];
}

export type WorkPlace = 'office' | 'home';

/**
 * A one-off change to someone's working day, overriding their pattern for a
 * date or range: working from home, working in the office, or working on a
 * day normally off (a non-working day, bank holiday or company day).
 */
export interface DayChange {
  id: string;
  personId: string;
  start: ISODate;
  end: ISODate;
  part: Exclude<DayPart, 'off'>;
  place: WorkPlace;
  /** Working a bank holiday or company day gives a day in lieu (added to that leave year). */
  lieu: boolean;
  note?: string | null;
}

export interface BankHoliday {
  date: ISODate;
  title: string;
}

/**
 * A day the employer closes or gives off, such as Christmas Eve afternoon.
 * Either a single date or a yearly month-day ("12-24").
 */
export interface CompanyDay {
  title: string;
  date?: ISODate;
  monthDay?: string;
  part: Exclude<DayPart, 'off'>;
  /** true: taken from the allowance; false: free on top. */
  deducted: boolean;
}

/** One period of an employment with a fixed pattern and allowance. */
export interface EmploymentTerm {
  from: ISODate;
  pattern: Pattern;
  /** Contractual annual allowance in days for a full leave year on this pattern. */
  allowanceDays: number;
}

export type CarryOverExpiry =
  | { kind: 'none' }
  | { kind: 'fixed'; monthDay: string }
  | { kind: 'months'; months: number };

export interface ServiceAward {
  afterYears: number;
  extraDays: number;
}

export interface Employment {
  id: string;
  personId: string;
  employer: string;
  startDate: ISODate;
  endDate?: ISODate | null;
  /** Continuous service start for service awards; defaults to startDate. */
  serviceStart?: ISODate | null;
  /** Month-day the leave year starts, e.g. "01-01" or "04-01". */
  leaveYearStart: string;
  terms: EmploymentTerm[];
  bankHolidayDivision: Division;
  /** true: bank holidays on working days are deducted from the allowance. */
  bankHolidaysIncluded: boolean;
  companyDays: CompanyDay[];
  serviceAwards: ServiceAward[];
  carryOverCap: number;
  carryOverExpiry: CarryOverExpiry;
  /** Default scheme: parental leave only in whole weeks. */
  parentalWholeWeeks: boolean;
  /** Default 4 weeks per child per child-year; employers may agree more. */
  parentalWeeksPerYearCap: number;
}

export type BookingType = 'annual' | 'parental' | 'unpaid' | 'other';
export type BookingStatus = 'planned' | 'requested' | 'approved' | 'postponed' | 'taken' | 'cancelled';

/**
 * A leave booking. startHalf 'pm' means the first day is afternoon only;
 * endHalf 'am' means the last day is morning only.
 */
export interface Booking {
  id: string;
  personId: string;
  type: BookingType;
  start: ISODate;
  end: ISODate;
  startHalf: Half;
  endHalf: Half;
  status: BookingStatus;
  childId?: string | null;
  notes?: string | null;
}

export type AdjustmentKind = 'carried' | 'bought' | 'manual';

/** Extra allowance (or a reduction) for one person and leave year. */
export interface Adjustment {
  id: string;
  personId: string;
  /** The first day of the leave year it applies to. */
  leaveYearStart: ISODate;
  kind: AdjustmentKind;
  days: number;
  /** Carried days only: last day they can be used. */
  expiry?: ISODate | null;
  note?: string | null;
}

export interface Child {
  id: string;
  name: string;
  dateOfBirth: ISODate;
  /** Gets DLA, PIP or AFIP: parental leave can be taken in days. */
  disabilityAward: boolean;
  /** From this date the child can be at home without an adult. Blank: always needs cover. */
  noCoverFrom?: ISODate | null;
  /** From this date the child can look after younger brothers and sisters. */
  canCoverFrom?: ISODate | null;
}

export type ClosureKind = 'holiday' | 'inset' | 'exam' | 'other';

export interface Closure {
  id?: string;
  start: ISODate;
  end: ISODate;
  kind: ClosureKind;
  title: string;
  /** Single-day closures can be AM or PM only. */
  part?: Exclude<DayPart, 'off'>;
  /** Set when the closure is worked out from term dates rather than entered. */
  fromTerm?: { termId?: string; type: 'half-term' | 'break' };
}

/** A school term: the days children are taught, with an optional half term inside it. */
export interface Term {
  id?: string;
  title: string;
  start: ISODate;
  end: ISODate;
  halfTermStart?: ISODate | null;
  halfTermEnd?: ISODate | null;
  /** Name for the break after this term; blank means the automatic name. */
  breakAfter?: string | null;
}

export interface School {
  id: string;
  name: string;
  /** Entered closures plus the breaks worked out from terms (see termBreaks). */
  closures: Closure[];
  terms?: Term[];
}

export interface Enrolment {
  id: string;
  childId: string;
  schoolId: string;
  from: ISODate;
  to?: ISODate | null;
  attendance: Pattern;
}

export type EventKind = 'school-trip' | 'club-trip' | 'club' | 'school-event' | 'family-trip' | 'exam' | 'other';

export interface FamilyEvent {
  id: string;
  title: string;
  kind: EventKind;
  start: ISODate;
  end: ISODate;
  personIds: string[];
  /** Adults at this event cannot provide cover. */
  blocksCover: boolean;
  /** Children at this event are away and need no cover. */
  childAway: boolean;
}

/** Cover from someone other than a parent: a grandparent, club or childminder. */
export interface CoverAssignment {
  id: string;
  name: string;
  start: ISODate;
  end: ISODate;
  part: Exclude<DayPart, 'off'>;
  /** Children covered; empty means all children. */
  childIds: string[];
}

export type Severity = 'error' | 'warning' | 'info';

export interface RuleWarning {
  code: string;
  severity: Severity;
  message: string;
  personId?: string;
  childId?: string;
  bookingId?: string;
  eventId?: string;
  date?: ISODate;
}
