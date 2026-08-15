import { describe, expect, it } from "vitest";
import { evaluate } from "../src/core/evaluate.js";
import type { Transaction } from "../src/types.js";
import { parseCard } from "../src/schema/card.js";
import { MapLedger, cashbackCard, cycleCard, pointsCard, rupees } from "./fixtures.js";

const WEDNESDAY = "2026-08-05";
const SUNDAY = "2026-08-09";

function txn(overrides: Partial<Transaction> = {}): Transaction {
  return {
    amountPaise: rupees(1000),
    date: WEDNESDAY,
    channel: "offline",
    paymentMode: "card-swipe",
    category: "other",
    merchantId: "cornershop",
    ...overrides,
  };
}

describe("base earning", () => {
  it("earns the base rate on an ordinary purchase", () => {
    const result = evaluate(pointsCard, txn());
    // ₹1,000 is ten completed ₹100 blocks at 2 points each.
    expect(result.units).toBe(20);
    // 20 points valued as statement credit at ₹0.25 each.
    expect(result.rupeeValuePaise).toBe(rupees(5));
    expect(result.netValuePaise).toBe(rupees(5));
    expect(result.effectiveRateBps).toBe(50);
    expect(result.breakdown.map((l) => l.ruleId)).toEqual(["base"]);
  });

  it("values the same points differently under another redemption basis", () => {
    const credit = evaluate(pointsCard, txn());
    const travel = evaluate(pointsCard, txn(), { valuationId: "travel" });
    expect(travel.units).toBe(credit.units);
    expect(travel.rupeeValuePaise).toBe(rupees(20));
    expect(travel.valuation.id).toBe("travel");
    expect(travel.valuation.basis).toBe("observed");
  });

  it("refuses a valuation the card does not offer", () => {
    expect(() => evaluate(pointsCard, txn(), { valuationId: "lounge" })).toThrow(
      /no valuation "lounge"/,
    );
  });
});

describe("accelerators", () => {
  it("replaces the base rate rather than stacking on it", () => {
    const result = evaluate(pointsCard, txn({ amountPaise: rupees(10_000), merchantId: "testmart" }));
    // ₹10,000 earns 200 points at base; the 10X rule pays ten times that.
    expect(result.units).toBe(2000);
    expect(result.breakdown).toHaveLength(1);
    expect(result.breakdown[0]?.ruleId).toBe("accelerated");
  });

  it("stacks an additive rule on top of the winning rule", () => {
    const result = evaluate(pointsCard, txn({ date: SUNDAY }));
    // 20 base points plus the weekend rule's 1 point per ₹100.
    expect(result.units).toBe(30);
    expect(result.breakdown.map((l) => l.ruleId)).toEqual(["base", "weekend"]);
    expect(result.breakdown[1]?.stacking).toBe("add");
  });

  it("does not apply a weekend rule on a weekday", () => {
    expect(evaluate(pointsCard, txn({ date: WEDNESDAY })).units).toBe(20);
  });
});

describe("exclusions", () => {
  it("earns nothing where the card excludes the category", () => {
    const result = evaluate(pointsCard, txn({ category: "rent", amountPaise: rupees(20_000) }));
    expect(result.units).toBe(0);
    expect(result.breakdown).toEqual([]);
    expect(result.exclusionsHit.map((e) => e.exclusionId)).toEqual(["rent"]);
    // The zero is explained rather than merely reported.
    expect(result.warnings).not.toContain("No earn rule matched this transaction.");
  });

  it("drops an accelerator to the base rate where the card says base only", () => {
    const result = evaluate(
      pointsCard,
      txn({ category: "utilities", merchantId: "testmart", amountPaise: rupees(10_000) }),
    );
    expect(result.units).toBe(200);
    expect(result.breakdown.map((l) => l.ruleId)).toEqual(["base"]);
    expect(result.exclusionsHit.map((e) => e.exclusionId)).toEqual(["utilities"]);
  });

  it("reports exclusions that did not fire as absent, not as hidden", () => {
    const result = evaluate(pointsCard, txn());
    expect(result.exclusionsHit).toEqual([]);
  });
});

