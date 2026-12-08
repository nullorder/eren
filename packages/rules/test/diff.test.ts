import { parseCard, type Card } from "@nullorder/eren";
import { describe, expect, it } from "vitest";
import { diffCards, isMaterial } from "../src/diff.js";

/**
 * The diff is what an update to an issuer's terms produces and what a reviewer
 * approves, so it has to name the rule that moved rather than the JSON line.
 */
function card(overrides: Record<string, unknown> = {}): Card {
  return parseCard({
    schemaVersion: 1,
    cardId: "test-card",
    issuer: "Test Bank",
    productName: "Test Card",
    networks: ["visa"],
    status: "active",
    effectiveFrom: "2026-01-01",
    effectiveTo: null,
    asOf: "2026-01-01",
    provenance: { sources: [], verification: "desk-checked" },
    fees: {
      joiningPaise: 0,
      annualPaise: 100000,
      annualFeeWaiverSpendPaise: null,
      forexMarkupBps: 350,
    },
    rewardCurrency: {
      kind: "points",
      unit: "pt",
      displayName: "points",
      valuations: [{ id: "default", label: "Credit", paisePerUnit: 100, basis: "contractual" }],
      defaultValuationId: "default",
    },
    baseRuleId: "base",
    earnRules: [
      {
        id: "base",
        label: "1 point per Rs.100",
        when: {},
        stacking: "replace",
        priority: 0,
        earn: { kind: "per-block", units: 1, perPaise: 10000, rounding: "floor-blocks" },
      },
    ],
    caps: [],
    ...overrides,
  });
}

describe("diffCards", () => {
  it("reports nothing when the terms are unchanged", () => {
    expect(diffCards(card(), card())).toEqual([]);
  });

  it("names the fee that moved and both values", () => {
    const after = card({
      fees: {
        joiningPaise: 0,
        annualPaise: 100000,
        annualFeeWaiverSpendPaise: null,
        forexMarkupBps: 199,
      },
    });
    expect(diffCards(card(), after)).toEqual([
      { change: "changed", scope: "fees", field: "forexMarkupBps", before: 350, after: 199 },
    ]);
  });

  it("reaches inside an earn rule to the rate itself", () => {
    const after = card({
      earnRules: [
        {
          id: "base",
          label: "1 point per Rs.100",
          when: {},
          stacking: "replace",
          priority: 0,
          earn: { kind: "per-block", units: 2, perPaise: 10000, rounding: "floor-blocks" },
        },
      ],
    });
    const entries = diffCards(card(), after);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      change: "changed",
      scope: "earn rule",
      id: "base",
      field: "earn.units",
      before: 1,
      after: 2,
    });
  });

  it("reports an added cap by id and label", () => {
    const after = card({
      caps: [
        {
          id: "monthly",
          label: "1,000 points a month",
          basis: "reward-units",
          limitUnits: 1000,
          period: "calendar-month",
          appliesTo: "card",
          overflow: "no-earn",
        },
      ],
    });
    expect(diffCards(card(), after)).toEqual([
      { change: "added", scope: "cap", id: "monthly", label: "1,000 points a month" },
    ]);
  });

  it("reports a withdrawn benefit as a removal", () => {
    const before = card({
      adjustments: [
        {
          id: "fuel-waiver",
          label: "1% fuel surcharge waiver",
          direction: "saving",
          when: { categories: { include: ["fuel"] } },
          calc: { kind: "percent", rateBps: 100 },
          gstApplicable: true,
        },
      ],
    });
    const entries = diffCards(before, card());
    expect(entries).toEqual([
      { change: "removed", scope: "adjustment", id: "fuel-waiver", label: "1% fuel surcharge waiver" },
    ]);
  });

  it("separates changes that cost a cardholder money from ones that do not", () => {
    const after = card({
      asOf: "2026-06-01",
      earnRules: [
        {
          id: "base",
          label: "1 reward point per Rs.100 spent",
          when: {},
          stacking: "replace",
          priority: 0,
          earn: { kind: "per-block", units: 1, perPaise: 20000, rounding: "floor-blocks" },
        },
      ],
    });
    const entries = diffCards(card(), after);
    const material = entries.filter(isMaterial);
    // Re-checking the terms and rewording a label change nothing; halving the
    // earn rate by doubling the block size does.
    expect(material).toHaveLength(1);
    expect(material[0]?.field).toBe("earn.perPaise");
  });
});
