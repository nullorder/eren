import type { Card } from "../schema/card.js";
import type {
  CardInstance,
  EvaluateOptions,
  EvaluationResult,
  Transaction,
} from "../types.js";
import { evaluate } from "./evaluate.js";

export interface WalletEntry {
  card: Card;
  instance?: CardInstance | undefined;
  /** Overrides the redemption basis for this card only. */
  valuationId?: string | undefined;
}

export interface RankedResult {
  result: EvaluationResult;
  rank: number;
  /** Rupees left on the table by using this instead of the top-ranked option. */
  shortfallPaise: number;
}

/**
 * Ranks a wallet for one transaction on net rupee value — the only comparison
 * that survives a card paying 5% while charging 3.5% forex.
 *
 * Confidence breaks ties but never discounts the value, so uncertainty stays
 * visible in `confidence` instead of being folded invisibly into the number.
 */
export function rankWallet(
  wallet: readonly WalletEntry[],
  transaction: Transaction,
  options: Omit<EvaluateOptions, "instance" | "valuationId"> = {},
): RankedResult[] {
  const results = wallet.map((entry) =>
    evaluate(entry.card, transaction, {
      ...options,
      instance: entry.instance,
      valuationId: entry.valuationId,
    }),
  );

  results.sort(
    (a, b) =>
      b.netValuePaise - a.netValuePaise ||
      b.confidence.score - a.confidence.score ||
      a.cardId.localeCompare(b.cardId),
  );

  const best = results[0]?.netValuePaise ?? 0;
  return results.map((result, i) => ({
    result,
    rank: i + 1,
    shortfallPaise: best - result.netValuePaise,
  }));
}
