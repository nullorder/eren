import { describe, expect, it } from "vitest";
import { describeNetValue, describeReward, formatRupees } from "../src/core/describe.js";
import { evaluate } from "../src/core/evaluate.js";
import type { Transaction } from "../src/types.js";
import { cashbackCard, pointsCard, rupees } from "./fixtures.js";

const purchase: Transaction = {
  amountPaise: rupees(5000),
  date: "2026-08-05",
  channel: "online",
  paymentMode: "card-online",
  category: "ecommerce",
  merchantId: "someshop",
};

describe("formatRupees", () => {
  it("groups in the Indian system", () => {
    expect(formatRupees(rupees(123_456))).toBe("₹1,23,456");
    expect(formatRupees(rupees(1000))).toBe("₹1,000");
  });

  it("shows paise only when there are any", () => {
    expect(formatRupees(123_456)).toBe("₹1,234.56");
    expect(formatRupees(100_000)).toBe("₹1,000");
    expect(formatRupees(100_000, { decimals: true })).toBe("₹1,000.00");
  });

  it("keeps the sign on a net loss", () => {
    expect(formatRupees(-41_300)).toBe("-₹413");
  });
});

describe("describeReward", () => {
  it("states cashback in rupees, never in raw units", () => {
    const result = evaluate(cashbackCard, purchase);
    // The underlying unit count is 25,000 paise, which would be nonsense to
    // put in front of a user.
    expect(result.units).toBe(25_000);
    expect(describeReward(result)).toBe("₹250 cashback");
  });

  it("states points as a count alongside what they are worth", () => {
    const result = evaluate(pointsCard, purchase);
    expect(describeReward(result)).toBe("100 reward points (₹25)");
  });

  it("reports net value including costs", () => {
    const abroad = evaluate(pointsCard, {
      ...purchase,
      channel: "international",
      settlement: "foreign",
    });
    expect(describeNetValue(abroad)).toMatch(/^-₹/);
  });
});
