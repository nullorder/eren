import { parseCard, type Card } from "../src/schema/card.js";
import type { Ledger, MilestoneProgress } from "../src/types.js";

/**
 * Synthetic cards built so their expected output can be worked out by hand.
 *
 * Real cards are verified separately in the rules package, so a failing test
 * points at either the engine or the data, never ambiguously at both.
 */

export const rupees = (n: number): number => Math.round(n * 100);

/** 2 points per ₹100, 10X at one merchant, weekend bonus, fuel waiver. */
export const pointsCard: Card = parseCard({
  schemaVersion: 1,
  cardId: "fixture-points",
  issuer: "Fixture Bank",
  productName: "Fixture Points Card",
  networks: ["visa"],
  status: "active",
  effectiveFrom: "2026-01-01",
  effectiveTo: null,
  asOf: "2026-08-01",
  provenance: { sources: [], verification: "statement-verified" },
  fees: {
    joiningPaise: 0,
    annualPaise: rupees(1000),
    annualFeeWaiverSpendPaise: rupees(300000),
    forexMarkupBps: 350,
  },
  rewardCurrency: {
    kind: "points",
    unit: "RP",
    displayName: "reward points",
    valuations: [
      { id: "cashback", label: "Statement credit", paisePerUnit: 25, basis: "contractual" },
      { id: "travel", label: "Travel portal", paisePerUnit: 100, basis: "observed" },
    ],
    defaultValuationId: "cashback",
  },
  baseRuleId: "base",
  earnRules: [
    {
      id: "base",
      label: "Base earn",
      when: {},
      stacking: "replace",
      priority: 0,
      earn: { kind: "per-block", units: 2, perPaise: rupees(100), rounding: "floor-blocks" },
    },
    {
      id: "accelerated",
      label: "10X at TestMart",
      when: { merchants: { include: ["testmart"] } },
      stacking: "replace",
      priority: 10,
      earn: { kind: "multiple-of-base", factorBps: 100_000 },
      capIds: ["accel-monthly"],
    },
    {
      id: "weekend",
      label: "Weekend bonus",
      when: { daysOfWeek: [0, 6] },
      stacking: "add",
      priority: 5,
      earn: { kind: "per-block", units: 1, perPaise: rupees(100), rounding: "floor-blocks" },
    },
  ],
  caps: [
    {
      id: "accel-monthly",
      label: "10X capped at 1,000 points a month",
      basis: "reward-units",
      limitUnits: 1000,
      period: "calendar-month",
      appliesTo: ["accelerated"],
      overflow: "base-rate",
    },
  ],
  milestones: [
    {
      id: "annual",
      label: "Annual spend bonus",
      period: "calendar-year",
      threshold: { kind: "spend", paise: rupees(100000) },
      reward: { kind: "reward-units", units: 5000 },
    },
  ],
  exclusions: [
    {
      id: "rent",
      label: "Rent earns no rewards",
      when: { categories: { include: ["rent"] } },
      effects: ["no-earn"],
    },
    {
      id: "utilities",
      label: "Utilities earn the base rate only",
      when: { categories: { include: ["utilities"] } },
      effects: ["base-rate-only"],
    },
  ],
  adjustments: [
    {
      id: "fuel-waiver",
      label: "Fuel surcharge waiver",
      direction: "saving",
      when: { categories: { include: ["fuel"] } },
      calc: { kind: "percent", rateBps: 100 },
      minTxnPaise: rupees(400),
      maxTxnPaise: rupees(5000),
      perTxnCapPaise: rupees(250),
      gstApplicable: true,
    },
  ],
  notes: [],
});

/** 1% flat, 5% online against a spend-basis monthly cap. */
export const cashbackCard: Card = parseCard({
  schemaVersion: 1,
  cardId: "fixture-cashback",
  issuer: "Fixture Bank",
  productName: "Fixture Cashback Card",
  networks: ["rupay"],
  status: "active",
  effectiveFrom: "2026-01-01",
  effectiveTo: null,
  asOf: "2026-08-01",
  provenance: { sources: [], verification: "statement-verified" },
  fees: {
    joiningPaise: 0,
    annualPaise: rupees(500),
    annualFeeWaiverSpendPaise: null,
    forexMarkupBps: 0,
  },
  rewardCurrency: {
    kind: "cashback",
    unit: "paise",
    displayName: "cashback",
    // One unit is one paisa, so cashback uses the same integer path as points.
    valuations: [{ id: "cash", label: "Statement cashback", paisePerUnit: 1, basis: "contractual" }],
    defaultValuationId: "cash",
  },
  baseRuleId: "base",
  earnRules: [
    {
      id: "base",
      label: "1% on everything",
      when: {},
      stacking: "replace",
      priority: 0,
      earn: { kind: "rate", rateBps: 100, rounding: "floor" },
    },
    {
      id: "online",
      label: "5% online",
      when: { channels: ["online"] },
      stacking: "replace",
      priority: 10,
      earn: { kind: "rate", rateBps: 500, rounding: "floor" },
      capIds: ["online-monthly"],
    },
  ],
  caps: [
    {
      id: "online-monthly",
      label: "5% applies to the first ₹10,000 of online spend each month",
      basis: "spend",
      limitPaise: rupees(10000),
      period: "calendar-month",
      appliesTo: ["online"],
      overflow: "base-rate",
    },
  ],
  milestones: [],
  exclusions: [],
  adjustments: [],
  notes: [],
});

