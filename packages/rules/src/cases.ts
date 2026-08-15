import { zCardInstance, zTransaction } from "@eren/engine";
import type { Ledger, MilestoneProgress } from "@eren/engine";
import { z } from "zod";

/**
 * A transaction and what this card is supposed to pay on it. Engine tests prove
 * the engine computes what the rules say; these prove the rules say what the
 * issuer says.
 *
 * `basis` records why the expectation is believed, and the publish gate reads
 * it: `engine-behaviour` is not evidence.
 */
export const zCase = z
  .object({
    id: z.string().min(1),
    description: z.string().min(1),
    basis: z.enum(["issuer-terms", "statement", "engine-behaviour"]),
    /** A T&C URL and clause, or a reference to the statement it was read from. */
    source: z.string().min(1).optional(),
    transaction: zTransaction,
    instance: zCardInstance.optional(),
    valuationId: z.string().optional(),
    today: z.string().optional(),
    ledger: z
      .object({
        caps: z
          .array(
            z
              .object({ capId: z.string(), periodKey: z.string(), consumed: z.number() })
              .strict(),
          )
          .default([]),
        milestones: z
          .array(
            z
              .object({
                milestoneId: z.string(),
                periodKey: z.string(),
                spendPaise: z.number().optional(),
                txnCount: z.number().optional(),
                timesAwarded: z.number().optional(),
              })
              .strict(),
          )
          .default([]),
        adjustments: z
          .array(
            z
              .object({ adjustmentId: z.string(), periodKey: z.string(), consumed: z.number() })
              .strict(),
          )
          .default([]),
      })
      .strict()
      .optional(),
    /** Only the stated fields are asserted, so a case can pin one thing. */
    expect: z
      .object({
        units: z.number().optional(),
        rupeeValuePaise: z.number().optional(),
        netValuePaise: z.number().optional(),
        effectiveRateBps: z.number().optional(),
        appliedRuleIds: z.array(z.string()).optional(),
        exclusionIds: z.array(z.string()).optional(),
        /** Rules the engine could not decide from the details given. */
        unresolvedIds: z.array(z.string()).optional(),
        cappedBy: z.array(z.string()).optional(),
        confidenceLevel: z.enum(["high", "medium", "low"]).optional(),
        adjustmentNetPaise: z.number().optional(),
      })
      .strict(),
  })
  .strict();

export type VerificationCase = z.infer<typeof zCase>;

export const zCaseFile = z
  .object({
    cardId: z.string().min(1),
    /** The ruleset version these cases were written against. */
    effectiveFrom: z.string(),
    cases: z.array(zCase).nonempty(),
  })
  .strict();

export type CaseFile = z.infer<typeof zCaseFile>;

/**
 * The cases written against one specific version of a card.
 *
 * A card with several effective-dated versions has several case files, and
 * each one names the version it targets. Matching on `cardId` alone would hand
 * a version someone else's cases — which reads as verified while proving
 * nothing about the rules actually being evaluated.
 */
export function casesForVersion(
  caseFiles: ReadonlyArray<{ file: CaseFile }>,
  card: { cardId: string; effectiveFrom: string },
): VerificationCase[] {
  return caseFiles
    .filter((c) => c.file.cardId === card.cardId && c.file.effectiveFrom === card.effectiveFrom)
    .flatMap((c) => c.file.cases);
}

/**
 * Case files that target the same card version as another file. Two files
 * claiming one version means the gate's view depends on load order.
 */
export function duplicateCaseTargets(
  caseFiles: ReadonlyArray<{ file: CaseFile; path: string }>,
): Array<{ target: string; paths: string[] }> {
  const byTarget = new Map<string, string[]>();
  for (const { file, path } of caseFiles) {
    const key = `${file.cardId}@${file.effectiveFrom}`;
    byTarget.set(key, [...(byTarget.get(key) ?? []), path]);
  }
  return [...byTarget]
    .filter(([, paths]) => paths.length > 1)
    .map(([target, paths]) => ({ target, paths }));
}

/** Builds a ledger from a case file's declared starting state. */
export function ledgerFor(spec: VerificationCase["ledger"]): Ledger | undefined {
  if (!spec) return undefined;
  const caps = new Map<string, number>();
  const milestones = new Map<string, MilestoneProgress>();
  const adjustments = new Map<string, number>();

  for (const c of spec.caps) caps.set(`${c.capId}|${c.periodKey}`, c.consumed);
  for (const m of spec.milestones) {
    milestones.set(`${m.milestoneId}|${m.periodKey}`, {
      spendPaise: m.spendPaise,
      txnCount: m.txnCount,
      timesAwarded: m.timesAwarded,
    });
  }
  for (const a of spec.adjustments) adjustments.set(`${a.adjustmentId}|${a.periodKey}`, a.consumed);

  return {
    capConsumed: (capId, periodKey) => caps.get(`${capId}|${periodKey}`),
    milestoneProgress: (milestoneId, periodKey) => milestones.get(`${milestoneId}|${periodKey}`),
    adjustmentConsumed: (adjustmentId, periodKey) =>
      adjustments.get(`${adjustmentId}|${periodKey}`),
  };
}
