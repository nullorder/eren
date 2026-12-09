import type { ReactElement } from "react";
import { Link } from "react-router-dom";
import { Room } from "../components/Room.js";
import { CARDS } from "../generated/cards.js";
import { PACKAGES } from "../generated/packages.js";

const REPO = "https://github.com/nullorder/eren";

const ABOUT: Record<string, string> = {
  "@nullorder/eren": "The rules engine. Pure TypeScript, no I/O, no framework.",
  "@nullorder/eren-rules":
    "Every card's rulesets as versioned JSON, with the known-good cases and the publish gate.",
};

const INSTALL = `npm install @nullorder/eren @nullorder/eren-rules`;

const EVALUATE = `import { evaluate, formatRupees } from "@nullorder/eren";
import { loadRepository } from "@nullorder/eren-rules";

const cards = loadRepository();
const millennia = cards.resolve("hdfc-millennia", "2026-12-09");

const transaction = {
  amountPaise: 200_000, // ₹2,000
  date: "2026-12-09",
  channel: "online",
  paymentMode: "card-online",
  category: "dining",
  merchantId: "swiggy",
} as const;

const result = evaluate(millennia, transaction);

formatRupees(result.netValuePaise); // "₹100"`;

const RANK = `import { rankWallet } from "@nullorder/eren";

const sapphiro = cards.resolve("icici-sapphiro", "2026-12-09");

for (const { rank, result, shortfallPaise } of rankWallet(
  [{ card: millennia }, { card: sapphiro }],
  transaction,
)) {
  // 1 hdfc-millennia ₹100 ₹0
  // 2 icici-sapphiro ₹10  ₹90
}`;

const MCC = `import { loadMccCategories } from "@nullorder/eren-rules";

evaluate(
  millennia,
  { amountPaise: 150_000, date: "2026-12-09", channel: "offline",
    paymentMode: "card-swipe", mcc: "5411" },
  { mccCategories: loadMccCategories() },
);`;

const GATE = `import {
  casesForVersion, isPublishable, loadCaseFiles, publishIssues,
} from "@nullorder/eren-rules";

const cases = loadCaseFiles();
const issues = publishIssues(card, casesForVersion(cases, card), today);

if (!isPublishable(issues)) {
  // Blocked: issues[].message says why, e.g. a fact the issuer never published.
}`;

/**
 * How to build on eren rather than read it. The versions come from npm at
 * build time, so this page states what a reader would actually install.
 */
export function Docs(): ReactElement {
  return (
    <>
      <Room hue={222} />
      <Link className="backlink" to="/">
        ← back
      </Link>
      <article className="prose docs">
        <h1>Use eren in your own project</h1>
        <p className="prose__lead">
          Every figure on this site comes from two open packages on npm. Install them and your app
          gets the same answers, with the same reasons, for {CARDS.length} Indian credit cards.
        </p>

        <table className="docs__packages">
          <thead>
            <tr>
              <th scope="col">Package</th>
              <th scope="col">On npm</th>
              <th scope="col">What it is</th>
            </tr>
          </thead>
          <tbody>
            {PACKAGES.map((p) => (
              <tr key={p.name}>
                <td>
                  <a href={`https://www.npmjs.com/package/${p.name}`}>
                    <code>{p.name}</code>
                  </a>
                </td>
                <td>{p.version === null ? "published" : `v${p.version}`}</td>
                <td>{ABOUT[p.name]}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h2>Install</h2>
        <Code>{INSTALL}</Code>

        <h2>What one transaction earns</h2>
        <p>
          Give <code>evaluate</code> a card and a transaction. Money is always integer paise, so
          ₹2,000 is <code>200_000</code>. <code>resolve</code> picks the version of the card&rsquo;s
          terms in force on the date you pass, so last March&rsquo;s purchase is judged by last
          March&rsquo;s rules.
        </p>
        <Code>{EVALUATE}</Code>
        <p>
          The result carries the answer and the reasons for it: <code>netValuePaise</code> (rewards
          plus savings, minus costs such as forex markup), a per-rule <code>breakdown</code>,{" "}
          <code>capStatus</code>, <code>exclusionsHit</code>, <code>milestones</code>, and a{" "}
          <code>confidence</code> level with its reasons. Anything eren cannot decide from what you
          gave it, such as a rule that needs a merchant code, comes back in{" "}
          <code>unresolved</code> instead of being guessed.
        </p>

        <h2>Which card to pay with</h2>
        <p>
          <code>rankWallet</code> evaluates every card for one transaction and ranks them by rupee
          value, with what each one leaves on the table against the best.
        </p>
        <Code>{RANK}</Code>

        <h2>When you have a merchant code, not a category</h2>
        <p>
          Card statements and payment APIs carry a merchant category code. Pass it with the MCC map
          and eren maps it to a category for you.
        </p>
        <Code>{MCC}</Code>

        <h2>Before you show a figure to anyone</h2>
        <p>
          Most cards still have a fact the issuer does not publish. The publish gate says whether a
          card&rsquo;s ruleset is safe to put in front of a user, and why not when it is not. This
          site shows every card but marks those facts; an app that makes recommendations should
          check the gate.
        </p>
        <Code>{GATE}</Code>

        <h2>In a browser</h2>
        <p>
          <code>@nullorder/eren</code> runs anywhere. The loaders in{" "}
          <code>@nullorder/eren-rules</code> read JSON from disk, so they run in Node. For a
          browser app, load the rulesets at build time and pass them to{" "}
          <code>CardRepository.fromJson</code>, which is how this site works.
        </p>

        <h2>Using the data</h2>
        <p>
          The code is MIT licensed. The card data is{" "}
          <a href={`${REPO}/blob/main/LICENSE-DATA`}>CC BY 4.0</a>: use it for anything, including
          commercially, as long as you credit eren. The figures are information, not financial
          advice, and the issuer&rsquo;s own terms win wherever the two disagree.
        </p>

        <h2>More</h2>
        <p>
          The full API, the ruleset schema and how a card gets added are on{" "}
          <a href={REPO}>GitHub</a>. If a card&rsquo;s terms have changed,{" "}
          <a href={`${REPO}/issues/new?template=card-changed.yml`}>open an issue</a> with a link to
          the issuer&rsquo;s document.
        </p>
      </article>
    </>
  );
}

function Code({ children }: { children: string }): ReactElement {
  return (
    <pre className="docs__code">
      <code>{children}</code>
    </pre>
  );
}