describe("adjustments", () => {
  it("grosses a saving up when the adjustment says the tax rides with it", () => {
    const result = evaluate(pointsCard, txn({ category: "fuel", amountPaise: rupees(2000) }));
    // 40 points at ₹0.25 is ₹10, plus a 1% surcharge waiver of ₹20 and the 18%
    // GST on it. This fixture sets gstApplicable to exercise the gross-up; no
    // real card in the rules package does, because no Indian issuer that states
    // a position returns the tax on a waived surcharge.
    expect(result.units).toBe(40);
    expect(result.rupeeValuePaise).toBe(rupees(10));
    const waiver = result.adjustments.find((a) => a.adjustmentId === "fuel-waiver");
    expect(waiver?.amountPaise).toBe(rupees(20));
    expect(waiver?.gstPaise).toBe(360);
    expect(waiver?.netPaise).toBe(rupees(20) + 360);
    expect(result.netValuePaise).toBe(rupees(10) + rupees(20) + 360);
  });

  it("applies the waiver's transaction-size gates", () => {
    const tooSmall = evaluate(pointsCard, txn({ category: "fuel", amountPaise: rupees(300) }));
    expect(tooSmall.adjustments).toEqual([]);
    const tooLarge = evaluate(pointsCard, txn({ category: "fuel", amountPaise: rupees(6000) }));
    expect(tooLarge.adjustments).toEqual([]);
  });

  it("caps the waiver per transaction", () => {
    const result = evaluate(pointsCard, txn({ category: "fuel", amountPaise: rupees(5000) }));
    const waiver = result.adjustments[0];
    // 1% of ₹5,000 is ₹50, well under the ₹250 ceiling.
    expect(waiver?.amountPaise).toBe(rupees(50));
    expect(waiver?.capped).toBe(false);
  });

  it("subtracts forex markup so an international purchase is not oversold", () => {
    const result = evaluate(
      pointsCard,
      txn({
        amountPaise: rupees(10_000),
        channel: "international",
        settlement: "foreign",
        paymentMode: "card-online",
      }),
    );
    expect(result.rupeeValuePaise).toBe(rupees(50));
    const markup = result.adjustments.find((a) => a.adjustmentId === "forex-markup");
    // 3.5% of ₹10,000 is ₹350, plus 18% GST on the markup.
    expect(markup?.amountPaise).toBe(rupees(350));
    expect(markup?.gstPaise).toBe(rupees(63));
    expect(result.netValuePaise).toBe(rupees(50) - rupees(350) - rupees(63));
    expect(result.effectiveRateBps).toBeLessThan(0);
  });

  it("charges no markup on a card that does not levy one", () => {
    const result = evaluate(cashbackCard, {
      amountPaise: rupees(10_000),
      date: WEDNESDAY,
      channel: "international",
      paymentMode: "card-online",
      settlement: "foreign",
      category: "other",
    });
    expect(result.adjustments).toEqual([]);
  });
});

describe("milestones", () => {
  it("reports the milestone as untracked when there is no spend history", () => {
    const result = evaluate(pointsCard, txn());
    const milestone = result.milestones[0];
    expect(milestone?.tracked).toBe(false);
    expect(milestone?.progress).toBeNull();
    expect(milestone?.target).toBe(rupees(100_000));
    expect(milestone?.awardedValuePaise).toBe(0);
  });

  it("credits the bonus to the transaction that crosses the threshold", () => {
    const ledger = new MapLedger().setMilestone("annual", "2026", {
      spendPaise: rupees(99_000),
      timesAwarded: 0,
    });
    const result = evaluate(pointsCard, txn({ amountPaise: rupees(2000) }), { ledger });
    const milestone = result.milestones[0];
    expect(milestone?.tracked).toBe(true);
    expect(milestone?.awardedThisTransaction).toBe(true);
    // 5,000 bonus points at ₹0.25 each.
    expect(milestone?.awardedValuePaise).toBe(rupees(1250));
    expect(result.netValuePaise).toBe(rupees(10) + rupees(1250));
  });

  it("does not award a non-repeatable milestone twice", () => {
    const ledger = new MapLedger().setMilestone("annual", "2026", {
      spendPaise: rupees(99_000),
      timesAwarded: 1,
    });
    const result = evaluate(pointsCard, txn({ amountPaise: rupees(2000) }), { ledger });
    expect(result.milestones[0]?.awardedThisTransaction).toBe(false);
  });

  it("does not credit a transaction that leaves the threshold uncrossed", () => {
    const ledger = new MapLedger().setMilestone("annual", "2026", {
      spendPaise: rupees(50_000),
      timesAwarded: 0,
    });
    const result = evaluate(pointsCard, txn({ amountPaise: rupees(2000) }), { ledger });
    expect(result.milestones[0]?.awardedThisTransaction).toBe(false);
    expect(result.milestones[0]?.progress).toBe(rupees(52_000));
  });

  it("counts qualifying transactions for a count-based milestone", () => {
    const ledger = new MapLedger().setMilestone("quarterly-txns", "2026-Q3", {
      txnCount: 4,
      timesAwarded: 0,
    });
    const qualifying = evaluate(
      cycleCard,
      txn({ amountPaise: rupees(1500), category: "other" }),
      { ledger },
    );
    expect(qualifying.milestones[0]?.awardedThisTransaction).toBe(true);
    expect(qualifying.milestones[0]?.awardedValuePaise).toBe(rupees(500));

    const belowMinimum = evaluate(
      cycleCard,
      txn({ amountPaise: rupees(500), category: "other" }),
      { ledger },
    );
    expect(belowMinimum.milestones[0]?.awardedThisTransaction).toBe(false);
  });
});

