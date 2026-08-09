import type { Card, EarnRule, Milestone } from "../schema/card.js";
import { DEFAULT_GST_BPS } from "../schema/primitives.js";
import type {
  EarnLine,
  EvaluateOptions,
  EvaluationResult,
  ExclusionLine,
  MilestoneLine,
  Transaction,
  UnresolvedLine,
} from "../types.js";
import { applyAdjustments } from "./adjustments.js";
import { CapBook, type CapRuntime } from "./caps.js";
import { daysBetween, parseCivil } from "./civil.js";
import { scoreConfidence } from "./confidence.js";
import { computeEarn } from "./earn.js";
import { matches, normalize, type NormalizedTransaction } from "./match.js";
import { periodKey } from "./period.js";
import { pickValuation, toApplied, valueOfUnits } from "./valuation.js";

/** Age at which a ruleset is flagged as possibly stale. */
const DEFAULT_STALENESS_DAYS = 120;

/**
 * The single answer-producing function in Eren. Every rupee figure comes from
 * here; callers upstream may only supply the transaction that goes in.
 */
export function evaluate(
  card: Card,
  transaction: Transaction,
  options: EvaluateOptions = {},
): EvaluationResult {
  const gstBps = options.gstBps ?? DEFAULT_GST_BPS;
  const stalenessDays = options.stalenessDays ?? DEFAULT_STALENESS_DAYS;

  const t = normalize({
    transaction,
    cardNetworks: card.networks,
    instanceNetwork: options.instance?.network,
    instanceTraits: options.instance?.traits,
    mccCategories: options.mccCategories,
  });

  const warnings: string[] = [];
  const unresolved: UnresolvedLine[] = [];

  const versionMismatch =
    t.isoDate < card.effectiveFrom ||
    (card.effectiveTo !== null && t.isoDate > card.effectiveTo);
  if (versionMismatch) {
    warnings.push(
      `Transaction dated ${t.isoDate} falls outside this ruleset version (effective ${card.effectiveFrom} to ${card.effectiveTo ?? "present"}).`,
    );
  }

  const { exclusionsHit, noEarn, baseRateOnly, noMilestoneCredit } = applyExclusions(
    card,
    t,
    unresolved,
  );

  const baseRule = card.earnRules.find((r) => r.id === card.baseRuleId);
  if (!baseRule) {
    // The schema forbids this; the guard keeps a hand-built Card honest.
    throw new Error(`card "${card.cardId}" has no earn rule matching baseRuleId`);
  }

  const capBook = new CapBook(card.caps, t.date, options.instance, options.ledger);
  const valuation = pickValuation(card, options.valuationId);

  const selected = selectRules(card, t, baseRule, { noEarn, baseRateOnly }, unresolved);
  const breakdown = computeLines(selected, baseRule, t, capBook, valuation.paisePerUnit, warnings);

  const totalUnits = breakdown.reduce((sum, line) => sum + line.units, 0);

  const milestones = computeMilestones(
    card,
    t,
    options,
    valuation.paisePerUnit,
    noMilestoneCredit,
    selected,
  );
  const milestoneValue = milestones.reduce((sum, m) => sum + m.awardedValuePaise, 0);

  const adjustments = applyAdjustments(card, t, options.instance, options.ledger, gstBps);
  unresolved.push(...adjustments.unresolved);
  const adjustmentValue = adjustments.lines.reduce((sum, a) => sum + a.netPaise, 0);

  // Valued from the unit total rather than by summing per-line rupee figures,
  // so that rounding happens exactly once.
  const rupeeValuePaise = valueOfUnits(totalUnits, valuation);
  const netValuePaise = rupeeValuePaise + milestoneValue + adjustmentValue;

  if (capBook.hasUntracked()) {
    warnings.push(
      "Reward caps on this card are not being tracked, so this figure assumes the cap has not been reached.",
    );
  }

  const today = options.today ?? t.isoDate;
  const ruleAgeDays = daysBetween(parseCivil(card.asOf), parseCivil(today));

  const confidence = scoreConfidence({
    verification: card.provenance.verification,
    ruleAgeDays,
    stalenessDays,
    categorySource: t.categorySource,
    mccProvided: t.mcc !== null,
    unresolvedCount: unresolved.length,
    anyRuleMatched: breakdown.length > 0,
    capsUntracked: capBook.hasUntracked(),
    valuationBasis: valuation.basis,
    versionMismatch,
  });

  if (breakdown.length === 0 && !noEarn) {
    warnings.push("No earn rule matched this transaction.");
  }

  return {
    cardId: card.cardId,
    productName: card.productName,
    issuer: card.issuer,
    ruleVersion: {
      effectiveFrom: card.effectiveFrom,
      effectiveTo: card.effectiveTo,
      asOf: card.asOf,
      verification: card.provenance.verification,
    },
    units: totalUnits,
    unitLabel: card.rewardCurrency.displayName,
    rewardKind: card.rewardCurrency.kind,
    rupeeValuePaise,
    netValuePaise,
    effectiveRateBps:
      t.amountPaise > 0 ? Math.round((netValuePaise * 10_000) / t.amountPaise) : 0,
    valuation: toApplied(valuation),
    breakdown,
    adjustments: adjustments.lines,
    capStatus: capBook.status(),
    milestones,
    exclusionsHit,
    unresolved,
    confidence,
    warnings,
  };
}

