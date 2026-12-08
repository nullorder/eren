#!/usr/bin/env node
/**
 * Card authoring CLI.
 *
 * Modelling a card by hand is the slow part of this project, and most of the
 * time goes on the same four questions: does this file load, what does the
 * publish gate still want, what does this rule actually pay, and what changed
 * between two versions of an issuer's terms. One command each.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { evaluate, type Card, type Category, type Transaction } from "@nullorder/eren";
import {
  CARDS_DIR,
  CASES_DIR,
  loadCardFiles,
  loadCardSet,
  loadCaseFiles,
  loadMccCategories,
  loadRepository,
} from "./load.js";
import { casesForVersion } from "./cases.js";
import { diffCards, isMaterial } from "./diff.js";
import { isPublishable, publishIssues } from "./publish.js";

const BOLD = "\u001b[1m";
const DIM = "\u001b[2m";
const RED = "\u001b[31m";
const GREEN = "\u001b[32m";
const YELLOW = "\u001b[33m";
const RESET = "\u001b[0m";

function main(argv: string[]): number {
  const [command, ...rest] = argv;
  switch (command) {
    case "status":
      return status();
    case "validate":
      return validate();
    case "new":
      return scaffold(rest);
    case "diff":
      return diff(rest);
    case "eval":
      return evaluateOne(rest);
    case undefined:
    case "help":
    case "--help":
      usage();
      return 0;
    default:
      console.error(`unknown command "${command}"\n`);
      usage();
      return 1;
  }
}

function usage(): void {
  console.log(`${BOLD}eren-cards${RESET} — card authoring tools

  status                    every modelled card, its gate result, and set coverage
  validate                  load every card and case file, reporting the first fault per file
  new <cardId> [--from=]    scaffold a card file and case file from the target set
  diff <cardId> [a] [b]     what changed between two versions of a card's terms
  eval <cardId> --amount=   evaluate one transaction against a card

${DIM}eval flags: --amount (rupees, required) --merchant --category --mcc --channel
            --mode --date --settlement --traits (comma separated) --valuation${RESET}`);
}

function status(): number {
  const today = todayIso();
  const cards = loadCardFiles();
  const cases = loadCaseFiles();
  const set = loadCardSet();

  const modelled = new Set(cards.map((c) => c.card.cardId));
  let publishableCount = 0;

  console.log(`${BOLD}Modelled cards${RESET}`);
  for (const { card } of cards.sort((a, b) => a.card.cardId.localeCompare(b.card.cardId))) {
    const cardCases = casesForVersion(cases, card);
    const issues = publishIssues(card, cardCases, today);
    const ok = isPublishable(issues);
    if (ok) publishableCount += 1;
    const badge = ok ? `${GREEN}PUBLISHABLE${RESET}` : `${RED}BLOCKED${RESET}    `;
    const detail = issues.length === 0 ? `${DIM}clean${RESET}` : issues.map(describeIssue).join(" ");
    console.log(
      `  ${card.cardId.padEnd(22)} ${card.effectiveFrom}  as-of ${card.asOf}  ${badge}  ${detail}`,
    );
    console.log(
      `  ${" ".repeat(22)} ${DIM}${card.provenance.verification}, ${cardCases.length} case(s)${RESET}`,
    );
  }

  const missing = set.filter((entry) => !modelled.has(entry.cardId));
  console.log(
    `\n${BOLD}Coverage${RESET}  ${publishableCount} publishable, ${modelled.size} modelled, ${set.length} in the target set`,
  );
  if (missing.length > 0) {
    const byIssuer = new Map<string, string[]>();
    for (const entry of missing) {
      byIssuer.set(entry.issuer, [...(byIssuer.get(entry.issuer) ?? []), entry.cardId]);
    }
    console.log(`\n${BOLD}Not yet modelled${RESET}`);
    for (const [issuer, ids] of [...byIssuer].sort()) {
      console.log(`  ${issuer.padEnd(22)} ${DIM}${ids.join(", ")}${RESET}`);
    }
  }

  const stray = cards.filter((c) => !set.some((e) => e.cardId === c.card.cardId));
  if (stray.length > 0) {
    console.log(
      `\n${YELLOW}Not in the target set:${RESET} ${stray.map((c) => c.card.cardId).join(", ")}`,
    );
  }
  return 0;
}

function describeIssue(issue: { severity: string; code: string }): string {
  const colour = issue.severity === "blocking" ? RED : YELLOW;
  return `${colour}${issue.code}${RESET}`;
}

function validate(): number {
  let failures = 0;
  try {
    const cards = loadCardFiles();
    console.log(`${GREEN}ok${RESET}  ${cards.length} card file(s) load`);
  } catch (error) {
    failures += 1;
    console.error(`${RED}fail${RESET}  ${(error as Error).message}`);
  }
  try {
    const cases = loadCaseFiles();
    const total = cases.reduce((sum, c) => sum + c.file.cases.length, 0);
    console.log(`${GREEN}ok${RESET}  ${cases.length} case file(s), ${total} case(s)`);
  } catch (error) {
    failures += 1;
    console.error(`${RED}fail${RESET}  ${(error as Error).message}`);
  }
  try {
    const overlaps = loadRepository().findOverlaps();
    if (overlaps.length > 0) {
      failures += 1;
      for (const o of overlaps) {
        console.error(`${RED}fail${RESET}  ${o.cardId} has overlapping versions ${o.a} and ${o.b}`);
      }
    } else {
      console.log(`${GREEN}ok${RESET}  no overlapping effective windows`);
    }
  } catch (error) {
    failures += 1;
    console.error(`${RED}fail${RESET}  ${(error as Error).message}`);
  }
  return failures === 0 ? 0 : 1;
}

/**
 * Writes a skeleton that parses but is deliberately blocked by the gate:
 * unverified, no sources, and no evidenced cases. Filling it in is the work.
 */
