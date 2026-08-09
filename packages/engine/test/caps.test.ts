import { describe, expect, it } from "vitest";
import { evaluate } from "../src/core/evaluate.js";
import { parseCard } from "../src/schema/card.js";
import type { CardInstance, Transaction } from "../src/types.js";
import { MapLedger, cashbackCard, cycleCard, pointsCard, rupees } from "./fixtures.js";

const AUGUST = "2026-08-05";

const at = (overrides: Partial<Transaction>): Transaction => ({
  amountPaise: rupees(10_000),
  date: AUGUST,
  channel: "offline",
  paymentMode: "card-swipe",
  category: "other",
  ...overrides,
});

describe("caps without a spend history", () => {
  it("reports a cap it cannot measure instead of assuming it is clear", () => {
    const result = evaluate(pointsCard, at({ merchantId: "testmart" }));
    const cap = result.capStatus[0];
    expect(cap?.capId).toBe("accel-monthly");
    expect(cap?.tracked).toBe(false);
    expect(cap?.consumed).toBeNull();
    expect(cap?.remaining).toBeNull();
    expect(cap?.bindingOnThisTransaction).toBe(false);
    // The full uncapped figure is shown, with the assumption stated.
    expect(result.units).toBe(2000);
    expect(result.warnings.some((w) => /caps.*not being tracked/i.test(w))).toBe(true);
    expect(result.confidence.reasons.map((r) => r.code)).toContain("caps-untracked");
  });

  it("still enforces a per-transaction cap, which needs no history at all", () => {
    const result = evaluate(cycleCard, at({ category: "dining", amountPaise: rupees(50_000) }));
    // ₹50,000 of dining would earn 2,500 points, but no single transaction
    // may earn more than 100.
    expect(result.units).toBe(100);
    const perTxn = result.capStatus.find((c) => c.capId === "per-txn");
    expect(perTxn?.tracked).toBe(true);
    expect(perTxn?.bindingOnThisTransaction).toBe(true);
    expect(result.breakdown[0]?.cappedBy).toContain("per-txn");
  });
});

describe("units-basis caps with fallback to the base rate", () => {
  const ledgerWith = (consumed: number) =>
    new MapLedger().setCap("accel-monthly", "2026-08", consumed);

  it("pays the accelerated rate up to the cap and the base rate beyond it", () => {
    const result = evaluate(pointsCard, at({ merchantId: "testmart" }), {
      ledger: ledgerWith(0),
    });
    // The 10X rule would pay 2,000 points on ₹10,000 but stops at 1,000. That
    // cap is reached halfway through, so the remaining ₹5,000 earns the base
    // 2 points per ₹100 — 100 more points.
    expect(result.units).toBe(1100);
    expect(result.breakdown.map((l) => l.ruleId)).toEqual(["accelerated", "base"]);
    expect(result.breakdown[0]?.units).toBe(1000);
    expect(result.breakdown[0]?.grossUnits).toBe(2000);
    expect(result.breakdown[1]?.units).toBe(100);
    expect(result.breakdown[1]?.label).toMatch(/beyond the .* cap/);
  });

  it("accounts for the cap already partly used this month", () => {
    const result = evaluate(pointsCard, at({ merchantId: "testmart" }), {
      ledger: ledgerWith(800),
    });
    // Only 200 accelerated points remain, which covers ₹1,000 of the spend;
    // the other ₹9,000 earns base.
    expect(result.units).toBe(200 + 180);
  });

  it("falls back entirely to base once the cap is exhausted", () => {
    const result = evaluate(pointsCard, at({ merchantId: "testmart" }), {
      ledger: ledgerWith(1000),
    });
    expect(result.units).toBe(200);
    expect(result.capStatus[0]?.remaining).toBe(0);
  });

  it("does not let the generating cap claw back the overflow it created", () => {
    const result = evaluate(pointsCard, at({ merchantId: "testmart" }), {
      ledger: ledgerWith(1000),
    });
    const overflowLine = result.breakdown.find((l) => l.ruleId === "base");
    expect(overflowLine?.cappedBy).toEqual([]);
  });
});

