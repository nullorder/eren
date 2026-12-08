import { daysBetween, parseCivil, type Card } from "@nullorder/eren";
import type { VerificationCase } from "./cases.js";

export interface PublishIssue {
  cardId: string;
  severity: "blocking" | "warning";
  code: string;
  message: string;
}

/** A ruleset older than this is suspect; older than the hard limit, unusable. */
export const STALE_AFTER_DAYS = 120;
export const UNUSABLE_AFTER_DAYS = 365;

/**
 * The gate between the repository and anything user-facing. Code rather than a
 * convention, so unverified data cannot ship because someone was in a hurry.
 */
export function publishIssues(
  card: Card,
  cases: readonly VerificationCase[],
  today: string,
): PublishIssue[] {
  const issues: PublishIssue[] = [];
  const add = (severity: PublishIssue["severity"], code: string, message: string) =>
    issues.push({ cardId: card.cardId, severity, code, message });

  if (card.provenance.verification === "unverified") {
    add(
      "blocking",
      "unverified",
      "Terms have not been checked against the issuer. Read the current T&C, cite it in provenance.sources, and set verification to desk-checked.",
    );
  }

  if (card.provenance.openQuestions.length > 0) {
    add(
      "blocking",
      "open-questions",
      `Known gaps in this ruleset: ${card.provenance.openQuestions.join(" ")}`,
    );
  }

  if (card.provenance.sources.length === 0) {
    add(
      "blocking",
      "no-sources",
      "No source is cited, so nothing here can be audited or re-checked when the terms change.",
    );
  }

  const evidenced = cases.filter((c) => c.basis === "issuer-terms" || c.basis === "statement");
  if (evidenced.length === 0) {
    add(
      "blocking",
      "no-evidenced-cases",
      "Every known-good case only restates the engine's arithmetic. At least one case must be tied to the issuer's own terms or to a real statement.",
    );
  }

  const missingSource = evidenced.filter((c) => c.source === undefined).map((c) => c.id);
  if (missingSource.length > 0) {
    add(
      "blocking",
      "case-without-source",
      `Cases claiming issuer evidence but citing none: ${missingSource.join(", ")}.`,
    );
  }

  const age = daysBetween(parseCivil(card.asOf), parseCivil(today));
  if (age > UNUSABLE_AFTER_DAYS) {
    add(
      "blocking",
      "ruleset-unusable",
      `Terms were last checked ${age} days ago. Re-check before publishing.`,
    );
  } else if (age > STALE_AFTER_DAYS) {
    add("warning", "ruleset-stale", `Terms were last checked ${age} days ago.`);
  }

  if (card.provenance.verification === "desk-checked") {
    add(
      "warning",
      "not-statement-verified",
      "Terms were read from published documents but never confirmed against a real statement.",
    );
  }

  if (card.effectiveTo !== null && card.effectiveTo < today) {
    add(
      "warning",
      "version-expired",
      `This version ended on ${card.effectiveTo}; a successor version should exist.`,
    );
  }

  return issues;
}

export function isPublishable(issues: readonly PublishIssue[]): boolean {
  return !issues.some((i) => i.severity === "blocking");
}
