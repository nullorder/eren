import { evaluate, parseCard, type Card } from "@nullorder/eren";
import { describe, expect, it } from "vitest";
import { annualOutcome } from "../src/lib/annual.js";
import type { SpendProfile } from "../src/lib/profile.js";

/**
 * The annual model is the only place in this project that turns a rate into the
 * number a user actually reads, and both bugs it has had so far were invisible
 * in the output: a milestone counted twice, and a milestone charged to whichever
 * category happened to cross the threshold. Neither looked wrong on the page.
 */

const base = {
  schemaVersion: 1,
  issuer: "Fixture Bank",
  networks: ["visa"],
  status: "active",
  effectiveFrom: "2020-01-01",
  effectiveTo: null,
  asOf: "2026-08-01",
  provenance: { sources: [], verification: "statement-verified" },
  fees: { joiningPaise: 0, annualPaise: 0, annualFeeWaiverSpendPaise: null, forexMarkupBps: 0 },
  rewardCurrency: {
    kind: "cashback",
    unit: "paisa",
    displayName: "cashback",
    valuations: [{ id: "credit", label: "Statement credit", paisePerUnit: 1, basis: "contractual" }],
    defaultValuationId: "credit",
  },
  baseRuleId: "base",
  caps: [],
  milestones: [],
  exclusions: [],
  adjustments: [],
  notes: [],
} as const;

/** 1% flat, no caps: a year of ₹1,000/month must be exactly ₹120. */
const flat: Card = parseCard({
  ...base,
  cardId: "fixture-flat",
  productName: "Flat 1%",
  earnRules: [
    {
      id: "base",
      label: "1% on everything",
      when: {},
      stacking: "replace",
      priority: 0,
      earn: { kind: "rate", rateBps: 100, rounding: "floor" },
    },
  ],
});

/** Same rate, but only the first ₹2,000 of cashback a month earns. */
const capped: Card = parseCard({
  ...base,
  cardId: "fixture-capped",
  productName: "Capped 1%",
  earnRules: [
    {
      id: "base",
      label: "1% on everything",
      when: {},
      stacking: "replace",
      priority: 0,
      earn: { kind: "rate", rateBps: 100, rounding: "floor" },
      capIds: ["monthly"],
    },
  ],
  caps: [
    {
      id: "monthly",
      label: "₹20 of cashback a month",
      basis: "reward-units",
      limitUnits: 2000,
      period: "calendar-month",
      appliesTo: ["base"],
      overflow: "no-earn",
    },
  ],
});

/** 1% plus a one-off ₹1,000 bonus once ₹1,00,000 of spend lands in a year. */
const milestone: Card = parseCard({
  ...base,
  cardId: "fixture-milestone",
  productName: "Milestone 1%",
  earnRules: [
    {
      id: "base",
      label: "1% on everything",
      when: {},
      stacking: "replace",
      priority: 0,
      earn: { kind: "rate", rateBps: 100, rounding: "floor" },
    },
  ],
  milestones: [
    {
      id: "annual-bonus",
      label: "₹1,000 on ₹1,00,000 of spend",
      period: "calendar-year",
      repeatable: false,
      threshold: { kind: "spend", paise: 10_000_000 },
      reward: { kind: "reward-units", units: 100_000 },
      when: {},
    },
  ],
});

const profile = (monthlyRupees: number, txns = 1): SpendProfile => ({
  id: "test",
  label: "test",
  lines: [
    {
      category: "other",
      monthlyPaise: monthlyRupees * 100,
      txnsPerMonth: txns,
      channel: "offline",
      paymentMode: "card-swipe",
      label: "Everything",
    },
  ],
});

describe("annual outcome", () => {
  it("multiplies a flat rate over twelve months", () => {
    const out = annualOutcome(flat, profile(1000), { year: 2026 });
    expect(out.annualSpendPaise).toBe(1_200_000);
    expect(out.netPaise).toBe(12_000);
    expect(out.effectiveRateBps).toBe(100);
  });

  it("lets a monthly cap bite in every month, not just the first", () => {
    // ₹5,000 a month at 1% is ₹50 of cashback, but only ₹20 is allowed.
    const out = annualOutcome(capped, profile(5000), { year: 2026 });
    expect(out.netPaise).toBe(2000 * 12);
  });

  it("counts a milestone once, not once per evaluation after it is crossed", () => {
    // ₹20,000 a month crosses ₹1,00,000 in month five and never again.
    const out = annualOutcome(milestone, profile(20_000), { year: 2026 });
    expect(out.milestoneValuePaise).toBe(100_000);
    // ₹2,40,000 of spend at 1% is ₹2,400, plus the one ₹1,000 bonus.
    expect(out.netPaise).toBe(240_000 + 100_000);
  });

  it("charges a milestone to no category, so no category looks extraordinary", () => {
    const out = annualOutcome(milestone, profile(20_000), { year: 2026 });
    const fromCategories = out.categories.reduce((n, c) => n + c.annualValuePaise, 0);
    expect(fromCategories).toBe(out.valueBeforeFeePaise - out.milestoneValuePaise);
    for (const c of out.categories) {
      expect(c.annualValuePaise / c.annualSpendPaise).toBeLessThan(0.02);
    }
  });

  it("splits a month into the stated number of transactions", () => {
    // A rule that only pays above ₹1,000 earns on one ₹2,000 transaction and
    // on none of four ₹500 ones, which is why txnsPerMonth has to be modelled.
    const threshold: Card = parseCard({
      ...base,
      cardId: "fixture-threshold",
      productName: "Big tickets only",
      earnRules: [
        {
          id: "base",
          label: "1% above ₹1,000",
          when: { amountPaise: { min: 100_000 } },
          stacking: "replace",
          priority: 0,
          earn: { kind: "rate", rateBps: 100, rounding: "floor" },
        },
      ],
    });
    expect(annualOutcome(threshold, profile(2000, 1), { year: 2026 }).netPaise).toBe(24_000);
    expect(annualOutcome(threshold, profile(2000, 4), { year: 2026 }).netPaise).toBe(0);
  });

  it("agrees with a single evaluation when nothing accumulates", () => {
    const out = annualOutcome(flat, profile(1000), { year: 2026 });
    const one = evaluate(flat, {
      amountPaise: 100_000,
      date: "2026-03-02",
      channel: "offline",
      paymentMode: "card-swipe",
      category: "other",
    });
    expect(out.netPaise).toBe(one.netValuePaise * 12);
  });
});
