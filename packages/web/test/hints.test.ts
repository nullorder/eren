import { describe, expect, it } from "vitest";
import { CARDS } from "../src/generated/cards.js";
import { annualOutcome } from "../src/lib/annual.js";
import { RULES_YEAR } from "../src/lib/asOf.js";
import { capHint, feeHint, netHint, openHint, rateGroupHint, rateHint } from "../src/lib/hints.js";
import { DEFAULT_PROFILE } from "../src/lib/profile.js";
import { capGroups, rateGroups } from "../src/lib/rates.js";

/**
 * Every bubble's explanation is assembled from figures, so a missing value
 * shows up as "NaN" or "undefined" in a sentence a reader takes at its word.
 */
describe("bubble hints", () => {
  it("reads as a finished sentence on every card", () => {
    for (const { card } of CARDS) {
      const outcome = annualOutcome(card, DEFAULT_PROFILE, { year: RULES_YEAR });
      const hints = [
        netHint(card, outcome),
        rateHint(outcome),
        feeHint(card, outcome),
        openHint(card.provenance.openQuestions.length),
        ...rateGroups(card).map(rateGroupHint),
        ...capGroups(card).map(capHint),
      ];
      for (const hint of hints) {
        expect(hint, card.cardId).toMatch(/\.$/);
        expect(hint, card.cardId).not.toMatch(/NaN|undefined|null|\s\s/);
      }
    }
  });

  it("says when the fee is waived and when it is charged", () => {
    for (const { card } of CARDS) {
      const outcome = annualOutcome(card, DEFAULT_PROFILE, { year: RULES_YEAR });
      const net = netHint(card, outcome);
      if (outcome.feeWaived) expect(net).toContain("waived");
      else if (outcome.feePaise > 0) expect(net).toContain("annual fee comes off");
    }
  });
});
