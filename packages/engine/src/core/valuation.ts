import type { Card, Valuation } from "../schema/card.js";
import type { AppliedValuation } from "../types.js";

/**
 * Chooses the redemption basis to value points at. Points worth ₹1 on flights
 * and ₹0.30 as statement credit are two different answers, so the chosen
 * valuation travels with the result.
 */
export function pickValuation(card: Card, valuationId?: string | undefined): Valuation {
  const { valuations, defaultValuationId } = card.rewardCurrency;
  const wanted = valuationId ?? defaultValuationId;
  const found = valuations.find((v) => v.id === wanted);
  if (found) return found;
  if (valuationId !== undefined) {
    throw new Error(
      `card "${card.cardId}" has no valuation "${valuationId}"; available: ${valuations
        .map((v) => v.id)
        .join(", ")}`,
    );
  }
  // The schema guarantees the default resolves and that the list is non-empty.
  return valuations[0] as Valuation;
}

/**
 * Rupee value of reward units. Rounding is acceptable here and nowhere else in
 * the earn path: `paisePerUnit` is an estimate, whereas the unit count is exact.
 */
export function valueOfUnits(units: number, valuation: Valuation): number {
  return Math.round(units * valuation.paisePerUnit);
}

export function toApplied(valuation: Valuation): AppliedValuation {
  return {
    id: valuation.id,
    label: valuation.label,
    paisePerUnit: valuation.paisePerUnit,
    basis: valuation.basis,
  };
}
