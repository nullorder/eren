import type { Confidence, ConfidenceReason } from "../types.js";

export interface ConfidenceSignals {
  verification: "unverified" | "desk-checked" | "statement-verified";
  /** Age of the ruleset in days, or null when it cannot be computed. */
  ruleAgeDays: number | null;
  stalenessDays: number;
  categorySource: "explicit" | "mcc" | "unknown";
  mccProvided: boolean;
  unresolvedCount: number;
  anyRuleMatched: boolean;
  capsUntracked: boolean;
  valuationBasis: "contractual" | "observed" | "assumed";
  versionMismatch: boolean;
}

/**
 * Scores how much the rupee figure should be trusted, so that a number resting
 * on an unstated assumption is distinguishable from one that is not.
 */
export function scoreConfidence(s: ConfidenceSignals): Confidence {
  const reasons: ConfidenceReason[] = [];
  let score = 100;

  const deduct = (
    points: number,
    code: string,
    message: string,
    impact: ConfidenceReason["impact"],
  ) => {
    score -= points;
    reasons.push({ code, message, impact });
  };

  if (s.versionMismatch) {
    deduct(
      35,
      "version-mismatch",
      "The transaction date falls outside this ruleset version's effective window.",
      "major",
    );
  }

  if (!s.anyRuleMatched) {
    deduct(
      25,
      "no-rule-matched",
      "No earn rule matched this transaction, so it is shown as earning nothing.",
      "major",
    );
  }

  switch (s.verification) {
    case "unverified":
      deduct(
        30,
        "rules-unverified",
        "This card's terms have not been checked against the issuer yet.",
        "major",
      );
      break;
    case "desk-checked":
      deduct(
        8,
        "rules-desk-checked",
        "Terms were read from published documents but not confirmed against a statement.",
        "minor",
      );
      break;
    case "statement-verified":
      break;
  }

  if (s.ruleAgeDays !== null && s.ruleAgeDays > s.stalenessDays) {
    deduct(
      20,
      "rules-stale",
      `Terms were last checked ${s.ruleAgeDays} days ago and may have changed.`,
      "major",
    );
  }

  if (s.unresolvedCount > 0) {
    deduct(
      20,
      "unresolved-rules",
      `${s.unresolvedCount} rule(s) could not be decided from the details given.`,
      "major",
    );
  }

  if (s.categorySource === "mcc") {
    deduct(
      5,
      "category-inferred",
      "Spend category was inferred from the merchant category code.",
      "minor",
    );
  } else if (s.categorySource === "unknown" && !s.mccProvided) {
    deduct(
      12,
      "category-unknown",
      "Neither a category nor a merchant category code was supplied.",
      "major",
    );
  }

  if (!s.mccProvided) {
    deduct(
      5,
      "mcc-absent",
      "The merchant's actual category code is not known; acquirers can differ from what a merchant appears to be.",
      "minor",
    );
  }

  if (s.capsUntracked) {
    deduct(
      10,
      "caps-untracked",
      "Reward caps apply but spend so far this period is not being tracked.",
      "minor",
    );
  }

  if (s.valuationBasis === "assumed") {
    deduct(10, "valuation-assumed", "Point value is an assumption, not a published rate.", "minor");
  } else if (s.valuationBasis === "observed") {
    deduct(4, "valuation-observed", "Point value is based on observed redemptions.", "minor");
  }

  score = Math.max(0, Math.min(100, score));
  const level: Confidence["level"] = score >= 80 ? "high" : score >= 55 ? "medium" : "low";
  return { level, score, reasons };
}
