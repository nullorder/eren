import { z } from "zod";
import { zConditions } from "./conditions.js";
import {
  zBps,
  zIsoDate,
  zNetwork,
  zNonNegPaise,
  zPeriod,
  zUnits,
} from "./primitives.js";

const zId = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "ids are lowercase-kebab");

/**
 * How a rule turns spend into reward units. The three shapes mirror the three
 * ways issuers write their terms, so "10X" stays a multiple of the base rate
 * and a base-rate change remains a one-line edit.
 */
export const zEarnSpec = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("per-block"),
      /** Units granted per completed block of spend. */
      units: zUnits,
      /** The size of one block, e.g. 15000 for "per ₹150". */
      perPaise: z.number().int().min(1),
      /** `floor-blocks` is why ₹149 on a "per ₹150" card earns nothing. */
      rounding: z.enum(["floor-blocks", "nearest-block", "proportional"]),
    })
    .strict(),
  z
    .object({
      kind: z.literal("rate"),
      /** Percentage of spend, in basis points. 5% cashback is 500. */
      rateBps: zBps,
      /**
       * `nearest-rupee` rounds the award itself to whole rupees per
       * transaction, which some cashback issuers do explicitly: 1.5% of
       * Rs.1,150 credits Rs.17, not Rs.17.25.
       */
      rounding: z.enum(["floor", "nearest", "nearest-rupee"]),
    })
    .strict(),
  z
    .object({
      kind: z.literal("multiple-of-base"),
      /** 100_000 bps = 10x the base rule. */
      factorBps: z.number().int().min(0),
    })
    .strict(),
]);
export type EarnSpec = z.infer<typeof zEarnSpec>;

export const zEarnRule = z
  .object({
    id: zId,
    label: z.string().min(1),
    when: zConditions,
    /**
     * `replace` rules compete and only the winner applies, since "10X" means
     * ten times the base rather than base plus ten times. `add` rules stack on
     * top, for terms written as "an additional 5X".
     */
    stacking: z.enum(["replace", "add"]),
    priority: z.number().int(),
    earn: zEarnSpec,
    capIds: z.array(zId).default([]),
    countsTowardMilestones: z.boolean().default(true),
  })
  .strict();
export type EarnRule = z.infer<typeof zEarnRule>;

const zCapCommon = {
  id: zId,
  label: z.string().min(1),
  period: zPeriod,
  /** `"card"` constrains every rule; otherwise the listed rules share the cap. */
  appliesTo: z.union([z.literal("card"), z.array(zId).nonempty()]),
  /**
   * What happens to spend past the cap. Most accelerators drop to the base
   * rate, and marking those `no-earn` understates the card.
   */
  overflow: z.enum(["no-earn", "base-rate"]),
};

export const zCap = z.discriminatedUnion("basis", [
  z.object({ ...zCapCommon, basis: z.literal("reward-units"), limitUnits: zUnits }).strict(),
  z.object({ ...zCapCommon, basis: z.literal("spend"), limitPaise: zNonNegPaise }).strict(),
]);
export type Cap = z.infer<typeof zCap>;

export const zMilestone = z
  .object({
    id: zId,
    label: z.string().min(1),
    period: zPeriod,
    /** Whether the bonus can be earned more than once within one period. */
    repeatable: z.boolean().default(false),
    /** Restricts which spend counts toward the threshold. */
    when: zConditions.default({}),
    threshold: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("spend"), paise: zNonNegPaise }).strict(),
      z
        .object({
          kind: z.literal("transaction-count"),
          count: z.number().int().min(1),
          minTxnPaise: zNonNegPaise.optional(),
        })
        .strict(),
    ]),
    reward: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("reward-units"), units: zUnits }).strict(),
      z
        .object({ kind: z.literal("voucher"), valuePaise: zNonNegPaise, description: z.string() })
        .strict(),
      z.object({ kind: z.literal("fee-waiver"), valuePaise: zNonNegPaise }).strict(),
    ]),
  })
  .strict();
export type Milestone = z.infer<typeof zMilestone>;

/**
 * What holding the card gets you besides rewards. Counted, never valued: a
 * lounge visit is worth whatever you would otherwise have paid, which the
 * engine cannot know, so a benefit never enters `netValuePaise`.
 */
