import { evaluate, type Card, type CardInstance, type Transaction } from "@nullorder/eren";
import { AccumulatingLedger } from "./ledger.js";
import type { SpendProfile } from "./profile.js";

export interface CategoryOutcome {
  label: string;
  category: string;
  annualSpendPaise: number;
  annualValuePaise: number;
  /** Rules that could not be decided, e.g. an accelerator needing a merchant id. */
  unresolvedLabels: string[];
  /** Caps that reduced the award at some point in the year. */
  cappedByLabels: string[];
  excludedLabels: string[];
}

export interface AnnualOutcome {
  cardId: string;
  annualSpendPaise: number;
  /** Everything the year returned before the fee: rewards, savings, costs and
   * milestone awards. `evaluate` already folds milestones into net value, so
   * this is a sum of that figure rather than of its parts. */
  valueBeforeFeePaise: number;
  /** Part of `valueBeforeFeePaise` that came from milestone awards, for display. */
  milestoneValuePaise: number;
  feePaise: number;
  feeWaived: boolean;
  /** What the cardholder actually keeps: the year's value minus the fee. */
  netPaise: number;
  effectiveRateBps: number;
  categories: CategoryOutcome[];
  /** Lowest confidence seen across the year, which is what to display. */
  confidenceLevel: "high" | "medium" | "low";
  /** True when any rule went undecided, so the figure is a floor not a total. */
  hasUnresolved: boolean;
}

const CONFIDENCE_ORDER = { high: 0, medium: 1, low: 2 } as const;

/**
 * Twelve months of a spend profile put through one card.
 *
 * Every transaction is evaluated individually against a ledger that carries
 * state forward, so monthly caps fill up and milestone thresholds are crossed
 * at the point in the year they would really be crossed. Modelling a category
 * as one large annual transaction would miss both.
 */
export function annualOutcome(
  card: Card,
  profile: SpendProfile,
  options: { year?: number; instance?: CardInstance } = {},
): AnnualOutcome {
  const year = options.year ?? new Date().getFullYear();
  const instance: CardInstance = options.instance ?? {
    cardId: card.cardId,
    statementDay: 1,
    openedOn: `${year}-01-01`,
  };
  const ledger = new AccumulatingLedger(card, instance);

  const totals = new Map<string, CategoryOutcome>();
  let valueBeforeFeePaise = 0;
  let milestoneValuePaise = 0;
  let annualSpendPaise = 0;
  let worst: "high" | "medium" | "low" = "high";
  let hasUnresolved = false;

  for (let month = 1; month <= 12; month++) {
    for (const line of profile.lines) {
      if (line.monthlyPaise <= 0 || line.txnsPerMonth <= 0) continue;
      const each = Math.round(line.monthlyPaise / line.txnsPerMonth);
      if (each <= 0) continue;

      const bucket =
        totals.get(line.category) ??
        {
          label: line.label,
          category: line.category,
          annualSpendPaise: 0,
          annualValuePaise: 0,
          unresolvedLabels: [],
          cappedByLabels: [],
          excludedLabels: [],
        };

      for (let i = 0; i < line.txnsPerMonth; i++) {
        // Spread the month's transactions so daily caps and day-of-week rules
        // do not all land on the same date.
        const day = Math.min(28, 2 + Math.floor((i * 26) / Math.max(1, line.txnsPerMonth)));
        const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const txn: Transaction = {
          amountPaise: each,
          date,
          channel: line.channel,
          paymentMode: line.paymentMode,
          category: line.category,
          ...(line.mcc === undefined ? {} : { mcc: line.mcc }),
        };

        const result = evaluate(card, txn, { instance, ledger });
        ledger.record(result, date);

        // A milestone is awarded on whichever transaction happens to cross the
        // threshold, so charging it to that transaction's category would make an
        // ordinary category look extraordinary. It is reported on its own.
        const awarded = result.milestones.reduce(
          (n, m) => n + (m.awardedThisTransaction ? m.awardedValuePaise : 0),
          0,
        );
        valueBeforeFeePaise += result.netValuePaise;
        milestoneValuePaise += awarded;
        annualSpendPaise += each;
        bucket.annualSpendPaise += each;
        bucket.annualValuePaise += result.netValuePaise - awarded;

        if (CONFIDENCE_ORDER[result.confidence.level] > CONFIDENCE_ORDER[worst]) {
          worst = result.confidence.level;
        }
        if (result.unresolved.length > 0) hasUnresolved = true;
        collect(bucket.unresolvedLabels, result.unresolved.map((u) => u.label));
        collect(bucket.excludedLabels, result.exclusionsHit.map((e) => e.label));
        collect(
          bucket.cappedByLabels,
          result.capStatus.filter((c) => c.bindingOnThisTransaction).map((c) => c.label),
        );
      }

      totals.set(line.category, bucket);
    }
  }

  const feePaise = card.fees.annualPaise;
  const waiver = card.fees.annualFeeWaiverSpendPaise;
  const feeWaived = waiver !== null && annualSpendPaise >= waiver;
  const payable = feeWaived ? 0 : feePaise;
  const netPaise = valueBeforeFeePaise - payable;

  return {
    cardId: card.cardId,
    annualSpendPaise,
    valueBeforeFeePaise,
    milestoneValuePaise,
    feePaise: payable,
    feeWaived,
    netPaise,
    effectiveRateBps:
      annualSpendPaise === 0 ? 0 : Math.round((netPaise / annualSpendPaise) * 10_000),
    categories: [...totals.values()].sort((a, b) => b.annualValuePaise - a.annualValuePaise),
    confidenceLevel: worst,
    hasUnresolved,
  };
}

function collect(into: string[], labels: string[]): void {
  for (const l of labels) if (!into.includes(l)) into.push(l);
}
