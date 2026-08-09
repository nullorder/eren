/**
 * Civil-date arithmetic that avoids local `Date` parsing.
 *
 * `new Date("2026-08-09")` is UTC midnight, so `getMonth()` in a negative-offset
 * timezone returns the previous day — which would reset caps on the wrong date.
 */

export interface CivilDate {
  readonly year: number;
  readonly month: number; // 1-12
  readonly day: number; // 1-31
}

export function parseCivil(iso: string): CivilDate {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new Error(`not an ISO civil date: ${iso}`);
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12) throw new Error(`month out of range in ${iso}`);
  if (day < 1 || day > daysInMonth(year, month)) {
    throw new Error(`day out of range in ${iso}`);
  }
  return { year, month, day };
}

export function formatCivil(d: CivilDate): string {
  const mm = String(d.month).padStart(2, "0");
  const dd = String(d.day).padStart(2, "0");
  return `${d.year}-${mm}-${dd}`;
}

/** Negative if a < b, zero if equal, positive if a > b. */
export function compareCivil(a: CivilDate, b: CivilDate): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== b.month) return a.month - b.month;
  return a.day - b.day;
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

/** 0 = Sunday. Computed in UTC so it never depends on the host timezone. */
export function dayOfWeek(d: CivilDate): number {
  return new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay();
}

/** Shifts by whole months, clamping the day into the target month. */
export function addMonths(d: CivilDate, months: number): CivilDate {
  const zeroBased = d.year * 12 + (d.month - 1) + months;
  const year = Math.floor(zeroBased / 12);
  const month = (zeroBased % 12) + 1;
  return { year, month, day: Math.min(d.day, daysInMonth(year, month)) };
}

export function addYears(d: CivilDate, years: number): CivilDate {
  return addMonths(d, years * 12);
}

/**
 * The billing cycle containing `date`, identified by its end. A cycle ends on
 * `statementDay` inclusive; short months clamp, so a 31st statement day lands
 * on the 28th in February.
 */
export function statementCycleEnd(date: CivilDate, statementDay: number): CivilDate {
  const thisMonth = Math.min(statementDay, daysInMonth(date.year, date.month));
  if (date.day <= thisMonth) {
    return { year: date.year, month: date.month, day: thisMonth };
  }
  const next = addMonths({ year: date.year, month: date.month, day: 1 }, 1);
  return {
    year: next.year,
    month: next.month,
    day: Math.min(statementDay, daysInMonth(next.year, next.month)),
  };
}

/** Start of the anniversary year (relative to `openedOn`) containing `date`. */
export function membershipYearStart(date: CivilDate, openedOn: CivilDate): CivilDate {
  let years = date.year - openedOn.year;
  if (compareCivil(addYears(openedOn, years), date) > 0) years -= 1;
  return addYears(openedOn, Math.max(0, years));
}

export function quarterOf(month: number): number {
  return Math.floor((month - 1) / 3) + 1;
}

/** Whole days from `a` to `b`, negative when `b` is earlier. */
export function daysBetween(a: CivilDate, b: CivilDate): number {
  const msPerDay = 86_400_000;
  const from = Date.UTC(a.year, a.month - 1, a.day);
  const to = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((to - from) / msPerDay);
}
