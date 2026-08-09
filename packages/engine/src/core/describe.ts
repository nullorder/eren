import type { Paise } from "../schema/primitives.js";
import type { EvaluationResult } from "../types.js";

/** Formats integer paise as Indian-grouped rupees, e.g. ₹1,23,456.78. */
export function formatRupees(paise: Paise, options: { decimals?: boolean } = {}): string {
  const negative = paise < 0;
  const abs = Math.abs(paise);
  const whole = Math.floor(abs / 100);
  const fraction = abs % 100;
  const showDecimals = options.decimals ?? fraction !== 0;
  const grouped = whole.toLocaleString("en-IN");
  const body = showDecimals ? `${grouped}.${String(fraction).padStart(2, "0")}` : grouped;
  return `${negative ? "-" : ""}₹${body}`;
}

/**
 * What was earned, in one line. Cashback cards count units in paise, so
 * rendering `units` directly would print "12000 cashback" for ₹120.
 */
export function describeReward(result: EvaluationResult): string {
  if (result.rewardKind === "cashback") {
    return `${formatRupees(result.rupeeValuePaise)} cashback`;
  }
  const units = result.units.toLocaleString("en-IN");
  return `${units} ${result.unitLabel} (${formatRupees(result.rupeeValuePaise)})`;
}

/** Reward value plus savings minus costs — the figure to rank and display on. */
export function describeNetValue(result: EvaluationResult): string {
  return formatRupees(result.netValuePaise);
}
