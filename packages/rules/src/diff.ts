import type { Card } from "@nullorder/eren";

/**
 * A semantic difference between two versions of a card's terms.
 *
 * When an issuer changes something, the useful question is which rule, cap or
 * fee moved, not which JSON lines moved. This is what an update to a card
 * produces, and what a reviewer has to approve.
 */
export interface DiffEntry {
  change: "added" | "removed" | "changed";
  /** "fees", "earn rule", "cap", and so on. */
  scope: string;
  /** The id of the collection member, where the scope has members. */
  id?: string;
  label?: string;
  /** The field path within the member, for a change. */
  field?: string;
  before?: unknown;
  after?: unknown;
}

export function diffCards(before: Card, after: Card): DiffEntry[] {
  const entries: DiffEntry[] = [];

  compareFields(entries, "card", {
    status: [before.status, after.status],
    asOf: [before.asOf, after.asOf],
    verification: [before.provenance.verification, after.provenance.verification],
    effectiveTo: [before.effectiveTo, after.effectiveTo],
  });

  compareFields(entries, "fees", {
    joiningPaise: [before.fees.joiningPaise, after.fees.joiningPaise],
    annualPaise: [before.fees.annualPaise, after.fees.annualPaise],
    annualFeeWaiverSpendPaise: [
      before.fees.annualFeeWaiverSpendPaise,
      after.fees.annualFeeWaiverSpendPaise,
    ],
    forexMarkupBps: [before.fees.forexMarkupBps, after.fees.forexMarkupBps],
  });

  compareMembers(entries, "earn rule", before.earnRules, after.earnRules);
  compareMembers(entries, "cap", before.caps, after.caps);
  compareMembers(entries, "exclusion", before.exclusions, after.exclusions);
  compareMembers(entries, "adjustment", before.adjustments, after.adjustments);
  compareMembers(entries, "milestone", before.milestones, after.milestones);
  compareMembers(entries, "benefit", before.benefits, after.benefits);
  compareMembers(entries, "valuation", before.rewardCurrency.valuations, after.rewardCurrency.valuations);

  return entries;
}

function compareFields(
  out: DiffEntry[],
  scope: string,
  fields: Record<string, [unknown, unknown]>,
): void {
  for (const [field, [before, after]] of Object.entries(fields)) {
    if (same(before, after)) continue;
    out.push({ change: "changed", scope, field, before, after });
  }
}

function compareMembers(
  out: DiffEntry[],
  scope: string,
  before: ReadonlyArray<{ id: string; label?: string }>,
  after: ReadonlyArray<{ id: string; label?: string }>,
): void {
  const beforeById = new Map(before.map((m) => [m.id, m]));
  const afterById = new Map(after.map((m) => [m.id, m]));

  for (const [id, member] of afterById) {
    if (beforeById.has(id)) continue;
    out.push({ change: "added", scope, id, ...(member.label ? { label: member.label } : {}) });
  }
  for (const [id, member] of beforeById) {
    if (afterById.has(id)) continue;
    out.push({ change: "removed", scope, id, ...(member.label ? { label: member.label } : {}) });
  }
  for (const [id, beforeMember] of beforeById) {
    const afterMember = afterById.get(id);
    if (!afterMember) continue;
    const a = flatten(beforeMember as Record<string, unknown>);
    const b = flatten(afterMember as Record<string, unknown>);
    for (const field of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (same(a[field], b[field])) continue;
      out.push({
        change: "changed",
        scope,
        id,
        field,
        ...(a[field] !== undefined ? { before: a[field] } : {}),
        ...(b[field] !== undefined ? { after: b[field] } : {}),
      });
    }
  }
}

/** Flattens nested objects so a changed rate reads as `earn.rateBps`. */
function flatten(value: Record<string, unknown>, prefix = ""): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, inner] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (inner !== null && typeof inner === "object" && !Array.isArray(inner)) {
      Object.assign(out, flatten(inner as Record<string, unknown>, path));
    } else {
      out[path] = inner;
    }
  }
  return out;
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** True when the change alters what a cardholder earns or pays. */
export function isMaterial(entry: DiffEntry): boolean {
  if (entry.scope === "card" && (entry.field === "asOf" || entry.field === "verification")) {
    return false;
  }
  return !(entry.field === "label" || entry.field === "note" || entry.field === "description");
}
