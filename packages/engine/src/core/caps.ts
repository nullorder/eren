import type { Cap, EarnRule } from "../schema/card.js";
import type { CapStatusLine, CardInstance, Ledger } from "../types.js";
import type { CivilDate } from "./civil.js";
import { isSelfContained, periodKey } from "./period.js";

interface CapRuntime {
  cap: Cap;
  key: string | null;
  tracked: boolean;
  limit: number;
  consumed: number | null;
  /** Budget left for this evaluation, or null when the cap is not enforceable. */
  remaining: number | null;
  binding: boolean;
}

/**
 * Tracks cap budgets across one evaluation. A cap the engine cannot measure is
 * reported as untracked rather than assumed empty or assumed full.
 */
export class CapBook {
  private readonly runtimes = new Map<string, CapRuntime>();

  constructor(
    caps: readonly Cap[],
    date: CivilDate,
    instance: CardInstance | undefined,
    ledger: Ledger | undefined,
  ) {
    for (const cap of caps) {
      const key = periodKey(cap.period, date, instance);
      const limit = cap.basis === "reward-units" ? cap.limitUnits : cap.limitPaise;

      // A per-transaction cap starts empty, so it needs no stored state.
      let consumed: number | null = null;
      if (isSelfContained(cap.period)) {
        consumed = 0;
      } else if (ledger && key !== null) {
        consumed = ledger.capConsumed(cap.id, key) ?? null;
      }

      this.runtimes.set(cap.id, {
        cap,
        key,
        tracked: consumed !== null,
        limit,
        consumed,
        remaining: consumed === null ? null : Math.max(0, limit - consumed),
        binding: false,
      });
    }
  }

  /**
   * Caps constraining a rule. The link may be declared from either side, and
   * card-wide caps apply to everything.
   */
  forRule(rule: EarnRule): CapRuntime[] {
    const out: CapRuntime[] = [];
    for (const rt of this.runtimes.values()) {
      const applies =
        rt.cap.appliesTo === "card" ||
        rt.cap.appliesTo.includes(rule.id) ||
        rule.capIds.includes(rt.cap.id);
      if (applies) out.push(rt);
    }
    return out;
  }

  /**
   * Clamps `amount` to what the enforceable caps of `basis` still allow and
   * debits them. Returns the allowed amount and which caps did the clamping.
   */
  allocate(
    runtimes: readonly CapRuntime[],
    basis: "reward-units" | "spend",
    amount: number,
  ): { allowed: number; clampedBy: string[]; overflow: "no-earn" | "base-rate" | null } {
    let allowed = amount;
    const clampedBy: string[] = [];
    let overflow: "no-earn" | "base-rate" | null = null;

    for (const rt of runtimes) {
      if (rt.cap.basis !== basis || rt.remaining === null) continue;
      if (rt.remaining < allowed) {
        allowed = rt.remaining;
        clampedBy.push(rt.cap.id);
        // The binding cap governs the excess, so a tighter one overwrites this.
        overflow = rt.cap.overflow;
        rt.binding = true;
      }
    }

    for (const rt of runtimes) {
      if (rt.cap.basis !== basis || rt.remaining === null) continue;
      rt.remaining = Math.max(0, rt.remaining - allowed);
    }

    return { allowed, clampedBy, overflow };
  }

  status(): CapStatusLine[] {
    return [...this.runtimes.values()].map((rt) => ({
      capId: rt.cap.id,
      label: rt.cap.label,
      basis: rt.cap.basis,
      period: rt.cap.period,
      periodKey: rt.key,
      limit: rt.limit,
      consumed: rt.consumed,
      remaining: rt.remaining,
      tracked: rt.tracked,
      bindingOnThisTransaction: rt.binding,
      overflow: rt.cap.overflow,
    }));
  }

  /** True when some cap exists whose consumption is not being tracked. */
  hasUntracked(): boolean {
    for (const rt of this.runtimes.values()) if (!rt.tracked) return true;
    return false;
  }
}

export type { CapRuntime };