export const zBenefit = z
  .object({
    id: zId,
    kind: z.enum([
      "airport-lounge",
      "railway-lounge",
      "insurance",
      "membership",
      "dining",
      "movies",
      "golf",
      "concierge",
      "hotel",
      "travel",
      "shopping",
      "fuel",
      "voucher",
      "other",
    ]),
    label: z.string().min(1),
    /** A short name for a list or a heading; `label` stays the issuer's full sentence. */
    title: z.string().min(1).optional(),
    scope: z.enum(["domestic", "international", "any"]).default("any"),
    /** Given once, typically on joining, rather than every period it is earned. */
    once: z.boolean().default(false),
    /** The issuer's own figure for what it is worth, when it states one. */
    valuePaise: zNonNegPaise.optional(),
    /**
     * What the cardholder must do beyond holding the card and meeting any
     * spend: `claim` it each time it is earned, `enrol` once (register,
     * activate, apply for a membership), or `book-through` the issuer's own
     * portal or app. Absent when it applies by itself.
     */
    action: z
      .object({ kind: z.enum(["claim", "enrol", "book-through"]), how: z.string().min(1) })
      .strict()
      .optional(),
    /** Uses per period. Absent when the issuer sets no count. */
    allowance: z
      .object({ count: z.number().int().min(1), period: zPeriod })
      .strict()
      .optional(),
    /**
     * Spend that earns the benefit. `previous` is the common lounge rule:
     * this quarter's visits depend on last quarter's spend.
     */
    unlock: z
      .object({
        spendPaise: zNonNegPaise,
        period: zPeriod,
        window: z.enum(["previous", "current"]),
        /** A welcome offer's clock: the spend must land within this many days of the card being opened. */
        withinDaysOfOpening: z.number().int().min(1).optional(),
      })
      .strict()
      .optional(),
    note: z.string().optional(),
  })
  .strict();
export type Benefit = z.infer<typeof zBenefit>;

/** Reported on every result, including when they don't fire. */
export const zExclusion = z
  .object({
    id: zId,
    label: z.string().min(1),
    when: zConditions,
    effects: z
      .array(z.enum(["no-earn", "base-rate-only", "no-milestone-credit"]))
      .nonempty(),
    note: z.string().optional(),
  })
  .strict();
export type Exclusion = z.infer<typeof zExclusion>;

/**
 * Costs and savings that sit outside the reward currency but change the rupee
 * answer — a fuel surcharge waiver, a rent-payment fee, a forex markup.
 */
export const zAdjustment = z
  .object({
    id: zId,
    label: z.string().min(1),
    direction: z.enum(["cost", "saving"]),
    when: zConditions,
    calc: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("percent"), rateBps: zBps }).strict(),
      z.object({ kind: z.literal("fixed"), paise: zNonNegPaise }).strict(),
    ]),
    /** Transaction-size gate, e.g. a fuel waiver valid from ₹400 to ₹5,000. */
    minTxnPaise: zNonNegPaise.optional(),
    maxTxnPaise: zNonNegPaise.optional(),
    /** Per-transaction ceiling on the adjustment itself. */
    perTxnCapPaise: zNonNegPaise.optional(),
    periodCap: z
      .object({ limitPaise: zNonNegPaise, period: zPeriod })
      .strict()
      .optional(),
    /** Fees and surcharges attract GST; the engine grosses these up. */
    gstApplicable: z.boolean().default(false),
  })
  .strict();
export type Adjustment = z.infer<typeof zAdjustment>;

/**
 * What a reward unit is worth in rupees. Redemption value is a judgement rather
 * than a contract, so each valuation carries its basis and a card can hold
 * several — points are not worth the same on flights as in statement credit.
 */
export const zValuation = z
  .object({
    id: zId,
    label: z.string().min(1),
    /** Rupee-paise per reward unit. May be fractional; this is an estimate. */
    paisePerUnit: z.number().min(0),
    basis: z.enum(["contractual", "observed", "assumed"]),
    note: z.string().optional(),
  })
  .strict();
export type Valuation = z.infer<typeof zValuation>;

export const zRewardCurrency = z
  .object({
    kind: z.enum(["points", "miles", "cashback"]),
    unit: z.string().min(1),
    displayName: z.string().min(1),
    valuations: z.array(zValuation).nonempty(),
    defaultValuationId: zId,
  })
  .strict();

export const zProvenance = z
  .object({
    sources: z
      .array(
        z
          .object({
            url: z.string().url(),
            title: z.string().min(1),
            retrievedAt: zIsoDate,
          })
          .strict(),
      )
      .default([]),
    /** How the data earned its confidence. `unverified` cannot be published. */
    verification: z.enum(["unverified", "desk-checked", "statement-verified"]),
    verifiedBy: z.string().optional(),
    notes: z.string().optional(),
    /**
     * Material facts known to be missing or unresolved. Partly-verified data is
     * its own state: a card whose rates are confirmed but whose exclusion list
     * could not be retrieved will overstate itself, so anything listed here
     * blocks publication until it is answered.
     */
    openQuestions: z.array(z.string().min(1)).default([]),
  })
  .strict();

export const zFees = z
  .object({
    joiningPaise: zNonNegPaise,
    annualPaise: zNonNegPaise,
    /** Spend that waives the annual fee, or null if it cannot be waived. */
    annualFeeWaiverSpendPaise: zNonNegPaise.nullable(),
    /**
     * Required, since a forgotten markup silently overstates every
     * international transaction. The engine synthesises the adjustment from it.
     */
    forexMarkupBps: zBps,
  })
  .strict();