function scaffold(args: string[]): number {
  const [cardId] = args;
  if (!cardId) {
    console.error("usage: new <cardId> [--from=YYYY-MM-DD]");
    return 1;
  }
  const opts = flags(args.slice(1));
  const effectiveFrom = opts["from"] ?? todayIso();

  const entry = loadCardSet().find((e) => e.cardId === cardId);
  if (!entry) {
    console.error(
      `"${cardId}" is not in card-set.json. Add it there first so the target set stays the single list of what is in scope.`,
    );
    return 1;
  }

  const cardDir = join(CARDS_DIR, cardId);
  const cardFile = join(cardDir, `${effectiveFrom}.json`);
  const caseFile = join(CASES_DIR, `${cardId}.cases.json`);
  if (existsSync(cardFile)) {
    console.error(`${cardFile} already exists; refusing to overwrite`);
    return 1;
  }

  mkdirSync(cardDir, { recursive: true });
  writeFileSync(cardFile, `${JSON.stringify(cardSkeleton(entry, effectiveFrom), null, 2)}\n`);
  console.log(`${GREEN}created${RESET} ${cardFile}`);

  if (existsSync(caseFile)) {
    console.log(`${DIM}kept${RESET}    ${caseFile} (already exists)`);
  } else {
    writeFileSync(caseFile, `${JSON.stringify(caseSkeleton(entry, effectiveFrom), null, 2)}\n`);
    console.log(`${GREEN}created${RESET} ${caseFile}`);
  }

  console.log(`
Next, and in this order:
  1. Find the issuer's dated T&C or MITC. Prefer a document with a date on it
     over a product page, and record that date in ${BOLD}asOf${RESET}.
  2. Set ${BOLD}effectiveFrom${RESET} to the most recent stated feature change, not to today.
  3. Check the reward unit before the rate. A point worth Rs.1 is a per-block
     rule; a paisa of cashback is a rate rule. Confusing them is a 100x error.
  4. Reproduce any worked example the issuer publishes as a case with
     basis "issuer-terms". Those are the cases that let the gate pass.`);
  return 0;
}