describe("spend-basis caps", () => {
  it("applies the bonus rate to capped spend and base to the rest", () => {
    const ledger = new MapLedger().setCap("online-monthly", "2026-08", rupees(8000));
    const result = evaluate(
      cashbackCard,
      at({ amountPaise: rupees(15_000), channel: "online", paymentMode: "card-online" }),
      { ledger },
    );
    // ₹2,000 of the monthly ₹10,000 online allowance is left: 5% of that is
    // ₹100, and the other ₹13,000 earns the flat 1% — ₹130.
    expect(result.units).toBe(rupees(230));
    expect(result.rupeeValuePaise).toBe(rupees(230));
    expect(result.breakdown[0]?.eligiblePaise).toBe(rupees(2000));
    expect(result.breakdown[1]?.eligiblePaise).toBe(rupees(13_000));
  });

  it("pays the bonus rate on the whole amount when the cap is untouched", () => {
    const ledger = new MapLedger().setCap("online-monthly", "2026-08", 0);
    const result = evaluate(
      cashbackCard,
      at({ amountPaise: rupees(4000), channel: "online", paymentMode: "card-online" }),
      { ledger },
    );
    expect(result.units).toBe(rupees(200));
    expect(result.breakdown).toHaveLength(1);
  });
});

describe("cardholder-anchored periods", () => {
  const instance: CardInstance = { cardId: "fixture-cycle", statementDay: 15 };

  it("cannot resolve a statement cycle without the cardholder's statement day", () => {
    const result = evaluate(cycleCard, at({ category: "dining" }));
    const cap = result.capStatus.find((c) => c.capId === "dining-cycle");
    expect(cap?.periodKey).toBeNull();
    expect(cap?.tracked).toBe(false);
  });

  it("resolves the cycle and enforces the cap once the statement day is known", () => {
    const ledger = new MapLedger().setCap("dining-cycle", "cycle:2026-08-15", 450);
    const result = evaluate(cycleCard, at({ category: "dining", amountPaise: rupees(50_000) }), {
      instance,
      ledger,
    });
    const cap = result.capStatus.find((c) => c.capId === "dining-cycle");
    expect(cap?.periodKey).toBe("cycle:2026-08-15");
    expect(cap?.tracked).toBe(true);
    expect(cap?.remaining).toBe(0);
    // 50 points of the cycle allowance remain, and this cap bites before the
    // per-transaction ceiling of 100.
    expect(result.units).toBe(50);
  });

  it("puts a transaction after the statement day into the next cycle", () => {
    const ledger = new MapLedger().setCap("dining-cycle", "cycle:2026-09-15", 0);
    const result = evaluate(
      cycleCard,
      at({ category: "dining", date: "2026-08-20", amountPaise: rupees(1000) }),
      { instance, ledger },
    );
    const cap = result.capStatus.find((c) => c.capId === "dining-cycle");
    expect(cap?.periodKey).toBe("cycle:2026-09-15");
    expect(cap?.tracked).toBe(true);
  });
});

describe("card-wide caps", () => {
  const cappedCard = parseCard({
    schemaVersion: 1,
    cardId: "fixture-cardwide",
    issuer: "Fixture Bank",
    productName: "Card-wide Cap Card",
    networks: ["visa"],
    status: "active",
    effectiveFrom: "2026-01-01",
    effectiveTo: null,
    asOf: "2026-08-01",
    provenance: { sources: [], verification: "statement-verified" },
    fees: { joiningPaise: 0, annualPaise: 0, annualFeeWaiverSpendPaise: null, forexMarkupBps: 0 },
    rewardCurrency: {
      kind: "points",
      unit: "pt",
      displayName: "points",
      valuations: [{ id: "d", label: "Credit", paisePerUnit: 100, basis: "contractual" }],
      defaultValuationId: "d",
    },
    baseRuleId: "base",
    earnRules: [
      {
        id: "base",
        label: "1 point per ₹10",
        when: {},
        stacking: "replace",
        priority: 0,
        earn: { kind: "per-block", units: 1, perPaise: 1000, rounding: "floor-blocks" },
      },
    ],
    caps: [
      {
        id: "monthly-total",
        label: "500 points a month across the card",
        basis: "reward-units",
        limitUnits: 500,
        period: "calendar-month",
        appliesTo: "card",
        overflow: "no-earn",
      },
    ],
  });

  it("constrains every rule without being named by any of them", () => {
    const ledger = new MapLedger().setCap("monthly-total", "2026-08", 0);
    const result = evaluate(cappedCard, at({ amountPaise: rupees(10_000) }), { ledger });
    expect(result.units).toBe(500);
    expect(result.capStatus[0]?.bindingOnThisTransaction).toBe(true);
  });
});
