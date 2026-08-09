import { z } from "zod";

/**
 * Integer paise. ₹1 = 100 paise.
 *
 * Field names carry their unit (`limitPaise`, `limitUnits`) because unit
 * confusion silently produces a wrong number rather than an error.
 */
export type Paise = number;

/** Reward currency units — points, miles, or paise-of-cashback. Always integer. */
export type RewardUnits = number;

export const zPaise = z.number().int();
export const zNonNegPaise = z.number().int().min(0);
export const zUnits = z.number().int().min(0);

/** Basis points. 10_000 bps = 100%, so 3.5% is exactly 350. */
export const zBps = z.number().int().min(0);

export const zIsoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "expected an ISO civil date, YYYY-MM-DD");

/**
 * The window a cap or milestone accumulates over.
 *
 * `statement-cycle` and `membership-year` are anchored to the cardholder rather
 * than the calendar, so resolving them needs a CardInstance.
 */
export const zPeriod = z.enum([
  "per-transaction",
  "daily",
  "calendar-month",
  "statement-cycle",
  "calendar-quarter",
  "calendar-year",
  "membership-year",
  "lifetime",
]);
export type Period = z.infer<typeof zPeriod>;

export const zChannel = z.enum(["online", "offline", "international", "atm"]);
export type Channel = z.infer<typeof zChannel>;

/** The same card can earn differently swiped versus routed over UPI. */
export const zPaymentMode = z.enum([
  "card-swipe",
  "card-online",
  "card-tap",
  "upi-rupay-cc",
  "upi-bank",
  "debit-card",
  "net-banking",
  "wallet",
]);
export type PaymentMode = z.infer<typeof zPaymentMode>;

export const zNetwork = z.enum(["visa", "mastercard", "rupay", "amex", "diners"]);
export type Network = z.infer<typeof zNetwork>;

/** Closed enum, so two card files cannot spell the same category differently. */
export const zCategory = z.enum([
  "fuel",
  "groceries",
  "departmental-store",
  "dining",
  "travel-airline",
  "travel-hotel",
  "travel-general",
  "utilities",
  "telecom",
  "insurance",
  "education",
  "government",
  "rent",
  "wallet-load",
  "jewellery",
  "ecommerce",
  "entertainment",
  "movies",
  "healthcare",
  "apparel",
  "electronics",
  "cash-advance",
  "emi",
  "fees-and-charges",
  "other",
]);
export type Category = z.infer<typeof zCategory>;

/** An exact code ("5541") or an inclusive range ("5541-5599"), as T&Cs write them. */
export const zMccPattern = z
  .string()
  .regex(/^\d{4}(-\d{4})?$/, "expected an MCC like 5541 or a range like 5541-5599");

export function mccMatches(pattern: string, mcc: string): boolean {
  const dash = pattern.indexOf("-");
  if (dash === -1) return pattern === mcc;
  const lo = pattern.slice(0, dash);
  const hi = pattern.slice(dash + 1);
  return mcc >= lo && mcc <= hi;
}

/** GST on card fees and surcharges. Overridable per evaluation. */
export const DEFAULT_GST_BPS = 1800;
