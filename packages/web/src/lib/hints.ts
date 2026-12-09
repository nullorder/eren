import { formatRupees } from "@nullorder/eren";
import type { Card } from "@nullorder/eren";
import type { AnnualOutcome } from "./annual.js";
import { periodWord, type CapGroup, type RateGroup } from "./rates.js";

/*
 * One sentence per bubble saying what its figure means, built from the same
 * numbers the bubble shows. A bubble label has room for three words; these are
 * where the rest of the meaning goes.
 */

const rupees = (paise: number): string => formatRupees(paise, { decimals: false });

/** "and 2 similar rules", or nothing. */
function others(extra: number): string {
  if (extra === 0) return "";
  return extra === 1 ? " and 1 similar rule" : ` and ${extra} similar rules`;
}

export function netHint(card: Card, outcome: AnnualOutcome): string {
  const monthly = rupees(Math.round(outcome.annualSpendPaise / 12));
  const milestones =
    outcome.milestoneValuePaise > 0
      ? `, ${rupees(outcome.milestoneValuePaise)} of it from milestone bonuses`
      : "";
  const fee = outcome.feeWaived
    ? "The annual fee is waived at this spend, so nothing comes off."
    : outcome.feePaise > 0
      ? `Then the ${rupees(outcome.feePaise)} annual fee comes off.`
      : card.fees.annualPaise === 0
        ? "The card has no annual fee."
        : "";
  const floor = outcome.hasUnresolved
    ? " Rules that depend on the exact merchant are left out, so treat it as a minimum."
    : "";
  return (
    `What the card gives back over a year of the spending below (${monthly} a month): ` +
    `${rupees(outcome.valueBeforeFeePaise)} in rewards, savings and bonuses${milestones}. ` +
    `${fee}${floor}`
  ).trim();
}

export function rateHint(outcome: AnnualOutcome): string {
  return (
    `The yearly figure as a share of a year's spending: ${rupees(outcome.netPaise)} back on ` +
    `${rupees(outcome.annualSpendPaise)}, after the fee. The fairest number to compare cards by.`
  );
}

export function feeHint(card: Card, outcome: AnnualOutcome): string {
  const fee = card.fees.annualPaise;
  const waiver = card.fees.annualFeeWaiverSpendPaise;
  const spend = rupees(outcome.annualSpendPaise);
  if (fee === 0) return "This card charges no annual fee.";
  if (waiver === null) return `${rupees(fee)} a year, with no way to have it waived.`;
  return outcome.feeWaived
    ? `The ${rupees(fee)} fee is waived once a year's spending reaches ${rupees(waiver)}. The spending below comes to ${spend} a year.`
    : `Charged every year unless spending reaches ${rupees(waiver)} in a year. The spending below comes to ${spend} a year.`;
}

export function openHint(questions: number): string {
  return questions === 0
    ? "Every rule here comes from the issuer's own dated documents, with no questions left open."
    : `Things the issuer's own documents leave unclear, such as an exact cap or which purchases count. ` +
        `Where a figure depends on one, it uses the most likely reading, so treat it as an estimate.`;
}

export function rateGroupHint(group: RateGroup): string {
  const per100 = (group.rateBps / 100).toFixed(2).replace(/\.00$/, "");
  const what = group.isBase
    ? "Ordinary spending that no other rule covers"
    : `${group.subject}${others(group.extra)}`;
  return `${what}: about ₹${per100} back per ₹100 spent, counting rewards at what they redeem for.`;
}

export function capHint(group: CapGroup): string {
  const what = `${group.subject}${others(group.extra)}`;
  const period = periodWord(group.period);
  if (group.valuePaise === null) {
    return `${what}: rewards are capped ${period}, in points the issuer gives no rupee value for.`;
  }
  return group.basis === "spend"
    ? `${what}: only the first ${rupees(group.valuePaise)} of spending ${period} counts. Past that it earns less, or nothing.`
    : `${what}: pays at most ${rupees(group.valuePaise)} in rewards ${period}. Past that it pays nothing more.`;
}
