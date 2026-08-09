import { describe, expect, it } from "vitest";
import { parseCard } from "../src/schema/card.js";

/**
 * A typo in a card file is a wrong rupee figure, so unknown keys and dangling
 * references must fail to load rather than degrade quietly.
 */
function minimal(): Record<string, unknown> {
  return {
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
      annualPaise: 0,
      annualFeeWaiverSpendPaise: null,
      forexMarkupBps: 350,
    },
    rewardCurrency: {
      kind: "points",
      unit: "pt",
      displayName: "points",
      valuations: [{ id: "default", label: "Credit", paisePerUnit: 25, basis: "contractual" }],
      defaultValuationId: "default",
    },
    baseRuleId: "base",
    earnRules: [
      {
        id: "base",
        label: "Base",
        when: {},
        stacking: "replace",
        priority: 0,
        earn: { kind: "per-block", units: 1, perPaise: 10_000, rounding: "floor-blocks" },
      },
    ],
  };
}

describe("card schema", () => {
  it("accepts a minimal card and fills in defaults", () => {
    const card = parseCard(minimal());
    expect(card.caps).toEqual([]);
    expect(card.milestones).toEqual([]);
    expect(card.exclusions).toEqual([]);
    expect(card.adjustments).toEqual([]);
    expect(card.earnRules[0]?.capIds).toEqual([]);
    expect(card.earnRules[0]?.countsTowardMilestones).toBe(true);
  });

  it("rejects unknown keys so a misspelling cannot widen a rule", () => {
    const card = { ...minimal(), rewardRate: "2%" };
    expect(() => parseCard(card)).toThrow(/unrecognized key/i);
  });

  it("rejects a baseRuleId that names no rule", () => {
    const card = { ...minimal(), baseRuleId: "nonexistent" };
    expect(() => parseCard(card)).toThrow(/does not name an earn rule/);
  });

  it("rejects a base rule defined as a multiple of itself", () => {
    const card = minimal();
    card["earnRules"] = [
      {
        id: "base",
        label: "Base",
        when: {},
        stacking: "replace",
        priority: 0,
        earn: { kind: "multiple-of-base", factorBps: 20_000 },
      },
    ];
    expect(() => parseCard(card)).toThrow(/cannot itself be a multiple/);
  });

  it("rejects a cap id that no cap defines", () => {
    const card = minimal();
    card["earnRules"] = [
      {
        id: "base",
        label: "Base",
        when: {},
        stacking: "replace",
        priority: 0,
        earn: { kind: "per-block", units: 1, perPaise: 10_000, rounding: "floor-blocks" },
        capIds: ["ghost-cap"],
      },
    ];
    expect(() => parseCard(card)).toThrow(/unknown cap id "ghost-cap"/);
  });

  it("rejects a cap pointing at a rule that does not exist", () => {
    const card = minimal();
    card["caps"] = [
      {
        id: "monthly",
        label: "Monthly",
        basis: "reward-units",
        limitUnits: 1000,
        period: "calendar-month",
        appliesTo: ["ghost-rule"],
        overflow: "no-earn",
      },
    ];
    expect(() => parseCard(card)).toThrow(/unknown earn rule id "ghost-rule"/);
  });

  it("rejects duplicate ids", () => {
    const card = minimal();
    const rule = {
      id: "base",
      label: "Base",
      when: {},
      stacking: "replace",
      priority: 0,
      earn: { kind: "per-block", units: 1, perPaise: 10_000, rounding: "floor-blocks" },
    };
    card["earnRules"] = [rule, { ...rule }];
    expect(() => parseCard(card)).toThrow(/duplicate earn rule id/);
  });

  it("rejects a default valuation that is not in the list", () => {
    const card = minimal();
    card["rewardCurrency"] = {
      kind: "points",
      unit: "pt",
      displayName: "points",
      valuations: [{ id: "default", label: "Credit", paisePerUnit: 25, basis: "contractual" }],
      defaultValuationId: "travel",
    };
    expect(() => parseCard(card)).toThrow(/is not one of the valuations/);
  });

  it("rejects an effective window that closes before it opens", () => {
    const card = { ...minimal(), effectiveTo: "2025-06-01" };
    expect(() => parseCard(card)).toThrow(/must be after effectiveFrom/);
  });

  it("rejects an adjustment whose amount gate can never be satisfied", () => {
    const card = minimal();
    card["adjustments"] = [
      {
        id: "waiver",
        label: "Waiver",
        direction: "saving",
        when: {},
        calc: { kind: "percent", rateBps: 100 },
        minTxnPaise: 500_000,
        maxTxnPaise: 40_000,
      },
    ];
    expect(() => parseCard(card)).toThrow(/can never fire/);
  });

  it("rejects a malformed MCC pattern", () => {
    const card = minimal();
    card["exclusions"] = [
      {
        id: "bad",
        label: "Bad",
        when: { mcc: { include: ["55"] } },
        effects: ["no-earn"],
      },
    ];
    expect(() => parseCard(card)).toThrow(/MCC/);
  });

  it("names the card in the error so a failing file is identifiable", () => {
    expect(() => parseCard({ ...minimal(), baseRuleId: "nope" })).toThrow(/test-card/);
  });
});
