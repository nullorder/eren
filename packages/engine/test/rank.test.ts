import { describe, expect, it } from "vitest";
import { rankWallet } from "../src/core/rank.js";
import { CardRepository } from "../src/core/ruleset.js";
import { parseCard } from "../src/schema/card.js";
import type { Transaction } from "../src/types.js";
import { cashbackCard, pointsCard, rupees } from "./fixtures.js";

const wallet = [{ card: pointsCard }, { card: cashbackCard }];

describe("wallet ranking", () => {
  it("ranks on net rupee value, not on headline rate", () => {
    const online: Transaction = {
      amountPaise: rupees(5000),
      date: "2026-08-05",
      channel: "online",
      paymentMode: "card-online",
      category: "ecommerce",
      merchantId: "someshop",
    };

    const ranked = rankWallet(wallet, online);
    // 5% cashback is ₹250; 2 points per ₹100 valued at ₹0.25 is ₹25.
    expect(ranked[0]?.result.cardId).toBe("fixture-cashback");
    expect(ranked[0]?.result.netValuePaise).toBe(rupees(250));
    expect(ranked[0]?.shortfallPaise).toBe(0);
    expect(ranked[1]?.result.cardId).toBe("fixture-points");
    expect(ranked[1]?.shortfallPaise).toBe(rupees(225));
  });

  it("lets a forex markup overturn a better reward rate", () => {
    const abroad: Transaction = {
      amountPaise: rupees(10_000),
      date: "2026-08-05",
      channel: "international",
      paymentMode: "card-online",
      settlement: "foreign",
      category: "travel-general",
      merchantId: "someshop",
    };

    const ranked = rankWallet(wallet, abroad);
    // The points card earns more in rewards but charges 3.5% plus GST; the
    // cashback card earns 1% and charges nothing.
    expect(ranked[0]?.result.cardId).toBe("fixture-cashback");
    expect(ranked[0]?.result.netValuePaise).toBe(rupees(100));
    expect(ranked[1]?.result.netValuePaise).toBeLessThan(0);
  });

  it("honours a per-card redemption basis", () => {
    const purchase: Transaction = {
      amountPaise: rupees(5000),
      date: "2026-08-05",
      channel: "online",
      paymentMode: "card-online",
      category: "ecommerce",
      merchantId: "someshop",
    };

    const ranked = rankWallet(
      [{ card: pointsCard, valuationId: "travel" }, { card: cashbackCard }],
      purchase,
    );
    // At ₹1 per point the same 100 points are worth ₹100 rather than ₹25 —
    // still short of ₹250, but the gap is the one the caller asked about.
    expect(ranked[1]?.result.cardId).toBe("fixture-points");
    expect(ranked[1]?.result.netValuePaise).toBe(rupees(100));
  });

  it("breaks a value tie on confidence, then deterministically on id", () => {
    const twin = parseCard({
      ...JSON.parse(JSON.stringify(cashbackCard)),
      cardId: "fixture-cashback-twin",
      provenance: { sources: [], verification: "unverified" },
    });

    const purchase: Transaction = {
      amountPaise: rupees(1000),
      date: "2026-08-05",
      channel: "offline",
      paymentMode: "card-swipe",
      category: "other",
      merchantId: "someshop",
    };

    const ranked = rankWallet([{ card: twin }, { card: cashbackCard }], purchase);
    expect(ranked[0]?.result.netValuePaise).toBe(ranked[1]?.result.netValuePaise);
    expect(ranked[0]?.result.cardId).toBe("fixture-cashback");
  });
});

describe("ruleset versions", () => {
  const v1 = parseCard({
    ...JSON.parse(JSON.stringify(cashbackCard)),
    effectiveFrom: "2025-01-01",
    effectiveTo: "2025-12-31",
  });
  const v2 = parseCard(JSON.parse(JSON.stringify(cashbackCard)));

  it("resolves the version in force on the transaction date", () => {
    const repo = new CardRepository([v1, v2]);
    expect(repo.resolve("fixture-cashback", "2025-06-01")?.effectiveTo).toBe("2025-12-31");
    expect(repo.resolve("fixture-cashback", "2026-06-01")?.effectiveTo).toBeNull();
    expect(repo.resolve("fixture-cashback", "2024-06-01")).toBeUndefined();
    expect(repo.resolve("no-such-card", "2026-06-01")).toBeUndefined();
  });

  it("lists the cards live on a given date", () => {
    const repo = new CardRepository([v1, v2, pointsCard]);
    expect(repo.activeOn("2026-06-01").map((c) => c.cardId)).toEqual([
      "fixture-cashback",
      "fixture-points",
    ]);
    expect(repo.activeOn("2025-06-01").map((c) => c.cardId)).toEqual(["fixture-cashback"]);
  });

  it("detects overlapping effective windows before they reach users", () => {
    const clean = new CardRepository([v1, v2]);
    expect(clean.findOverlaps()).toEqual([]);

    const overlapping = new CardRepository([
      parseCard({
        ...JSON.parse(JSON.stringify(cashbackCard)),
        effectiveFrom: "2025-01-01",
        effectiveTo: "2026-06-30",
      }),
      v2,
    ]);
    expect(overlapping.findOverlaps()).toHaveLength(1);
  });
});