function cardSkeleton(
  entry: { cardId: string; issuer: string; productName: string },
  effectiveFrom: string,
): unknown {
  return {
    schemaVersion: 1,
    cardId: entry.cardId,
    issuer: entry.issuer,
    productName: entry.productName,
    networks: ["visa"],
    status: "active",
    effectiveFrom,
    effectiveTo: null,
    asOf: effectiveFrom,
    provenance: {
      sources: [],
      verification: "unverified",
      notes: "TODO: read the issuer's dated terms and cite them in sources.",
    },
    fees: {
      joiningPaise: 0,
      annualPaise: 0,
      annualFeeWaiverSpendPaise: null,
      forexMarkupBps: 350,
    },
    rewardCurrency: {
      kind: "points",
      unit: "point",
      displayName: "reward points",
      valuations: [
        {
          id: "default",
          label: "TODO: redemption basis",
          paisePerUnit: 25,
          basis: "assumed",
          note: "TODO: confirm what a point is actually worth, and against what.",
        },
      ],
      defaultValuationId: "default",
    },
    baseRuleId: "base",
    earnRules: [
      {
        id: "base",
        label: "TODO: base earn",
        when: {},
        stacking: "replace",
        priority: 0,
        earn: { kind: "per-block", units: 1, perPaise: 10000, rounding: "floor-blocks" },
      },
    ],
    caps: [],
    milestones: [],
    exclusions: [],
    adjustments: [],
    benefits: [],
    notes: ["TODO: record anything the schema cannot express, rather than dropping it."],
  };
}

function caseSkeleton(entry: { cardId: string }, effectiveFrom: string): unknown {
  return {
    cardId: entry.cardId,
    effectiveFrom,
    cases: [
      {
        id: "base-earn",
        description: "TODO: describe what the issuer says this transaction pays.",
        basis: "engine-behaviour",
        transaction: {
          amountPaise: 100000,
          date: effectiveFrom,
          channel: "offline",
          paymentMode: "card-swipe",
          category: "other",
          merchantId: "a-merchant",
        },
        expect: { units: 10 },
      },
    ],
  };
}

/**
 * A semantic diff between two versions of a card, which is the thing an update
 * to an issuer's terms actually produces. Comparing whole JSON files is
 * useless here; what matters is which rule, cap or fee moved.
 */
function diff(args: string[]): number {
  const [cardId, fromArg, toArg] = args;
  if (!cardId) {
    console.error("usage: diff <cardId> [fromVersion] [toVersion]");
    return 1;
  }
  const versions = [...loadRepository().versionsOf(cardId)].sort((a, b) =>
    a.effectiveFrom.localeCompare(b.effectiveFrom),
  );
  if (versions.length < 2 && !(fromArg && toArg)) {
    console.error(
      `"${cardId}" has ${versions.length} version(s); a diff needs two. Versions are files under cards/${cardId}/.`,
    );
    return 1;
  }
  const before = fromArg
    ? versions.find((v) => v.effectiveFrom === fromArg)
    : versions[versions.length - 2];
  const after = toArg
    ? versions.find((v) => v.effectiveFrom === toArg)
    : versions[versions.length - 1];
  if (!before || !after) {
    console.error(`could not resolve those versions; available: ${versions.map((v) => v.effectiveFrom).join(", ")}`);
    return 1;
  }

  console.log(`${BOLD}${cardId}${RESET}  ${before.effectiveFrom} -> ${after.effectiveFrom}\n`);

  const entries = diffCards(before, after);
  if (entries.length === 0) {
    console.log(`${DIM}no semantic differences${RESET}`);
    return 0;
  }

  for (const entry of entries) {
    const faded = isMaterial(entry) ? "" : DIM;
    const where = entry.id ? `${entry.scope} ${BOLD}${entry.id}${RESET}${faded}` : entry.scope;
    switch (entry.change) {
      case "added":
        console.log(`  ${GREEN}+${RESET} ${faded}${where} ${DIM}${entry.label ?? ""}${RESET}`);
        break;
      case "removed":
        console.log(`  ${RED}-${RESET} ${faded}${where} ${DIM}${entry.label ?? ""}${RESET}`);
        break;
      case "changed":
        console.log(
          `  ${YELLOW}~${RESET} ${faded}${where}.${entry.field}: ${format(entry.before)} ${DIM}->${RESET}${faded} ${format(entry.after)}${RESET}`,
        );
        break;
    }
  }

  const material = entries.filter(isMaterial).length;
  console.log(
    `\n${DIM}${material} of ${entries.length} change(s) affect what a cardholder earns or pays${RESET}`,
  );
  return 0;
}

function format(value: unknown): string {
  return value === undefined ? `${DIM}absent${RESET}` : JSON.stringify(value);
}

