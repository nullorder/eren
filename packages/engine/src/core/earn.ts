import type { EarnSpec } from "../schema/card.js";

export interface EarnAmount {
  /** Awarded units, after the rule's own rounding. Always an integer. */
  units: number;
  /** The unrounded figure, so rounding losses can be shown rather than guessed at. */
  unitsExact: number;
}

const BPS = 10_000;

/**
 * Turns eligible spend into reward units. `eligiblePaise * rateBps` stays
 * inside the safe integer range for any realistic amount, so the arithmetic is
 * exact rather than merely close.
 */
export function computeEarn(
  spec: EarnSpec,
  eligiblePaise: number,
  baseSpec: EarnSpec,
): EarnAmount {
  if (eligiblePaise <= 0) return { units: 0, unitsExact: 0 };

  switch (spec.kind) {
    case "per-block":
      return perBlock(spec, eligiblePaise);
    case "rate":
      return atRate(spec, eligiblePaise);
    case "multiple-of-base":
      return multipleOfBase(spec, eligiblePaise, baseSpec);
  }
}

function perBlock(
  spec: Extract<EarnSpec, { kind: "per-block" }>,
  eligiblePaise: number,
): EarnAmount {
  const blocks = eligiblePaise / spec.perPaise;
  const unitsExact = blocks * spec.units;
  switch (spec.rounding) {
    case "floor-blocks":
      return { units: Math.floor(blocks) * spec.units, unitsExact };
    case "nearest-block":
      return { units: Math.round(blocks) * spec.units, unitsExact };
    case "proportional":
      return { units: Math.floor(unitsExact), unitsExact };
  }
}

function atRate(
  spec: Extract<EarnSpec, { kind: "rate" }>,
  eligiblePaise: number,
): EarnAmount {
  const product = eligiblePaise * spec.rateBps;
  const exact = product / BPS;
  switch (spec.rounding) {
    case "floor":
      return { units: Math.floor(exact), unitsExact: exact };
    case "nearest":
      return { units: Math.round(exact), unitsExact: exact };
    case "nearest-rupee":
      // Units are paise, so rounding to whole rupees means rounding the
      // hundreds. Half rounds up, matching the issuer examples this models.
      return { units: Math.round(exact / 100) * 100, unitsExact: exact };
  }
}

/**
 * "10X" is ten times what the base rule awards, so the base rule's block
 * rounding applies first. Multiplying the unrounded base would overstate any
 * spend that misses a clean block boundary.
 */
function multipleOfBase(
  spec: Extract<EarnSpec, { kind: "multiple-of-base" }>,
  eligiblePaise: number,
  baseSpec: EarnSpec,
): EarnAmount {
  const base = computeEarn(baseSpec, eligiblePaise, baseSpec);
  return {
    units: Math.floor((base.units * spec.factorBps) / BPS),
    unitsExact: (base.unitsExact * spec.factorBps) / BPS,
  };
}

/** Smallest spend that earns anything, or null when the rule has no threshold. */
export function minimumEarningSpend(spec: EarnSpec, baseSpec: EarnSpec): number | null {
  switch (spec.kind) {
    case "per-block":
      return spec.rounding === "floor-blocks" ? spec.perPaise : null;
    case "rate":
      return null;
    case "multiple-of-base":
      return minimumEarningSpend(baseSpec, baseSpec);
  }
}
