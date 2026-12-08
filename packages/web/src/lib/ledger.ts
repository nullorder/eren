import {
  parseCivil,
  periodKey,
  type Card,
  type CardInstance,
  type EvaluationResult,
  type Ledger,
  type MilestoneProgress,
} from "@nullorder/eren";

/**
 * A ledger that fills itself in as transactions are evaluated, so a simulated
 * year sees caps bite the way a real one would.
 *
 * The engine reports an untracked cap rather than assuming it empty, which is
 * right for a single lookup but would badly overstate a year: a card capped at
 * 1,000 points a month would appear to pay its accelerated rate on all twelve
 * months of spend. Feeding each result back in is what makes the annual figure
 * honest, and it is why the caps on this card are reported as tracked.
 */
export class AccumulatingLedger implements Ledger {
  private readonly caps = new Map<string, number>();
  private readonly milestones = new Map<string, MilestoneProgress>();
  private readonly adjustments = new Map<string, number>();

  constructor(
    private readonly card: Card,
    private readonly instance: CardInstance | undefined,
  ) {}

  capConsumed(capId: string, key: string): number | undefined {
    return this.caps.get(`${capId}|${key}`) ?? 0;
  }

  milestoneProgress(milestoneId: string, key: string): MilestoneProgress | undefined {
    return (
      this.milestones.get(`${milestoneId}|${key}`) ?? {
        spendPaise: 0,
        txnCount: 0,
        timesAwarded: 0,
      }
    );
  }

  adjustmentConsumed(adjustmentId: string, key: string): number | undefined {
    return this.adjustments.get(`${adjustmentId}|${key}`) ?? 0;
  }

  /**
   * Records what one evaluated transaction consumed. Caps are credited in their
   * own basis — a reward-units cap counts the units awarded by the rules it
   * governs, a spend cap counts the spend those rules earned on.
   */
  record(result: EvaluationResult, date: string): void {
    for (const cap of result.capStatus) {
      if (cap.periodKey === null || cap.period === "per-transaction") continue;
      const governed = this.rulesUnder(cap.capId);
      const lines = result.breakdown.filter((l) => governed === null || governed.has(l.ruleId));
      const used =
        cap.basis === "reward-units"
          ? lines.reduce((n, l) => n + l.units, 0)
          : lines.reduce((n, l) => n + l.eligiblePaise, 0);
      this.add(this.caps, `${cap.capId}|${cap.periodKey}`, used);
    }

    // Adjustment lines carry no period key, so it is recomputed from the
    // card's own declaration the same way the engine does.
    const civil = parseCivil(date);
    for (const adj of this.card.adjustments) {
      if (!adj.periodCap) continue;
      const key = periodKey(adj.periodCap.period, civil, this.instance);
      if (key === null) continue;
      const line = result.adjustments.find((a) => a.adjustmentId === adj.id);
      if (line) this.add(this.adjustments, `${adj.id}|${key}`, line.amountPaise);
    }

    // The engine's `progress` is already this transaction's contribution added
    // to what the ledger reported, with the milestone's own conditions and any
    // no-milestone-credit exclusion applied. Adding the raw amount here instead
    // would credit spend the issuer excludes — which is exactly what Axis Select
    // stops counting from 1 October 2026.
    for (const m of result.milestones) {
      if (m.periodKey === null || m.progress === null) continue;
      const key = `${m.milestoneId}|${m.periodKey}`;
      const prev = this.milestones.get(key) ?? { spendPaise: 0, txnCount: 0, timesAwarded: 0 };
      const spend = this.card.milestones.find((ms) => ms.id === m.milestoneId);
      const isSpend = spend?.threshold.kind === "spend";
      this.milestones.set(key, {
        spendPaise: isSpend ? m.progress : (prev.spendPaise ?? 0),
        txnCount: isSpend ? (prev.txnCount ?? 0) + 1 : m.progress,
        timesAwarded: (prev.timesAwarded ?? 0) + (m.awardedThisTransaction ? 1 : 0),
      });
    }
  }

  /** Rule ids a cap governs, or null when it applies to the whole card. */
  private rulesUnder(capId: string): Set<string> | null {
    const cap = this.card.caps.find((c) => c.id === capId);
    if (!cap || cap.appliesTo === "card") return null;
    return new Set(cap.appliesTo);
  }

  private add(map: Map<string, number>, key: string, amount: number): void {
    if (amount > 0) map.set(key, (map.get(key) ?? 0) + amount);
  }
}
