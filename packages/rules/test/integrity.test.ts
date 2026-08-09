import { parseCard } from "@eren/engine";
import { describe, expect, it } from "vitest";
import { isPublishable, publishIssues } from "../src/publish.js";
import { loadCardFiles, loadCaseFiles, loadMccCategories, loadRepository } from "../src/load.js";

const TODAY = "2026-08-09";

describe("rules repository integrity", () => {
  it("loads every card file against the schema", () => {
    // loadCardFiles throws with the offending path, so this failing is a
    // pointer to the exact file to fix.
    expect(loadCardFiles().length).toBeGreaterThan(0);
  });

  it("keeps filenames and directories in step with the ruleset inside", () => {
    for (const { card, path } of loadCardFiles()) {
      expect(path).toContain(card.cardId);
      expect(path.endsWith(`${card.effectiveFrom}.json`)).toBe(true);
    }
  });

  it("has no card with two versions in force at once", () => {
    // Overlapping windows make the answer depend on sort order, which is
    // exactly the kind of silent wrongness that has to be caught before
    // publish rather than debugged from a user report.
    expect(loadRepository().findOverlaps()).toEqual([]);
  });

  it("loads a valid MCC to category map", () => {
    const map = loadMccCategories();
    expect(map.get("5541")).toBe("fuel");
    expect(map.get("5812")).toBe("dining");
    expect(map.size).toBeGreaterThan(50);
  });

  it("has a case file for every card", () => {
    const cardIds = new Set(loadRepository().cardIds);
    const covered = new Set(loadCaseFiles().map((c) => c.file.cardId));
    expect([...cardIds].filter((id) => !covered.has(id))).toEqual([]);
  });
});

describe("publish gate", () => {
  const cases = loadCaseFiles();

  it("blocks every card currently in the repository, because all of them are drafts", () => {
    for (const { card } of loadCardFiles()) {
      const cardCases = cases.find((c) => c.file.cardId === card.cardId)?.file.cases ?? [];
      const issues = publishIssues(card, cardCases, TODAY);
      expect(isPublishable(issues), `${card.cardId} should not be publishable yet`).toBe(false);
      expect(issues.map((i) => i.code)).toContain("unverified");
      expect(issues.map((i) => i.code)).toContain("no-sources");
      // Their cases only restate the engine's own arithmetic, which is not
      // evidence that the rules match the issuer's terms.
      expect(issues.map((i) => i.code)).toContain("no-evidenced-cases");
    }
  });

  it("passes a card whose terms are cited and evidenced", () => {
    const { card } = loadCardFiles()[0]!;
    const verified = parseCard({
      ...JSON.parse(JSON.stringify(card)),
      asOf: TODAY,
      provenance: {
        sources: [
          {
            url: "https://example.com/terms",
            title: "Most Important Terms and Conditions",
            retrievedAt: TODAY,
          },
        ],
        verification: "statement-verified",
      },
    });

    const issues = publishIssues(
      verified,
      [
        {
          id: "checked",
          description: "Read from the issuer's terms.",
          basis: "issuer-terms",
          source: "https://example.com/terms clause 4.2",
          transaction: {
            amountPaise: 100000,
            date: TODAY,
            channel: "offline",
            paymentMode: "card-swipe",
          },
          expect: { units: 10 },
        },
      ],
      TODAY,
    );

    expect(isPublishable(issues)).toBe(true);
  });

  it("blocks a ruleset nobody has re-checked in over a year", () => {
    const { card } = loadCardFiles()[0]!;
    const old = parseCard({
      ...JSON.parse(JSON.stringify(card)),
      asOf: "2025-01-01",
      provenance: {
        sources: [
          { url: "https://example.com/terms", title: "Terms", retrievedAt: "2025-01-01" },
        ],
        verification: "statement-verified",
      },
    });

    const issues = publishIssues(
      old,
      [
        {
          id: "checked",
          description: "Read from the issuer's terms.",
          basis: "issuer-terms",
          source: "https://example.com/terms",
          transaction: {
            amountPaise: 100000,
            date: "2025-01-01",
            channel: "offline",
            paymentMode: "card-swipe",
          },
          expect: {},
        },
      ],
      TODAY,
    );

    expect(issues.map((i) => i.code)).toContain("ruleset-unusable");
    expect(isPublishable(issues)).toBe(false);
  });

  it("blocks a case that claims issuer evidence but cites none", () => {
    const { card } = loadCardFiles()[0]!;
    const verified = parseCard({
      ...JSON.parse(JSON.stringify(card)),
      asOf: TODAY,
      provenance: {
        sources: [{ url: "https://example.com/terms", title: "Terms", retrievedAt: TODAY }],
        verification: "statement-verified",
      },
    });

    const issues = publishIssues(
      verified,
      [
        {
          id: "unsourced",
          description: "Claims the issuer says so, without saying where.",
          basis: "issuer-terms",
          transaction: {
            amountPaise: 100000,
            date: TODAY,
            channel: "offline",
            paymentMode: "card-swipe",
          },
          expect: {},
        },
      ],
      TODAY,
    );

    expect(issues.map((i) => i.code)).toContain("case-without-source");
    expect(isPublishable(issues)).toBe(false);
  });
});
