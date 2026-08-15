import { parseCard, type Card } from "@eren/engine";
import { describe, expect, it } from "vitest";
import { casesForVersion, duplicateCaseTargets } from "../src/cases.js";
import { isPublishable, publishIssues } from "../src/publish.js";
import {
  loadCardFiles,
  loadCardSet,
  loadCaseFiles,
  loadMccCategories,
  loadRepository,
} from "../src/load.js";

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

  it("models only cards that are in the target set", () => {
    // card-set.json is the single list of what is in scope, so a card file
    // that is not in it is either a typo or scope that nobody agreed to.
    const inSet = new Set(loadCardSet().map((entry) => entry.cardId));
    const stray = loadCardFiles()
      .map(({ card }) => card.cardId)
      .filter((cardId) => !inSet.has(cardId));
    expect(stray).toEqual([]);
  });

  it("gives every card in the set a unique id", () => {
    const ids = loadCardSet().map((entry) => entry.cardId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("has a case file for every card version, not merely for every card", () => {
    // A version with no cases of its own has nothing verifying it. Matching on
    // cardId alone would let a second version inherit the first one's cases and
    // look checked while proving nothing.
    const cases = loadCaseFiles();
    const uncovered = loadCardFiles()
      .filter(({ card }) => casesForVersion(cases, card).length === 0)
      .map(({ card }) => `${card.cardId}@${card.effectiveFrom}`);
    expect(uncovered).toEqual([]);
  });

  it("has no two case files claiming the same card version", () => {
    // Two files targeting one version would make the gate's view depend on
    // load order.
    expect(duplicateCaseTargets(loadCaseFiles())).toEqual([]);
  });
});

describe("publish gate", () => {
  const cases = loadCaseFiles();

  /** The gate is evaluated per version, against that version's own cases. */
  const issuesForVersion = (card: Card) =>
    publishIssues(card, casesForVersion(cases, card), TODAY);

  /** Convenience for single-version cards; resolves the newest version. */
  const issuesFor = (cardId: string) => {
    const matches = loadCardFiles()
      .map(({ card }) => card)
      .filter((card) => card.cardId === cardId);
    const card = matches[matches.length - 1];
    if (!card) throw new Error(`no card ${cardId}`);
    return issuesForVersion(card);
  };

  /**
   * Asserted as an explicit list rather than derived, so that adding a card
   * forces a deliberate decision about whether it may ship.
   */
  /**
   * Asserted as an explicit list rather than derived, so that a card becoming
   * publishable is a deliberate decision rather than a side effect.
   *
   * These three cleared once the GST-on-fuel-surcharge question was answered
   * from HDFC's and ICICI's own documents. They have in common that their
   * reward unit has a contractual rupee value — a CashPoint, a NeuCoin and
   * Amazon Pay balance are each worth a stated amount — so none of them rests
   * on a valuation nobody publishes, which is what blocks most of the rest.
   */
  it("clears exactly the cards that have been checked against the issuer", () => {
    const publishable = [
      ...new Set(
        loadCardFiles()
          .filter(({ card }) => isPublishable(issuesForVersion(card)))
          .map(({ card }) => card.cardId),
      ),
    ].sort();
    expect(publishable).toEqual(["hdfc-millennia", "hdfc-tata-neu-infinity", "icici-amazon-pay"]);
  });

  it("blocks every blocked card for a stated reason rather than by omission", () => {
    for (const { card } of loadCardFiles()) {
      const issues = issuesForVersion(card).filter((i) => i.severity === "blocking");
      for (const issue of issues) {
        expect(issue.message.length, `${card.cardId}/${issue.code} has no message`).toBeGreaterThan(
          20,
        );
      }
    }
  });

  /**
   * The counterpart to the list above: a card may only clear by having nothing
   * left to declare. This catches a card that clears because someone deleted an
   * open question rather than because someone answered it — the deletion would
   * have to be paired with an edit to the list, which is reviewable.
   */
  it("lets a card clear only when it has no open questions left", () => {
    for (const { card } of loadCardFiles()) {
      if (!isPublishable(issuesForVersion(card))) continue;
      expect(
        card.provenance.openQuestions,
        `${card.cardId} clears the gate while still naming open questions`,
      ).toEqual([]);
    }
  });

  it("blocks any card whose terms nobody has checked", () => {
    for (const { card } of loadCardFiles()) {
      if (card.provenance.verification !== "unverified") continue;
      const codes = issuesFor(card.cardId).map((i) => i.code);
      expect(isPublishable(issuesFor(card.cardId))).toBe(false);
      expect(codes).toContain("unverified");
      expect(codes).toContain("no-sources");
      // Cases that only restate the engine's arithmetic are not evidence that
      // the rules match the issuer's terms.
      expect(codes).toContain("no-evidenced-cases");
    }
  });

  it("blocks a card that names its own gaps, however well sourced the rest is", () => {
    // Partly-verified is its own state. Scapia's rates come from the issuer,
    // but its exclusion list could not be retrieved, so publishing it would
    // overstate every category it should exclude.
    const codes = issuesFor("scapia-federal").map((i) => i.code);
    expect(codes).toContain("open-questions");
    expect(isPublishable(issuesFor("scapia-federal"))).toBe(false);
  });

  it("clears the same card once its open questions are answered", () => {
    const card = loadCardFiles().find((c) => c.card.cardId === "scapia-federal")?.card;
    const answered = parseCard({
      ...JSON.parse(JSON.stringify(card)),
      provenance: { ...JSON.parse(JSON.stringify(card?.provenance)), openQuestions: [] },
    });
    const cardCases = cases.find((c) => c.file.cardId === "scapia-federal")?.file.cases ?? [];
    expect(isPublishable(publishIssues(answered, cardCases, TODAY))).toBe(true);
  });

  it("still warns that a desk-checked card has never met a real statement", () => {
    const codes = issuesFor("hdfc-millennia").map((i) => i.code);
    expect(codes).toContain("not-statement-verified");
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
