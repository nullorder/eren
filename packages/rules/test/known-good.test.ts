import { evaluate } from "@nullorder/eren";
import { describe, expect, it } from "vitest";
import { ledgerFor } from "../src/cases.js";
import { loadCaseFiles, loadMccCategories, loadRepository } from "../src/load.js";

/**
 * The accuracy suite: each shipped ruleset checked case by case. When an issuer
 * changes its terms, a case here should go red before any user sees it.
 */
const repository = loadRepository();
const mccCategories = loadMccCategories();
const caseFiles = loadCaseFiles();

describe("known-good cases", () => {
  it("ships at least one case file", () => {
    expect(caseFiles.length).toBeGreaterThan(0);
  });

  for (const { file, path } of caseFiles) {
    describe(`${file.cardId} @ ${file.effectiveFrom}`, () => {
      const card = repository
        .versionsOf(file.cardId)
        .find((v) => v.effectiveFrom === file.effectiveFrom);

      it("names a ruleset version that exists", () => {
        expect(card, `${path} targets a version no card file defines`).toBeDefined();
      });

      if (!card) return;

      for (const testCase of file.cases) {
        it(`${testCase.id}: ${testCase.description}`, () => {
          const result = evaluate(card, testCase.transaction, {
            instance: testCase.instance,
            ledger: ledgerFor(testCase.ledger),
            valuationId: testCase.valuationId,
            today: testCase.today,
            mccCategories,
          });

          const want = testCase.expect;

          if (want.units !== undefined) expect(result.units).toBe(want.units);
          if (want.rupeeValuePaise !== undefined) {
            expect(result.rupeeValuePaise).toBe(want.rupeeValuePaise);
          }
          if (want.netValuePaise !== undefined) {
            expect(result.netValuePaise).toBe(want.netValuePaise);
          }
          if (want.effectiveRateBps !== undefined) {
            expect(result.effectiveRateBps).toBe(want.effectiveRateBps);
          }
          if (want.appliedRuleIds !== undefined) {
            expect(result.breakdown.map((l) => l.ruleId)).toEqual(want.appliedRuleIds);
          }
          if (want.exclusionIds !== undefined) {
            expect(result.exclusionsHit.map((e) => e.exclusionId)).toEqual(want.exclusionIds);
          }
          if (want.unresolvedIds !== undefined) {
            expect(result.unresolved.map((u) => u.id).sort()).toEqual(
              [...want.unresolvedIds].sort(),
            );
          }
          if (want.cappedBy !== undefined) {
            const capped = [...new Set(result.breakdown.flatMap((l) => l.cappedBy))].sort();
            expect(capped).toEqual([...want.cappedBy].sort());
          }
          if (want.confidenceLevel !== undefined) {
            expect(result.confidence.level).toBe(want.confidenceLevel);
          }
          if (want.adjustmentNetPaise !== undefined) {
            const total = result.adjustments.reduce((sum, a) => sum + a.netPaise, 0);
            expect(total).toBe(want.adjustmentNetPaise);
          }
        });

        it(`${testCase.id}: evaluates inside the version's effective window`, () => {
          const date = testCase.transaction.date;
          expect(date >= card.effectiveFrom).toBe(true);
          if (card.effectiveTo !== null) expect(date <= card.effectiveTo).toBe(true);
        });
      }
    });
  }
});