function applyExclusions(
  card: Card,
  t: NormalizedTransaction,
  unresolved: UnresolvedLine[],
): {
  exclusionsHit: ExclusionLine[];
  noEarn: boolean;
  baseRateOnly: boolean;
  noMilestoneCredit: boolean;
} {
  const exclusionsHit: ExclusionLine[] = [];
  let noEarn = false;
  let baseRateOnly = false;
  let noMilestoneCredit = false;

  for (const ex of card.exclusions) {
    const m = matches(ex.when, t);
    if (m.outcome === "no-match") continue;
    if (m.outcome === "indeterminate") {
      unresolved.push({ kind: "exclusion", id: ex.id, label: ex.label, missing: m.missing });
      continue;
    }
    exclusionsHit.push({
      exclusionId: ex.id,
      label: ex.label,
      effects: ex.effects,
      note: ex.note ?? null,
    });
    for (const effect of ex.effects) {
      if (effect === "no-earn") noEarn = true;
      if (effect === "base-rate-only") baseRateOnly = true;
      if (effect === "no-milestone-credit") noMilestoneCredit = true;
    }
  }

  return { exclusionsHit, noEarn, baseRateOnly, noMilestoneCredit };
}

/**
 * Picks the rules that apply: exactly one `replace` rule wins, and any `add`
 * rules stack on top of it.
 */
function selectRules(
  card: Card,
  t: NormalizedTransaction,
  baseRule: EarnRule,
  flags: { noEarn: boolean; baseRateOnly: boolean },
  unresolved: UnresolvedLine[],
): EarnRule[] {
  const candidates: EarnRule[] = [];
  for (const rule of card.earnRules) {
    const m = matches(rule.when, t);
    if (m.outcome === "no-match") continue;
    if (m.outcome === "indeterminate") {
      unresolved.push({ kind: "earn-rule", id: rule.id, label: rule.label, missing: m.missing });
      continue;
    }
    candidates.push(rule);
  }

  if (flags.noEarn) return [];

  const pool = flags.baseRateOnly ? candidates.filter((r) => r.id === baseRule.id) : candidates;

  const replacements = pool.filter((r) => r.stacking === "replace");
  const winner = pickWinner(replacements, t, baseRule);

  const additions = flags.baseRateOnly
    ? []
    : pool
        .filter((r) => r.stacking === "add")
        .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));

  return winner ? [winner, ...additions] : additions;
}

/**
 * Highest priority wins. Ties break on which rule actually pays more, then on
 * id, so the same inputs always produce the same answer.
 */
function pickWinner(
  rules: readonly EarnRule[],
  t: NormalizedTransaction,
  baseRule: EarnRule,
): EarnRule | undefined {
  let best: EarnRule | undefined;
  let bestUnits = -1;
  for (const rule of rules) {
    const units = computeEarn(rule.earn, t.amountPaise, baseRule.earn).unitsExact;
    if (best === undefined) {
      best = rule;
      bestUnits = units;
      continue;
    }
    if (
      rule.priority > best.priority ||
      (rule.priority === best.priority && units > bestUnits) ||
      (rule.priority === best.priority && units === bestUnits && rule.id < best.id)
    ) {
      best = rule;
      bestUnits = units;
    }
  }
  return best;
}

function computeLines(
  selected: readonly EarnRule[],
  baseRule: EarnRule,
  t: NormalizedTransaction,
  capBook: CapBook,
  paisePerUnit: number,
  warnings: string[],
): EarnLine[] {
  const lines: EarnLine[] = [];

  for (const rule of selected) {
    const ruleCaps = capBook.forRule(rule);

    const spendAlloc = capBook.allocate(ruleCaps, "spend", t.amountPaise);
    const eligible = spendAlloc.allowed;

    const gross = computeEarn(rule.earn, eligible, baseRule.earn);
    const unitAlloc = capBook.allocate(ruleCaps, "reward-units", gross.units);
    const units = unitAlloc.allowed;

    const cappedBy = [...spendAlloc.clampedBy, ...unitAlloc.clampedBy];

    lines.push({
      ruleId: rule.id,
      label: rule.label,
      stacking: rule.stacking,
      eligiblePaise: eligible,
      grossUnits: gross.units,
      units,
      unitsExact: gross.unitsExact,
      rupeeValuePaise: Math.round(units * paisePerUnit),
      cappedBy,
    });

    const overflowSpend = overflowSpendFor(t.amountPaise, eligible, gross.units, units, {
      spend: spendAlloc.overflow,
      units: unitAlloc.overflow,
    });

    if (overflowSpend <= 0) continue;

    if (rule.id === baseRule.id) {
      warnings.push(
        `A cap on the base rule "${rule.id}" declares base-rate overflow, which cannot apply to the base rule itself; the excess earns nothing.`,
      );
      continue;
    }

    // The excess must not be re-clamped by the cap that produced it.
    const exclude = new Set(cappedBy);
    const baseCaps = capBook.forRule(baseRule).filter((rt: CapRuntime) => !exclude.has(rt.cap.id));

    const baseSpendAlloc = capBook.allocate(baseCaps, "spend", overflowSpend);
    const baseGross = computeEarn(baseRule.earn, baseSpendAlloc.allowed, baseRule.earn);
    const baseUnitAlloc = capBook.allocate(baseCaps, "reward-units", baseGross.units);

    if (baseGross.units === 0 && baseUnitAlloc.allowed === 0) continue;

    lines.push({
      ruleId: baseRule.id,
      label: `${baseRule.label} — on spend beyond the ${rule.label} cap`,
      stacking: "add",
      eligiblePaise: baseSpendAlloc.allowed,
      grossUnits: baseGross.units,
      units: baseUnitAlloc.allowed,
      unitsExact: baseGross.unitsExact,
      rupeeValuePaise: Math.round(baseUnitAlloc.allowed * paisePerUnit),
      cappedBy: [...baseSpendAlloc.clampedBy, ...baseUnitAlloc.clampedBy],
    });
  }

  return lines;
}