/** Statement-cycle cap and a per-transaction ceiling, for period resolution. */
export const cycleCard: Card = parseCard({
  schemaVersion: 1,
  cardId: "fixture-cycle",
  issuer: "Fixture Bank",
  productName: "Fixture Cycle Card",
  networks: ["visa", "mastercard"],
  status: "active",
  effectiveFrom: "2026-01-01",
  effectiveTo: null,
  asOf: "2026-08-01",
  provenance: { sources: [], verification: "desk-checked" },
  fees: { joiningPaise: 0, annualPaise: 0, annualFeeWaiverSpendPaise: null, forexMarkupBps: 200 },
  rewardCurrency: {
    kind: "points",
    unit: "pt",
    displayName: "points",
    valuations: [{ id: "default", label: "Statement credit", paisePerUnit: 100, basis: "assumed" }],
    defaultValuationId: "default",
  },
  baseRuleId: "base",
  earnRules: [
    {
      id: "base",
      label: "1 point per ₹100",
      when: {},
      stacking: "replace",
      priority: 0,
      earn: { kind: "per-block", units: 1, perPaise: rupees(100), rounding: "floor-blocks" },
    },
    {
      id: "dining",
      label: "5 points per ₹100 on dining",
      when: { categories: { include: ["dining"] } },
      stacking: "replace",
      priority: 10,
      earn: { kind: "per-block", units: 5, perPaise: rupees(100), rounding: "floor-blocks" },
      capIds: ["dining-cycle", "per-txn"],
    },
  ],
  caps: [
    {
      id: "dining-cycle",
      label: "Dining bonus capped each statement cycle",
      basis: "reward-units",
      limitUnits: 500,
      period: "statement-cycle",
      appliesTo: ["dining"],
      overflow: "no-earn",
    },
    {
      id: "per-txn",
      label: "No more than 100 points on a single transaction",
      basis: "reward-units",
      limitUnits: 100,
      period: "per-transaction",
      appliesTo: ["dining"],
      overflow: "no-earn",
    },
  ],
  milestones: [
    {
      id: "quarterly-txns",
      label: "5 transactions of ₹1,000+ each quarter",
      period: "calendar-quarter",
      threshold: { kind: "transaction-count", count: 5, minTxnPaise: rupees(1000) },
      reward: { kind: "voucher", valuePaise: rupees(500), description: "₹500 voucher" },
    },
  ],
  exclusions: [],
  adjustments: [],
  notes: [],
});

/** In-memory ledger, for tests and for any caller with real spend history. */
export class MapLedger implements Ledger {
  private readonly caps = new Map<string, number>();
  private readonly milestones = new Map<string, MilestoneProgress>();
  private readonly adjustments = new Map<string, number>();

  setCap(capId: string, periodKey: string, consumed: number): this {
    this.caps.set(`${capId}|${periodKey}`, consumed);
    return this;
  }

  setMilestone(milestoneId: string, periodKey: string, progress: MilestoneProgress): this {
    this.milestones.set(`${milestoneId}|${periodKey}`, progress);
    return this;
  }

  setAdjustment(adjustmentId: string, periodKey: string, consumed: number): this {
    this.adjustments.set(`${adjustmentId}|${periodKey}`, consumed);
    return this;
  }

  capConsumed(capId: string, periodKey: string): number | undefined {
    return this.caps.get(`${capId}|${periodKey}`);
  }

  milestoneProgress(milestoneId: string, periodKey: string): MilestoneProgress | undefined {
    return this.milestones.get(`${milestoneId}|${periodKey}`);
  }

  adjustmentConsumed(adjustmentId: string, periodKey: string): number | undefined {
    return this.adjustments.get(`${adjustmentId}|${periodKey}`);
  }
}
