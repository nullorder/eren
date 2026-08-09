import type { Period } from "../schema/primitives.js";
import type { CardInstance } from "../types.js";
import {
  formatCivil,
  membershipYearStart,
  parseCivil,
  quarterOf,
  statementCycleEnd,
  type CivilDate,
} from "./civil.js";

/**
 * Stable key for the accumulation window a transaction falls in. The ledger is
 * addressed by (id, periodKey).
 *
 * Null when a cardholder-anchored period is missing the date it needs; callers
 * treat that as untracked rather than falling back to the calendar month.
 */
export function periodKey(
  period: Period,
  date: CivilDate,
  instance?: CardInstance | undefined,
): string | null {
  switch (period) {
    case "per-transaction":
      return "per-transaction";
    case "daily":
      return formatCivil(date);
    case "calendar-month":
      return `${date.year}-${String(date.month).padStart(2, "0")}`;
    case "calendar-quarter":
      return `${date.year}-Q${quarterOf(date.month)}`;
    case "calendar-year":
      return String(date.year);
    case "lifetime":
      return "lifetime";
    case "statement-cycle": {
      const day = instance?.statementDay;
      if (day === undefined) return null;
      return `cycle:${formatCivil(statementCycleEnd(date, day))}`;
    }
    case "membership-year": {
      const opened = instance?.openedOn;
      if (opened === undefined) return null;
      return `member:${formatCivil(membershipYearStart(date, parseCivil(opened)))}`;
    }
  }
}

/** Per-transaction windows start empty, so they need no stored state. */
export function isSelfContained(period: Period): boolean {
  return period === "per-transaction";
}
