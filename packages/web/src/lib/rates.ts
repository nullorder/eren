import { computeEarn, pickValuation, valueOfUnits, type Card, type EarnRule } from "@nullorder/eren";

/**
 * What a rule is worth as a percentage of spend.
 *
 * Measured by running a large amount through the engine rather than reading the
 * rate off the spec, because a rule's headline and its real rate are not the
 * same thing: a per-block rule pays nothing on the remainder, and a points rule
 * is only worth what its points redeem for. ₹1,00,000 is big enough that block
 * rounding does not distort the figure.
 */
const PROBE_PAISE = 10_000_000;

export function ruleRateBps(card: Card, rule: EarnRule): number {
  const base = card.earnRules.find((r) => r.id === card.baseRuleId);
  if (!base) return 0;
  const valuation = pickValuation(card);
  const rate = (spec: EarnRule["earn"]): number =>
    valueOfUnits(computeEarn(spec, PROBE_PAISE, base.earn).units, valuation);

  // An "add" rule pays on top of the base rather than instead of it, so its own
  // figure is the bonus, not the rate. Tata Neu's Croma rule is written as an
  // additional 3.5%, and a tile saying 3.5% would understate a 5% card.
  const value = rule.stacking === "add" && rule.id !== card.baseRuleId
    ? rate(rule.earn) + rate(base.earn)
    : rate(rule.earn);

  return Math.round((value / PROBE_PAISE) * 10_000);
}

export interface RateGroup {
  rateBps: number;
  label: string;
  /** The first rule's name, before "+N more" is appended. */
  subject: string;
  /** Further rules folded into this one because they pay the same rate. */
  extra: number;
  isBase: boolean;
}

/**
 * The card's rates, best first, with rules paying the same rate collapsed.
 *
 * Tata Neu Infinity has six partner rules all paying 5%, and six identical
 * tiles tell the reader nothing they did not learn from the first.
 */
export function rateGroups(card: Card): RateGroup[] {
  const base = card.baseRuleId;
  const scored = card.earnRules
    .map((rule) => ({ rule, rateBps: ruleRateBps(card, rule) }))
    .sort((a, b) => {
      if (a.rule.id === base) return 1;
      if (b.rule.id === base) return -1;
      return b.rateBps - a.rateBps;
    });

  const groups: RateGroup[] = [];
  for (const { rule, rateBps } of scored) {
    const isBase = rule.id === base;
    const existing = groups.find((g) => g.rateBps === rateBps && g.isBase === isBase);
    if (existing) {
      existing.extra += 1;
      const already = /\+(\d+) more$/.exec(existing.label);
      existing.label = already
        ? existing.label.replace(/\+\d+ more$/, `+${Number(already[1]) + 1} more`)
        : `${existing.label} +1 more`;
      continue;
    }
    const subject = isBase ? "Everything else" : chipLabel(rule.id);
    groups.push({ rateBps, isBase, label: subject, subject, extra: 0 });
  }
  return groups;
}

/**
 * A cap expressed in rupees, whichever basis it is written in.
 *
 * Returns null for a reward-units cap on a card whose unit has no agreed value,
 * because printing a bare number of points beside rupee figures would invite
 * the reader to compare them.
 */
export function capValuePaise(card: Card, cap: Card["caps"][number]): number | null {
  if (cap.basis === "spend") return cap.limitPaise;
  const valuation = pickValuation(card);
  return valueOfUnits(cap.limitUnits, valuation);
}

const PERIOD_WORDS: Record<string, string> = {
  "per-transaction": "a transaction",
  daily: "a day",
  "calendar-month": "a month",
  "statement-cycle": "a cycle",
  "calendar-quarter": "a quarter",
  "calendar-year": "a year",
  "membership-year": "a year",
  lifetime: "ever",
};

export function periodWord(period: string): string {
  return PERIOD_WORDS[period] ?? period.replace(/-/g, " ");
}

const ACRONYMS: Record<string, string> = {
  upi: "UPI",
  emi: "EMI",
  mcc: "MCC",
  gst: "GST",
  id: "ID",
  atm: "ATM",
  dcc: "DCC",
  hpcl: "HPCL",
  bpcl: "BPCL",
  iocl: "IOCL",
  irctc: "IRCTC",
  smartbuy: "SmartBuy",
};

/** "wallet-load" becomes "Wallet load", which is all a chip needs to say. */
export function chipLabel(id: string): string {
  const words = id.split("-").map((w, i) => {
    const known = ACRONYMS[w.toLowerCase()];
    if (known) return known;
    return i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w;
  });
  return words.join(" ");
}

/**
 * A cap's subject, without the period baked into its id.
 *
 * Cap ids carry the window ("smartbuy-monthly"), and the tile states the window
 * beside the figure, so left alone the label reads "Smartbuy monthly, a month".
 */
export function capSubject(id: string): string {
  const trimmed = id.replace(/-(monthly|daily|annual|yearly|quarterly|cycle|cap)$/, "");
  return chipLabel(trimmed || id);
}

export interface CapGroup {
  key: string;
  valuePaise: number | null;
  subject: string;
  basis: "spend" | "rewards";
  /** Further caps folded into this one because they share its figure. */
  extra: number;
  label: string;
  compactLabel: string;
  period: string;
}

/**
 * Caps sharing a figure, a window and a basis, collapsed into one.
 *
 * Tata Neu Infinity carries 21 caps, most of them a fair-usage ceiling repeated
 * per brand at the same amount. Twenty-one bubbles is not more information than
 * ten, it is the same information spread thinner.
 */
export function capGroups(card: Card): CapGroup[] {
  const groups: CapGroup[] = [];
  for (const cap of card.caps) {
    const valuePaise = capValuePaise(card, cap);
    const basis: CapGroup["basis"] = cap.basis === "spend" ? "spend" : "rewards";
    const key = `${valuePaise}|${cap.period}|${basis}`;
    const existing = groups.find((g) => g.key === key);
    if (existing) {
      existing.extra += 1;
      const more = /\+(\d+) more/.exec(existing.label);
      existing.label = more
        ? existing.label.replace(/\+\d+ more/, `+${Number(more[1]) + 1} more`)
        : existing.label.replace(` ${basis},`, ` +1 more ${basis},`);
      const moreC = /\+(\d+)\b/.exec(existing.compactLabel);
      existing.compactLabel = moreC
        ? existing.compactLabel.replace(/\+\d+\b/, `+${Number(moreC[1]) + 1}`)
        : `${existing.compactLabel} +1`;
      continue;
    }
    groups.push({
      key,
      valuePaise,
      subject: capSubject(cap.id),
      basis,
      extra: 0,
      period: cap.period,
      label: `${capSubject(cap.id)} ${basis}, ${periodWord(cap.period)}`,
      compactLabel: `${capSubject(cap.id)} · ${basis}/${periodShort(cap.period)}`,
    });
  }
  return groups.sort((a, b) => (b.valuePaise ?? 0) - (a.valuePaise ?? 0));
}

const PERIOD_SHORT: Record<string, string> = {
  "per-transaction": "per txn",
  daily: "day",
  "calendar-month": "mo",
  "statement-cycle": "cycle",
  "calendar-quarter": "qtr",
  "calendar-year": "yr",
  "membership-year": "yr",
  lifetime: "ever",
};

/** "calendar-month" as "mo": bubble labels have no room for a clause. */
export function periodShort(period: string): string {
  return PERIOD_SHORT[period] ?? period.replace(/-/g, " ");
}
