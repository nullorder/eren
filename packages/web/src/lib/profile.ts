import type { Category, PaymentMode } from "@nullorder/eren";

/**
 * A month of spending, described well enough to evaluate honestly.
 *
 * `txnsPerMonth` is not decoration. Splitting a month's fuel into four fills
 * rather than one changes the answer on most cards, because surcharge waivers
 * are written as per-transaction bands — HDFC's runs from ₹400 to ₹5,000, so a
 * single ₹5,000 monthly fill earns one waiver and four ₹1,250 fills earn four.
 * A calculator that models a category as one large transaction gets this wrong
 * in the cardholder's disfavour and never says so.
 */
export interface SpendLine {
  category: Category;
  /**
   * A representative merchant category code, where one exists.
   *
   * This is not decoration either. The accelerator audit moved several issuers'
   * rules onto the codes they actually publish — SBI's grocery rate is 5411
   * alone, not this repository's wider `groceries` — so a profile that supplies
   * only a category leaves those rules undecided and understates the card. The
   * code below is the most typical of the category, chosen so the common case
   * resolves; a cardholder shopping at a code outside the issuer's list would
   * do worse, which is what the card page's undecided rows are for.
   */
  mcc?: string;
  monthlyPaise: number;
  txnsPerMonth: number;
  channel: "online" | "offline";
  paymentMode: PaymentMode;
  /** Shown to the user; also what the merchant-mapping backlog will key on. */
  label: string;
}

export interface SpendProfile {
  id: string;
  label: string;
  lines: SpendLine[];
}

const rupees = (n: number): number => n * 100;

/**
 * The default assumption, and the reason the label "assumes ₹50,000/month" has
 * to stay visible: every rupee figure on the site is a function of it.
 */
export const DEFAULT_PROFILE: SpendProfile = {
  id: "balanced-50k",
  label: "Balanced, ₹50,000/month",
  lines: [
    { category: "groceries", mcc: "5411", monthlyPaise: rupees(8000), txnsPerMonth: 4, channel: "offline", paymentMode: "card-swipe", label: "Groceries" },
    { category: "ecommerce", monthlyPaise: rupees(7000), txnsPerMonth: 4, channel: "online", paymentMode: "card-online", label: "Online shopping" },
    { category: "dining", mcc: "5812", monthlyPaise: rupees(6000), txnsPerMonth: 6, channel: "offline", paymentMode: "card-swipe", label: "Dining" },
    { category: "fuel", mcc: "5541", monthlyPaise: rupees(5000), txnsPerMonth: 4, channel: "offline", paymentMode: "card-swipe", label: "Fuel" },
    { category: "travel-general", mcc: "4722", monthlyPaise: rupees(5000), txnsPerMonth: 1, channel: "online", paymentMode: "card-online", label: "Travel" },
    { category: "utilities", mcc: "4900", monthlyPaise: rupees(4000), txnsPerMonth: 2, channel: "online", paymentMode: "card-online", label: "Utilities" },
    { category: "apparel", mcc: "5651", monthlyPaise: rupees(3000), txnsPerMonth: 2, channel: "offline", paymentMode: "card-swipe", label: "Apparel" },
    { category: "insurance", mcc: "6300", monthlyPaise: rupees(3000), txnsPerMonth: 1, channel: "online", paymentMode: "card-online", label: "Insurance" },
    { category: "entertainment", mcc: "7999", monthlyPaise: rupees(2000), txnsPerMonth: 2, channel: "online", paymentMode: "card-online", label: "Entertainment" },
    { category: "healthcare", mcc: "8011", monthlyPaise: rupees(2000), txnsPerMonth: 1, channel: "offline", paymentMode: "card-swipe", label: "Healthcare" },
    { category: "telecom", mcc: "4814", monthlyPaise: rupees(1500), txnsPerMonth: 1, channel: "online", paymentMode: "card-online", label: "Telecom" },
    { category: "other", mcc: "5999", monthlyPaise: rupees(3500), txnsPerMonth: 4, channel: "offline", paymentMode: "card-swipe", label: "Everything else" },
  ],
};

export function monthlyTotalPaise(profile: SpendProfile): number {
  return profile.lines.reduce((n, l) => n + l.monthlyPaise, 0);
}

/** Rescales every line proportionally to hit a new monthly total. */
export function scaleProfile(profile: SpendProfile, targetMonthlyPaise: number): SpendProfile {
  const current = monthlyTotalPaise(profile);
  if (current === 0) return profile;
  const factor = targetMonthlyPaise / current;
  return {
    ...profile,
    lines: profile.lines.map((l) => ({ ...l, monthlyPaise: Math.round(l.monthlyPaise * factor) })),
  };
}
