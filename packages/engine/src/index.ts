/**
 * Eren's rules engine. Pure TypeScript, no framework and no I/O: it takes a
 * validated ruleset and a transaction and returns a computed answer.
 */

export { evaluate } from "./core/evaluate.js";
export { rankWallet, type RankedResult, type WalletEntry } from "./core/rank.js";
export { CardRepository } from "./core/ruleset.js";

export { computeEarn, minimumEarningSpend, type EarnAmount } from "./core/earn.js";
export { describeNetValue, describeReward, formatRupees } from "./core/describe.js";
export { pickValuation, valueOfUnits } from "./core/valuation.js";
export { periodKey } from "./core/period.js";
export { normalize, matches, type NormalizedTransaction, type MatchResult } from "./core/match.js";
export {
  parseCivil,
  formatCivil,
  compareCivil,
  daysBetween,
  statementCycleEnd,
  membershipYearStart,
  type CivilDate,
} from "./core/civil.js";

export {
  parseCard,
  zCard,
  zEarnRule,
  zCap,
  zMilestone,
  zExclusion,
  zAdjustment,
  zValuation,
  zBenefit,
  type Card,
  type Cap,
  type EarnRule,
  type EarnSpec,
  type Milestone,
  type Exclusion,
  type Adjustment,
  type Valuation,
  type Benefit,
} from "./schema/card.js";

export {
  zConditions,
  ALWAYS,
  type Conditions,
} from "./schema/conditions.js";

export {
  zTransaction,
  zCardInstance,
  zMccCategories,
  toMccMap,
  type TransactionInput,
} from "./schema/transaction.js";

export {
  DEFAULT_GST_BPS,
  mccMatches,
  type Category,
  type Channel,
  type Network,
  type Paise,
  type PaymentMode,
  type Period,
  type RewardUnits,
} from "./schema/primitives.js";

export type {
  AdjustmentLine,
  AppliedValuation,
  CapStatusLine,
  CardInstance,
  Confidence,
  ConfidenceLevel,
  ConfidenceReason,
  EarnLine,
  EvaluateOptions,
  EvaluationResult,
  ExclusionLine,
  Ledger,
  MilestoneLine,
  MilestoneProgress,
  Transaction,
  UnresolvedLine,
} from "./types.js";