function evaluateOne(args: string[]): number {
  const [cardId] = args;
  const opts = flags(args.slice(1));
  const amount = opts["amount"];
  if (!cardId || amount === undefined) {
    console.error("usage: eval <cardId> --amount=<rupees> [--merchant= --category= --mcc= ...]");
    return 1;
  }

  const date = opts["date"] ?? todayIso();
  const card = loadRepository().resolve(cardId, date);
  if (!card) {
    console.error(`no version of "${cardId}" is in force on ${date}`);
    return 1;
  }

  const transaction: Transaction = {
    amountPaise: Math.round(Number(amount) * 100),
    date,
    channel: (opts["channel"] ?? "offline") as Transaction["channel"],
    paymentMode: (opts["mode"] ?? "card-swipe") as Transaction["paymentMode"],
    ...(opts["merchant"] !== undefined ? { merchantId: opts["merchant"] } : {}),
    ...(opts["category"] !== undefined ? { category: opts["category"] as Category } : {}),
    ...(opts["mcc"] !== undefined ? { mcc: opts["mcc"] } : {}),
    ...(opts["settlement"] !== undefined
      ? { settlement: opts["settlement"] as "domestic" | "foreign" }
      : {}),
  };

  const traits = opts["traits"]?.split(",").filter(Boolean);
  const result = evaluate(card, transaction, {
    mccCategories: loadMccCategories(),
    ...(opts["valuation"] !== undefined ? { valuationId: opts["valuation"] } : {}),
    ...(traits !== undefined ? { instance: { cardId, traits } } : {}),
  });

  report(result, card);
  return 0;
}

function report(result: ReturnType<typeof evaluate>, card: Card): void {
  const rupees = (paise: number) => `${paise < 0 ? "-" : ""}Rs.${Math.abs(paise / 100).toFixed(2)}`;
  console.log(`${BOLD}${result.productName}${RESET} ${DIM}(${card.effectiveFrom}, as of ${result.ruleVersion.asOf})${RESET}`);
  console.log(`  earned    ${result.units} ${result.unitLabel} = ${rupees(result.rupeeValuePaise)}`);
  console.log(`  net       ${BOLD}${rupees(result.netValuePaise)}${RESET}  (${(result.effectiveRateBps / 100).toFixed(2)}%)`);
  console.log(`  valuation ${result.valuation.label} at ${result.valuation.paisePerUnit}p/unit ${DIM}(${result.valuation.basis})${RESET}`);

  for (const line of result.breakdown) {
    console.log(`  ${DIM}rule${RESET}      ${line.label}: ${line.units} on ${rupees(line.eligiblePaise)}${line.cappedBy.length ? ` ${YELLOW}capped by ${line.cappedBy.join(", ")}${RESET}` : ""}`);
  }
  for (const adj of result.adjustments) {
    const colour = adj.netPaise >= 0 ? GREEN : RED;
    console.log(`  ${DIM}adjust${RESET}    ${adj.label}: ${colour}${rupees(adj.netPaise)}${RESET}`);
  }
  for (const ex of result.exclusionsHit) {
    console.log(`  ${DIM}excluded${RESET}  ${ex.label}`);
  }
  for (const cap of result.capStatus) {
    const state = cap.tracked ? `${cap.remaining} of ${cap.limit} left` : `${YELLOW}untracked${RESET}`;
    console.log(`  ${DIM}cap${RESET}       ${cap.label}: ${state}`);
  }
  for (const u of result.unresolved) {
    console.log(`  ${YELLOW}unresolved${RESET} ${u.label} ${DIM}needs ${u.missing.join(", ")}${RESET}`);
  }
  const colour = result.confidence.level === "high" ? GREEN : result.confidence.level === "medium" ? YELLOW : RED;
  console.log(`  ${DIM}confidence${RESET} ${colour}${result.confidence.level}${RESET} (${result.confidence.score})`);
  for (const reason of result.confidence.reasons) {
    console.log(`             ${DIM}${reason.code}: ${reason.message}${RESET}`);
  }
}

function flags(args: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === undefined || !arg.startsWith("--")) continue;
    const eq = arg.indexOf("=");
    if (eq !== -1) {
      out[arg.slice(2, eq)] = arg.slice(eq + 1);
    } else {
      const next = args[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        out[arg.slice(2)] = next;
        i += 1;
      } else {
        out[arg.slice(2)] = "true";
      }
    }
  }
  return out;
}

function todayIso(): string {
  const now = new Date();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${mm}-${dd}`;
}

process.exit(main(process.argv.slice(2)));
