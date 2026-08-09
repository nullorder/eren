import type { Conditions } from "../schema/conditions.js";
import { mccMatches } from "../schema/primitives.js";
import type {
  Category,
  Channel,
  Network,
  PaymentMode,
} from "../schema/primitives.js";
import type { MatchOutcome, Transaction } from "../types.js";
import { dayOfWeek, formatCivil, parseCivil, type CivilDate } from "./civil.js";

export interface NormalizedTransaction {
  readonly raw: Transaction;
  readonly date: CivilDate;
  readonly isoDate: string;
  readonly amountPaise: number;
  readonly channel: Channel;
  readonly paymentMode: PaymentMode;
  readonly settlement: "domestic" | "foreign";
  readonly mcc: string | null;
  readonly merchantId: string | null;
  readonly category: Category | null;
  readonly categorySource: "explicit" | "mcc" | "unknown";
  readonly network: Network | null;
  readonly dow: number;
  /** Null when the caller did not say; an empty array asserts none. */
  readonly traits: readonly string[] | null;
}

export interface NormalizeInput {
  transaction: Transaction;
  cardNetworks: readonly Network[];
  instanceNetwork?: Network | undefined;
  instanceTraits?: readonly string[] | undefined;
  mccCategories?: ReadonlyMap<string, Category> | undefined;
}

/**
 * Fills in what can be derived and records how, since a category guessed from
 * an MCC is weaker evidence than one the caller supplied.
 */
export function normalize(input: NormalizeInput): NormalizedTransaction {
  const t = input.transaction;
  const mcc = t.mcc ?? null;

  let category: Category | null = t.category ?? null;
  let categorySource: NormalizedTransaction["categorySource"] = category
    ? "explicit"
    : "unknown";
  if (category === null && mcc !== null && input.mccCategories) {
    const derived = input.mccCategories.get(mcc);
    if (derived !== undefined) {
      category = derived;
      categorySource = "mcc";
    }
  }

  // A single-network product implies its network; a multi-network one does not.
  const network =
    input.instanceNetwork ??
    (input.cardNetworks.length === 1 ? (input.cardNetworks[0] ?? null) : null);

  const date = parseCivil(t.date);

  return {
    raw: t,
    date,
    isoDate: formatCivil(date),
    amountPaise: t.amountPaise,
    channel: t.channel,
    paymentMode: t.paymentMode,
    settlement: t.settlement ?? "domestic",
    mcc,
    merchantId: t.merchantId ?? null,
    category,
    categorySource,
    network,
    dow: dayOfWeek(date),
    traits: input.instanceTraits ?? null,
  };
}

export interface MatchResult {
  outcome: MatchOutcome;
  /** Transaction fields that would have settled an indeterminate match. */
  missing: string[];
}

const MATCHED: MatchResult = { outcome: "match", missing: [] };

/**
 * Evaluates a condition set against a transaction.
 *
 * A definitive mismatch beats a missing field: if the rule needs an online
 * transaction and this one was in a shop, an unknown MCC is irrelevant. Missing
 * fields only make the result indeterminate, which callers report but never apply.
 */
export function matches(cond: Conditions, t: NormalizedTransaction): MatchResult {
  const missing = new Set<string>();
  let indeterminate = false;

  const need = (field: string) => {
    missing.add(field);
    indeterminate = true;
  };

  if (cond.mcc) {
    if (t.mcc === null) {
      need("mcc");
    } else {
      const { include, exclude } = cond.mcc;
      if (exclude?.some((p) => mccMatches(p, t.mcc as string))) return noMatch();
      if (include && !include.some((p) => mccMatches(p, t.mcc as string))) return noMatch();
    }
  }

  if (cond.categories) {
    if (t.category === null) {
      need("category");
    } else {
      const { include, exclude } = cond.categories;
      if (exclude?.includes(t.category)) return noMatch();
      if (include && !include.includes(t.category)) return noMatch();
    }
  }

  if (cond.merchants) {
    if (t.merchantId === null) {
      need("merchantId");
    } else {
      const { include, exclude } = cond.merchants;
      if (exclude?.includes(t.merchantId)) return noMatch();
      if (include && !include.includes(t.merchantId)) return noMatch();
    }
  }

  if (cond.traits) {
    if (t.traits === null) {
      need("traits");
    } else {
      const { include, exclude } = cond.traits;
      if (exclude?.some((trait) => (t.traits as readonly string[]).includes(trait))) {
        return noMatch();
      }
      if (include && !include.some((trait) => (t.traits as readonly string[]).includes(trait))) {
        return noMatch();
      }
    }
  }

  if (cond.channels && !cond.channels.includes(t.channel)) return noMatch();
  if (cond.paymentModes && !cond.paymentModes.includes(t.paymentMode)) return noMatch();
  if (cond.settlement && cond.settlement !== t.settlement) return noMatch();

  if (cond.networks) {
    if (t.network === null) {
      need("network");
    } else if (!cond.networks.includes(t.network)) {
      return noMatch();
    }
  }

  if (cond.amountPaise) {
    const { min, max } = cond.amountPaise;
    if (min !== undefined && t.amountPaise < min) return noMatch();
    if (max !== undefined && t.amountPaise > max) return noMatch();
  }

  if (cond.daysOfWeek && !cond.daysOfWeek.includes(t.dow)) return noMatch();

  if (cond.dateRange) {
    const { from, to } = cond.dateRange;
    if (from !== undefined && t.isoDate < from) return noMatch();
    if (to !== undefined && t.isoDate > to) return noMatch();
  }

  if (indeterminate) {
    return { outcome: "indeterminate", missing: [...missing].sort() };
  }
  return MATCHED;
}

function noMatch(): MatchResult {
  return { outcome: "no-match", missing: [] };
}