export const zCard = z
  .object({
    schemaVersion: z.literal(1),
    cardId: zId,
    issuer: z.string().min(1),
    productName: z.string().min(1),
    networks: z.array(zNetwork).nonempty(),
    status: z.enum(["active", "closed-to-new-applicants", "discontinued"]),

    /** Effective dating. One file is one immutable version of one card. */
    effectiveFrom: zIsoDate,
    effectiveTo: zIsoDate.nullable(),
    /** When the terms were last checked against the issuer. Shown to users. */
    asOf: zIsoDate,

    provenance: zProvenance,
    fees: zFees,
    rewardCurrency: zRewardCurrency,

    /** The rule that "multiple-of-base" and `base-rate` overflow resolve to. */
    baseRuleId: zId,
    earnRules: z.array(zEarnRule).nonempty(),
    caps: z.array(zCap).default([]),
    milestones: z.array(zMilestone).default([]),
    exclusions: z.array(zExclusion).default([]),
    adjustments: z.array(zAdjustment).default([]),
    benefits: z.array(zBenefit).default([]),
    notes: z.array(z.string()).default([]),
  })
  .strict()
  .superRefine((card, ctx) => {
    const dupe = (kind: string, ids: string[], path: string) => {
      const seen = new Set<string>();
      ids.forEach((id, i) => {
        if (seen.has(id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [path, i, "id"],
            message: `duplicate ${kind} id "${id}"`,
          });
        }
        seen.add(id);
      });
    };

    const ruleIds = card.earnRules.map((r) => r.id);
    dupe("earn rule", ruleIds, "earnRules");
    dupe("cap", card.caps.map((c) => c.id), "caps");
    dupe("milestone", card.milestones.map((m) => m.id), "milestones");
    dupe("exclusion", card.exclusions.map((e) => e.id), "exclusions");
    dupe("adjustment", card.adjustments.map((a) => a.id), "adjustments");
    dupe("benefit", card.benefits.map((b) => b.id), "benefits");

    const ruleIdSet = new Set(ruleIds);
    const capIdSet = new Set(card.caps.map((c) => c.id));

    const baseRule = card.earnRules.find((r) => r.id === card.baseRuleId);
    if (!baseRule) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["baseRuleId"],
        message: `baseRuleId "${card.baseRuleId}" does not name an earn rule`,
      });
    } else if (baseRule.earn.kind === "multiple-of-base") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["baseRuleId"],
        message: "the base rule cannot itself be a multiple of the base rule",
      });
    }

    card.earnRules.forEach((rule, i) => {
      rule.capIds.forEach((capId, j) => {
        if (!capIdSet.has(capId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["earnRules", i, "capIds", j],
            message: `unknown cap id "${capId}"`,
          });
        }
      });
    });

    card.caps.forEach((cap, i) => {
      if (cap.appliesTo === "card") return;
      cap.appliesTo.forEach((ruleId, j) => {
        if (!ruleIdSet.has(ruleId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["caps", i, "appliesTo", j],
            message: `unknown earn rule id "${ruleId}"`,
          });
        }
      });
    });

    const valuationIds = new Set(card.rewardCurrency.valuations.map((v) => v.id));
    dupe("valuation", card.rewardCurrency.valuations.map((v) => v.id), "rewardCurrency");
    if (!valuationIds.has(card.rewardCurrency.defaultValuationId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rewardCurrency", "defaultValuationId"],
        message: `defaultValuationId "${card.rewardCurrency.defaultValuationId}" is not one of the valuations`,
      });
    }

    if (card.effectiveTo !== null && card.effectiveTo <= card.effectiveFrom) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["effectiveTo"],
        message: "effectiveTo must be after effectiveFrom",
      });
    }

    card.adjustments.forEach((adj, i) => {
      if (
        adj.minTxnPaise !== undefined &&
        adj.maxTxnPaise !== undefined &&
        adj.maxTxnPaise < adj.minTxnPaise
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["adjustments", i, "maxTxnPaise"],
          message: "maxTxnPaise is below minTxnPaise, so the adjustment can never fire",
        });
      }
    });
  });

export type Card = z.infer<typeof zCard>;

/** Parses and validates a card ruleset, throwing with a readable path on error. */
export function parseCard(input: unknown): Card {
  const result = zCard.safeParse(input);
  if (result.success) return result.data;
  const detail = result.error.issues
    .map((i) => `  ${i.path.join(".") || "<root>"}: ${i.message}`)
    .join("\n");
  const id =
    typeof input === "object" && input !== null && "cardId" in input
      ? String((input as { cardId: unknown }).cardId)
      : "<unknown card>";
  throw new Error(`invalid card ruleset "${id}":\n${detail}`);
}
