import { describe, expect, it } from "vitest";
import { CARDS } from "../src/generated/cards.js";
import { allPaths, headFor } from "../src/head.js";

/**
 * The prerender pass exists so that 46 cards are 46 indexable pages. If these
 * collapse to one title and one description the build still succeeds, the site
 * still looks right, and the whole SEO argument is silently gone.
 */
describe("per-page head tags", () => {
  const paths = allPaths();

  const STATIC_PAGES = ["/", "/docs", "/privacy", "/terms"];

  it("covers every static page and every card", () => {
    expect(paths).toEqual([...STATIC_PAGES, ...CARDS.map((c) => `/card/${c.card.cardId}`)]);
  });

  it("gives the legal pages their own head rather than the home one", () => {
    for (const page of STATIC_PAGES.slice(1)) {
      expect(headFor(page).title).not.toBe(headFor("/").title);
    }
  });

  it("gives every page its own title and description", () => {
    const titles = new Set(paths.map((p) => headFor(p).title));
    const descriptions = new Set(paths.map((p) => headFor(p).description));
    expect(titles.size).toBe(paths.length);
    expect(descriptions.size).toBe(paths.length);
  });

  it("names the card and its as-of date in the description", () => {
    const entry = CARDS[0]!;
    const head = headFor(`/card/${entry.card.cardId}`);
    expect(head.title).toContain(entry.card.productName);
    expect(head.description).toContain(entry.card.asOf);
  });

  it("says plainly when a ruleset still carries unresolved facts", () => {
    const blocked = CARDS.find((c) => c.card.provenance.openQuestions.length > 0)!;
    const clear = CARDS.find((c) => c.card.provenance.openQuestions.length === 0);
    expect(headFor(`/card/${blocked.card.cardId}`).description).toMatch(
      /fact(s)? the issuer does not publish/,
    );
    if (clear) {
      expect(headFor(`/card/${clear.card.cardId}`).description).toContain("publish gate");
    }
  });

  it("falls back to the home head for an unknown card", () => {
    expect(headFor("/card/not-a-card").title).toBe(headFor("/").title);
  });
});
