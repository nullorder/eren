import type { Adjustment, Card } from "../schema/card.js";
import type { AdjustmentLine, CardInstance, Ledger, UnresolvedLine } from "../types.js";
import { matches, type NormalizedTransaction } from "./match.js";
import { periodKey } from "./period.js";

const BPS = 10_000;

/**
 * Costs and savings outside the reward currency that still change the rupee
 * answer: a fuel surcharge waiver, a rent-payment fee, a forex markup.
 */
export function applyAdjustments(
  card: Card,
  t: NormalizedTransaction,
  instance: CardInstance | undefined,
  ledger: Ledger | undefined,
  gstBps: number,
): { lines: AdjustmentLine[]; unresolved: UnresolvedLine[] } {
  const lines: AdjustmentLine[] = [];
  const unresolved: UnresolvedLine[] = [];

  for (const adj of allAdjustments(card)) {
    const m = matches(adj.when, t);
    if (m.outcome === "no-match") continue;
    if (m.outcome === "indeterminate") {
      unresolved.push({
        kind: "adjustment",
        id: adj.id,
        label: adj.label,
        missing: m.missing,
      });
      continue;
    }

    if (adj.minTxnPaise !== undefined && t.amountPaise < adj.minTxnPaise) continue;
    if (adj.maxTxnPaise !== undefined && t.amountPaise > adj.maxTxnPaise) continue;

    let amount =
      adj.calc.kind === "percent"
        ? Math.floor((t.amountPaise * adj.calc.rateBps) / BPS)
        : adj.calc.paise;
    let capped = false;

    if (adj.perTxnCapPaise !== undefined && amount > adj.perTxnCapPaise) {
      amount = adj.perTxnCapPaise;
      capped = true;
    }

    if (adj.periodCap) {
      const key = periodKey(adj.periodCap.period, t.date, instance);
      const consumed = ledger && key !== null ? ledger.adjustmentConsumed(adj.id, key) : undefined;
      // Untracked period caps are left unenforced rather than assumed empty.
      if (consumed !== undefined) {
        const remaining = Math.max(0, adj.periodCap.limitPaise - consumed);
        if (amount > remaining) {
          amount = remaining;
          capped = true;
        }
      }
    }

    if (amount <= 0) continue;

    // The flag is symmetric: it grosses a cost up and a saving too. Whether a
    // waiver actually returns the tax is the issuer's call, not the engine's —
    // and every Indian issuer that states a position keeps it, so the fuel
    // waivers in the rules package all set this false.
    const gst = adj.gstApplicable ? Math.floor((amount * gstBps) / BPS) : 0;
    const gross = amount + gst;

    lines.push({
      adjustmentId: adj.id,
      label: adj.label,
      direction: adj.direction,
      amountPaise: amount,
      gstPaise: gst,
      netPaise: adj.direction === "saving" ? gross : -gross,
      capped,
    });
  }

  return { lines, unresolved };
}

/**
 * Declared adjustments plus the forex markup synthesised from
 * `fees.forexMarkupBps`, which is required so it cannot be forgotten.
 */
function allAdjustments(card: Card): Adjustment[] {
  const declared = card.adjustments;
  if (card.fees.forexMarkupBps <= 0) return declared;
  const synthesised: Adjustment = {
    id: "forex-markup",
    label: `Foreign currency markup (${(card.fees.forexMarkupBps / 100).toFixed(2)}%)`,
    direction: "cost",
    when: { settlement: "foreign" },
    calc: { kind: "percent", rateBps: card.fees.forexMarkupBps },
    gstApplicable: true,
  };
  return [...declared, synthesised];
}
