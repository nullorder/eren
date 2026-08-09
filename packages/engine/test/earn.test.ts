import { describe, expect, it } from "vitest";
import { computeEarn, minimumEarningSpend } from "../src/core/earn.js";
import type { EarnSpec } from "../src/schema/card.js";

/** 5 points per ₹150, the shape most Indian issuers actually publish. */
const perBlock150: EarnSpec = {
  kind: "per-block",
  units: 5,
  perPaise: 15_000,
  rounding: "floor-blocks",
};

describe("per-block earn", () => {
  it("pays nothing for an incomplete block", () => {
    const earned = computeEarn(perBlock150, 14_900, perBlock150);
    expect(earned.units).toBe(0);
    // The unrounded figure is kept so a caller can explain the zero rather
    // than leaving the user to wonder why ₹149 earned nothing.
    expect(earned.unitsExact).toBeCloseTo(4.9667, 3);
  });

  it("pays on completed blocks only", () => {
    expect(computeEarn(perBlock150, 15_000, perBlock150).units).toBe(5);
    expect(computeEarn(perBlock150, 29_999, perBlock150).units).toBe(5);
    expect(computeEarn(perBlock150, 30_000, perBlock150).units).toBe(10);
    expect(computeEarn(perBlock150, 100_000, perBlock150).units).toBe(30);
  });

  it("honours nearest-block and proportional rounding", () => {
    const nearest: EarnSpec = { ...perBlock150, rounding: "nearest-block" };
    expect(computeEarn(nearest, 14_900, nearest).units).toBe(5);
    expect(computeEarn(nearest, 7_000, nearest).units).toBe(0);

    const proportional: EarnSpec = { ...perBlock150, rounding: "proportional" };
    expect(computeEarn(proportional, 100_000, proportional).units).toBe(33);
  });

  it("earns nothing on a zero or negative amount", () => {
    expect(computeEarn(perBlock150, 0, perBlock150).units).toBe(0);
    expect(computeEarn(perBlock150, -100, perBlock150).units).toBe(0);
  });
});

describe("rate earn", () => {
  const fivePercent: EarnSpec = { kind: "rate", rateBps: 500, rounding: "floor" };

  it("computes a clean percentage exactly", () => {
    expect(computeEarn(fivePercent, 100_000, fivePercent).units).toBe(5_000);
  });

  it("floors fractional paise rather than drifting", () => {
    expect(computeEarn(fivePercent, 33_333, fivePercent).units).toBe(1_666);
    const nearest: EarnSpec = { kind: "rate", rateBps: 500, rounding: "nearest" };
    expect(computeEarn(nearest, 33_333, nearest).units).toBe(1_667);
  });

  it("rounds the award to whole rupees when the issuer says it does", () => {
    // Axis states this explicitly for the ACE card: 1.5% of Rs.1,150 is
    // Rs.17.25 and credits Rs.17, while Rs.1,250 gives Rs.18.75 and credits
    // Rs.19. Half rounds up.
    const rate: EarnSpec = { kind: "rate", rateBps: 150, rounding: "nearest-rupee" };
    expect(computeEarn(rate, 115_000, rate).units).toBe(1_700);
    expect(computeEarn(rate, 125_000, rate).units).toBe(1_900);
    // The unrounded figure is still reported, so the loss is visible.
    expect(computeEarn(rate, 115_000, rate).unitsExact).toBe(1_725);
  });

  it("keeps a whole-rupee award untouched", () => {
    const rate: EarnSpec = { kind: "rate", rateBps: 150, rounding: "nearest-rupee" };
    expect(computeEarn(rate, 100_000, rate).units).toBe(1_500);
  });

  it("stays exact across a large transaction", () => {
    // ₹10,00,000 at 1.5% — the kind of figure where float drift would show up.
    const rate: EarnSpec = { kind: "rate", rateBps: 150, rounding: "floor" };
    expect(computeEarn(rate, 100_000_000, rate).units).toBe(1_500_000);
  });
});

describe("multiple-of-base earn", () => {
  it("multiplies the rounded base, not the unrounded one", () => {
    const tenX: EarnSpec = { kind: "multiple-of-base", factorBps: 100_000 };
    // ₹1,000 earns 6 completed blocks of ₹150 = 30 points at base, so 10X is
    // 300 — not the 333 that multiplying the unrounded 33.33 would give.
    expect(computeEarn(tenX, 100_000, perBlock150).units).toBe(300);
    expect(computeEarn(tenX, 100_000, perBlock150).unitsExact).toBeCloseTo(333.33, 1);
  });

  it("earns nothing when the base block is not completed", () => {
    const tenX: EarnSpec = { kind: "multiple-of-base", factorBps: 100_000 };
    expect(computeEarn(tenX, 14_900, perBlock150).units).toBe(0);
  });

  it("supports fractional multiples", () => {
    const twoAndHalfX: EarnSpec = { kind: "multiple-of-base", factorBps: 25_000 };
    expect(computeEarn(twoAndHalfX, 100_000, perBlock150).units).toBe(75);
  });
});

describe("minimumEarningSpend", () => {
  it("reports the block size for floor-rounded rules", () => {
    expect(minimumEarningSpend(perBlock150, perBlock150)).toBe(15_000);
  });

  it("reports nothing for rate-based rules, which always earn", () => {
    const rate: EarnSpec = { kind: "rate", rateBps: 100, rounding: "floor" };
    expect(minimumEarningSpend(rate, rate)).toBeNull();
  });

  it("resolves through to the base rule for multiples", () => {
    const tenX: EarnSpec = { kind: "multiple-of-base", factorBps: 100_000 };
    expect(minimumEarningSpend(tenX, perBlock150)).toBe(15_000);
  });
});
