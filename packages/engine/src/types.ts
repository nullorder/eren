import type {
  Category,
  Channel,
  Network,
  Paise,
  PaymentMode,
  Period,
  RewardUnits,
} from "./schema/primitives.js";

/** A purchase being evaluated. */
export interface Transaction {
  amountPaise: Paise;
  /** ISO civil date, YYYY-MM-DD. Selects the effective ruleset version. */
  date: string;
  channel: Channel;
  paymentMode: PaymentMode;
  /** The merchant's category code, when it is actually known. */
  mcc?: string | undefined;
  /** Canonical merchant or platform id, e.g. "smartbuy". */
  merchantId?: string | undefined;
  merchantName?: string | undefined;
  /** Overrides category inference when the caller already knows better. */
  category?: Category | undefined;
  /** Defaults to domestic. */
  settlement?: "domestic" | "foreign" | undefined;
}

/** One cardholder's copy of a card product. Carries the cardholder-anchored dates. */
export interface CardInstance {
  cardId: string;
  /** Which network this particular card runs on, when the product offers several. */
  network?: Network | undefined;
  /** Day of month the statement is generated, for statement-cycle periods. */
  statementDay?: number | undefined;
  /** ISO date the card was opened, for membership-year periods. */
  openedOn?: string | undefined;
  /**
   * Cardholder attributes that change the earn rate, e.g. "amazon-prime" or a
   * banking relationship tier. Omitted means unknown, which leaves any rule
   * that depends on one unresolved; an empty array positively asserts none.
   */
  traits?: readonly string[] | undefined;
}

/**
 * Accrued state for caps and milestones.
 *
 * The engine runs without one and says so rather than guessing: an untracked
 * cap is reported as untracked. Once real spend history exists to back this
 * interface, the same code path starts producing real numbers.
 */
export interface Ledger {
  /** Consumed amount in the cap's own basis, or undefined when untracked. */
  capConsumed(capId: string, periodKey: string): number | undefined;
  milestoneProgress(
    milestoneId: string,
    periodKey: string,
  ): MilestoneProgress | undefined;
  /** Adjustment value already claimed this period, in paise. */
  adjustmentConsumed(adjustmentId: string, periodKey: string): number | undefined;
}

export interface MilestoneProgress {
  spendPaise?: number | undefined;
  txnCount?: number | undefined;
  timesAwarded?: number | undefined;
}

export interface EvaluateOptions {
  instance?: CardInstance | undefined;
  ledger?: Ledger | undefined;
  /** Which redemption basis to value points at. Defaults to the card's own default. */
  valuationId?: string | undefined;
  /** MCC to category lookup, used when the caller supplies an MCC but no category. */
  mccCategories?: ReadonlyMap<string, Category> | undefined;
  /** GST applied to fees and surcharges. Defaults to 18%. */
  gstBps?: number | undefined;
  /** Reference date for staleness scoring. Defaults to the transaction date. */
  today?: string | undefined;
  /** Age at which a ruleset is called stale in the confidence report. */
  stalenessDays?: number | undefined;
}

export type MatchOutcome = "match" | "no-match" | "indeterminate";

export interface EarnLine {
  ruleId: string;
  label: string;
  stacking: "replace" | "add";
  /** Spend this rule earned on, after any spend-basis cap clamped it. */
  eligiblePaise: Paise;
  /** Units before caps. */
  grossUnits: RewardUnits;
  /** Units after caps. */
  units: RewardUnits;
  /** Unrounded units, exposed so rounding losses are visible rather than mysterious. */
  unitsExact: number;
  rupeeValuePaise: Paise;
  /** Caps that reduced this line. */
  cappedBy: string[];
}

export interface AdjustmentLine {
  adjustmentId: string;
  label: string;
  direction: "cost" | "saving";
  /** Always positive; `direction` carries the sign. */
  amountPaise: Paise;
  gstPaise: Paise;
  /** Signed contribution to net value: savings add, costs subtract. */
  netPaise: Paise;
  capped: boolean;
}

export interface CapStatusLine {
  capId: string;
  label: string;
  basis: "reward-units" | "spend";
  period: Period;
  periodKey: string | null;
  limit: number;
  /** Undefined when no ledger supplied a figure for this period. */
  consumed: number | null;
  remaining: number | null;
  /** False when the cap is known but its consumption is not being tracked. */
  tracked: boolean;
  /** Whether this evaluation was actually reduced by the cap. */
  bindingOnThisTransaction: boolean;
  overflow: "no-earn" | "base-rate";
}

export interface MilestoneLine {
  milestoneId: string;
  label: string;
  period: Period;
  periodKey: string | null;
  thresholdDescription: string;
  tracked: boolean;
  /** Progress toward the threshold in the threshold's own units. */
  progress: number | null;
  target: number;
  /** Set when this transaction is what crosses the threshold. */
  awardedThisTransaction: boolean;
  awardedValuePaise: Paise;
}

export interface ExclusionLine {
  exclusionId: string;
  label: string;
  effects: ReadonlyArray<"no-earn" | "base-rate-only" | "no-milestone-credit">;
  note: string | null;
}

/** A rule that could not be decided because the transaction lacked a field. */
export interface UnresolvedLine {
  kind: "earn-rule" | "exclusion" | "adjustment";
  id: string;
  label: string;
  /** Transaction fields that would have settled it, e.g. ["mcc"]. */
  missing: string[];
}

export type ConfidenceLevel = "high" | "medium" | "low";

export interface ConfidenceReason {
  code: string;
  message: string;
  impact: "none" | "minor" | "major";
}

export interface Confidence {
  level: ConfidenceLevel;
  /** 0-100. Presentation should lead with `level`; the score is for ranking ties. */
  score: number;
  reasons: ConfidenceReason[];
}

export interface AppliedValuation {
  id: string;
  label: string;
  paisePerUnit: number;
  basis: "contractual" | "observed" | "assumed";
}

export interface EvaluationResult {
  cardId: string;
  productName: string;
  issuer: string;
  ruleVersion: {
    effectiveFrom: string;
    effectiveTo: string | null;
    asOf: string;
    verification: "unverified" | "desk-checked" | "statement-verified";
  };

  /** Reward units earned on this transaction. */
  units: RewardUnits;
  unitLabel: string;
  /** Cashback cards count units in paise, so show `rupeeValuePaise`, not `units`. */
  rewardKind: "points" | "miles" | "cashback";
  /** Rupee value of those units at the applied valuation. */
  rupeeValuePaise: Paise;
  /** Reward value plus savings minus costs. This is the number to rank on. */
  netValuePaise: Paise;
  /** netValuePaise as a share of the transaction, in basis points. */
  effectiveRateBps: number;

  valuation: AppliedValuation;
  breakdown: EarnLine[];
  adjustments: AdjustmentLine[];
  capStatus: CapStatusLine[];
  milestones: MilestoneLine[];
  exclusionsHit: ExclusionLine[];
  unresolved: UnresolvedLine[];
  confidence: Confidence;
  warnings: string[];
}
