import type { Card } from "../schema/card.js";
import { parseCard } from "../schema/card.js";

/**
 * An indexed set of card rulesets, selected by transaction date. One file is
 * one immutable version, so a change in terms adds a version rather than
 * editing one and old transactions still evaluate under the old rules.
 */
export class CardRepository {
  private readonly byCard = new Map<string, Card[]>();

  constructor(cards: readonly Card[] = []) {
    for (const card of cards) this.add(card);
  }

  /** Validates and indexes a ruleset parsed from JSON. */
  static fromJson(documents: readonly unknown[]): CardRepository {
    return new CardRepository(documents.map(parseCard));
  }

  add(card: Card): void {
    const versions = this.byCard.get(card.cardId) ?? [];
    versions.push(card);
    // Newest first, so resolution finds the most recent applicable version.
    versions.sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
    this.byCard.set(card.cardId, versions);
  }

  /** The version in force for `cardId` on `isoDate`, if any. */
  resolve(cardId: string, isoDate: string): Card | undefined {
    const versions = this.byCard.get(cardId);
    if (!versions) return undefined;
    return versions.find(
      (v) => v.effectiveFrom <= isoDate && (v.effectiveTo === null || isoDate <= v.effectiveTo),
    );
  }

  /** Every card with a version in force on `isoDate`. */
  activeOn(isoDate: string): Card[] {
    const out: Card[] = [];
    for (const cardId of this.byCard.keys()) {
      const card = this.resolve(cardId, isoDate);
      if (card) out.push(card);
    }
    return out.sort((a, b) => a.cardId.localeCompare(b.cardId));
  }

  versionsOf(cardId: string): readonly Card[] {
    return this.byCard.get(cardId) ?? [];
  }

  get cardIds(): string[] {
    return [...this.byCard.keys()].sort();
  }

  /**
   * Overlapping effective windows, where two versions are in force on the same
   * day and the answer would depend on sort order.
   */
  findOverlaps(): Array<{ cardId: string; a: string; b: string }> {
    const problems: Array<{ cardId: string; a: string; b: string }> = [];
    for (const [cardId, versions] of this.byCard) {
      const ordered = [...versions].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
      for (let i = 1; i < ordered.length; i++) {
        const prev = ordered[i - 1];
        const cur = ordered[i];
        if (!prev || !cur) continue;
        if (prev.effectiveTo === null || cur.effectiveFrom <= prev.effectiveTo) {
          problems.push({ cardId, a: prev.effectiveFrom, b: cur.effectiveFrom });
        }
      }
    }
    return problems;
  }
}