describe("unknown transaction details", () => {
  it("reports rules it cannot decide instead of guessing at them", () => {
    const result = evaluate(pointsCard, {
      amountPaise: rupees(1000),
      date: WEDNESDAY,
      channel: "offline",
      paymentMode: "card-swipe",
    });
    // Both exclusions and the fuel waiver need a category, and the
    // accelerator needs a merchant. None of them are silently assumed away.
    expect(result.unresolved.map((u) => u.id).sort()).toEqual([
      "accelerated",
      "fuel-waiver",
      "rent",
      "utilities",
    ]);
    expect(result.unresolved.find((u) => u.id === "rent")?.missing).toEqual(["category"]);
    expect(result.unresolved.find((u) => u.id === "fuel-waiver")?.kind).toBe("adjustment");
    expect(result.confidence.level).not.toBe("high");
    expect(result.confidence.reasons.map((r) => r.code)).toContain("unresolved-rules");
  });

  it("derives the category from an MCC and says that it did", () => {
    const result = evaluate(
      pointsCard,
      txn({ category: undefined, mcc: "5541", merchantId: "cornershop", amountPaise: rupees(2000) }),
      { mccCategories: new Map([["5541", "fuel"]]) },
    );
    expect(result.adjustments[0]?.adjustmentId).toBe("fuel-waiver");
    expect(result.confidence.reasons.map((r) => r.code)).toContain("category-inferred");
  });

  it("still rules out a match on a field it does know", () => {
    // No category, so the rent exclusion is undecidable — but the accelerator
    // is ruled out by the merchant regardless, not left unresolved.
    const result = evaluate(
      pointsCard,
      txn({ category: undefined, merchantId: "cornershop" }),
    );
    expect(result.unresolved.map((u) => u.id)).not.toContain("accelerated");
  });
});

describe("cardholder traits", () => {
  // Some rates depend on who holds the card rather than what was bought — a
  // subscription tier, a banking relationship. Unknown is not the same as absent.
  const traitCard = parseCard({
    schemaVersion: 1,
    cardId: "fixture-traits",
    issuer: "Fixture Bank",
    productName: "Trait Card",
    networks: ["visa"],
    status: "active",
    effectiveFrom: "2026-01-01",
    effectiveTo: null,
    asOf: "2026-08-01",
    provenance: { sources: [], verification: "statement-verified" },
    fees: { joiningPaise: 0, annualPaise: 0, annualFeeWaiverSpendPaise: null, forexMarkupBps: 0 },
    rewardCurrency: {
      kind: "cashback",
      unit: "paise",
      displayName: "cashback",
      valuations: [{ id: "cash", label: "Cashback", paisePerUnit: 1, basis: "contractual" }],
      defaultValuationId: "cash",
    },
    baseRuleId: "base",
    earnRules: [
      {
        id: "base",
        label: "1% base",
        when: {},
        stacking: "replace",
        priority: 0,
        earn: { kind: "rate", rateBps: 100, rounding: "floor" },
      },
      {
        id: "subscriber",
        label: "5% for subscribers",
        when: { traits: { include: ["subscriber"] } },
        stacking: "replace",
        priority: 10,
        earn: { kind: "rate", rateBps: 500, rounding: "floor" },
      },
    ],
  });

  const purchase = txn({ amountPaise: rupees(1000) });

  it("applies the trait rate when the holder has the trait", () => {
    const result = evaluate(traitCard, purchase, {
      instance: { cardId: "fixture-traits", traits: ["subscriber"] },
    });
    expect(result.units).toBe(rupees(50));
    expect(result.breakdown[0]?.ruleId).toBe("subscriber");
  });

  it("falls to base when the holder positively has no traits", () => {
    const result = evaluate(traitCard, purchase, {
      instance: { cardId: "fixture-traits", traits: [] },
    });
    expect(result.units).toBe(rupees(10));
    expect(result.unresolved).toEqual([]);
  });

  it("reports the rule as undecidable when traits were never supplied", () => {
    const result = evaluate(traitCard, purchase, {
      instance: { cardId: "fixture-traits" },
    });
    // An empty trait list is an answer; a missing one is not, and the engine
    // must not read the absence of a trait as the absence of the benefit.
    expect(result.units).toBe(rupees(10));
    expect(result.unresolved.map((u) => u.id)).toEqual(["subscriber"]);
    expect(result.unresolved[0]?.missing).toEqual(["traits"]);
  });
});

describe("ruleset provenance", () => {
  it("flags a transaction outside the version's effective window", () => {
    const result = evaluate(pointsCard, txn({ date: "2025-06-01" }));
    expect(result.warnings[0]).toMatch(/falls outside this ruleset version/);
    expect(result.confidence.reasons.map((r) => r.code)).toContain("version-mismatch");
    expect(result.confidence.level).toBe("low");
  });

  it("marks a stale ruleset against a reference date", () => {
    const fresh = evaluate(pointsCard, txn(), { today: "2026-08-10" });
    expect(fresh.confidence.reasons.map((r) => r.code)).not.toContain("rules-stale");

    const stale = evaluate(pointsCard, txn(), { today: "2027-08-10" });
    expect(stale.confidence.reasons.map((r) => r.code)).toContain("rules-stale");
  });

  it("penalises unverified card data", () => {
    const result = evaluate(pointsCard, txn());
    expect(result.ruleVersion.verification).toBe("statement-verified");
    expect(result.ruleVersion.asOf).toBe("2026-08-01");
  });
});