/**
 * Spend that spilled past the caps and may fall back to base. A units-basis cap
 * is inverted linearly: the share of units lost is the share of spend that
 * overflowed.
 */
function overflowSpendFor(
  amountPaise: number,
  eligiblePaise: number,
  grossUnits: number,
  cappedUnits: number,
  overflow: { spend: "no-earn" | "base-rate" | null; units: "no-earn" | "base-rate" | null },
): number {
  let total = 0;
  if (overflow.spend === "base-rate") {
    total += amountPaise - eligiblePaise;
  }
  if (overflow.units === "base-rate" && grossUnits > 0) {
    total += Math.floor((eligiblePaise * (grossUnits - cappedUnits)) / grossUnits);
  }
  return total;
}

function computeMilestones(
  card: Card,
  t: NormalizedTransaction,
  options: EvaluateOptions,
  paisePerUnit: number,
  noMilestoneCredit: boolean,
  selected: readonly EarnRule[],
): MilestoneLine[] {
  const eligibleSpendCounts =
    !noMilestoneCredit && (selected.length === 0 || selected.some((r) => r.countsTowardMilestones));

  return card.milestones.map((ms) => {
    const key = periodKey(ms.period, t.date, options.instance);
    const target = ms.threshold.kind === "spend" ? ms.threshold.paise : ms.threshold.count;
    const progressRecord =
      options.ledger && key !== null ? options.ledger.milestoneProgress(ms.id, key) : undefined;

    const contribution = contributionOf(ms, t, eligibleSpendCounts);

    if (!progressRecord) {
      return {
        milestoneId: ms.id,
        label: ms.label,
        period: ms.period,
        periodKey: key,
        thresholdDescription: describeThreshold(ms),
        tracked: false,
        progress: null,
        target,
        awardedThisTransaction: false,
        awardedValuePaise: 0,
      };
    }

    const before =
      ms.threshold.kind === "spend"
        ? (progressRecord.spendPaise ?? 0)
        : (progressRecord.txnCount ?? 0);
    const after = before + contribution;
    const alreadyAwarded = progressRecord.timesAwarded ?? 0;
    const crosses = before < target && after >= target;
    const awarded = crosses && (ms.repeatable || alreadyAwarded === 0);

    return {
      milestoneId: ms.id,
      label: ms.label,
      period: ms.period,
      periodKey: key,
      thresholdDescription: describeThreshold(ms),
      tracked: true,
      progress: after,
      target,
      awardedThisTransaction: awarded,
      awardedValuePaise: awarded ? milestoneValuePaise(ms, paisePerUnit) : 0,
    };
  });
}

function contributionOf(
  ms: Milestone,
  t: NormalizedTransaction,
  eligibleSpendCounts: boolean,
): number {
  if (!eligibleSpendCounts) return 0;
  if (matches(ms.when, t).outcome !== "match") return 0;
  if (ms.threshold.kind === "spend") return t.amountPaise;
  const min = ms.threshold.minTxnPaise ?? 0;
  return t.amountPaise >= min ? 1 : 0;
}

function milestoneValuePaise(ms: Milestone, paisePerUnit: number): number {
  switch (ms.reward.kind) {
    case "reward-units":
      return Math.round(ms.reward.units * paisePerUnit);
    case "voucher":
    case "fee-waiver":
      return ms.reward.valuePaise;
  }
}

function describeThreshold(ms: Milestone): string {
  if (ms.threshold.kind === "spend") {
    return `₹${(ms.threshold.paise / 100).toLocaleString("en-IN")} spend per ${ms.period}`;
  }
  const min = ms.threshold.minTxnPaise;
  const qualifier = min !== undefined ? ` of ₹${(min / 100).toLocaleString("en-IN")}+` : "";
  return `${ms.threshold.count} transactions${qualifier} per ${ms.period}`;
}
