import { formatRupees } from "@nullorder/eren";
import { RULES_YEAR } from "./lib/asOf.js";
import { CARDS } from "./generated/cards.js";
import { annualOutcome } from "./lib/annual.js";
import { DEFAULT_PROFILE } from "./lib/profile.js";

export interface PageHead {
  path: string;
  title: string;
  description: string;
}

const SITE = "Eren";

/**
 * Per-route head tags, computed from the same rulesets the page renders.
 *
 * These are the whole point of prerendering: an SPA serves one title and one
 * description for 46 cards, which is exactly the shape of page a search engine
 * has no reason to index. The description carries a figure and the as-of date
 * because the differentiator against the prose reviews is that this is dated
 * and theirs quietly is not.
 */
export function headFor(path: string): PageHead {
  const match = /^\/card\/([^/]+)\/?$/.exec(path);
  if (match) {
    const entry = CARDS.find((c) => c.card.cardId === match[1]);
    if (entry) {
      const outcome = annualOutcome(entry.card, DEFAULT_PROFILE, { year: RULES_YEAR });
      const net = formatRupees(outcome.netPaise, { decimals: false });
      const questions = entry.card.provenance.openQuestions.length;
      return {
        path,
        title: `${entry.card.productName}: earn rates, caps and exclusions | ${SITE}`,
        description:
          `${entry.card.issuer}'s ${entry.card.productName} modelled from its own terms as of ` +
          `${entry.card.asOf}. ${net} a year on ₹50,000/month after the fee. ` +
          `Every cap, exclusion and fee is listed, along with ` +
          (questions === 0
            ? "no unresolved facts. This ruleset clears the publish gate."
            : `${questions} fact${questions === 1 ? "" : "s"} the issuer does not publish.`),
      };
    }
  }

  if (path === "/docs" || path === "/docs/") {
    return {
      path,
      title: `Docs: use eren in your own project | ${SITE}`,
      description:
        `Install @nullorder/eren and @nullorder/eren-rules from npm and get the same answers ` +
        `this site gives, with the reasons, for ${CARDS.length} Indian credit cards.`,
    };
  }

  if (path === "/privacy" || path === "/privacy/") {
    return {
      path,
      title: `Privacy | ${SITE}`,
      description:
        "Eren collects nothing: no account, no cookie, no analytics. The card rules are static " +
        "files and every figure is computed in your own browser.",
    };
  }

  if (path === "/terms" || path === "/terms/") {
    return {
      path,
      title: `Terms | ${SITE}`,
      description:
        "What the figures on Eren are and are not: modelled from issuers' dated documents, not " +
        "financial advice, and superseded by the issuer's own terms wherever the two disagree.",
    };
  }

  return {
    path: "/",
    title: `${SITE}: what your credit card actually pays`,
    description:
      `${CARDS.length} Indian credit cards modelled from issuer documents, not marketing copy. ` +
      `Caps, exclusions and fees included, every ruleset date-stamped, and every fact nobody ` +
      `could verify listed rather than guessed.`,
  };
}

/** Every route the prerender pass writes to disk. */
export function allPaths(): string[] {
  return ["/", "/docs", "/privacy", "/terms", ...CARDS.map((c) => `/card/${c.card.cardId}`)];
}
