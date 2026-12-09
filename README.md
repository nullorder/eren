# Eren

[![check](https://github.com/nullorder/eren/actions/workflows/check.yml/badge.svg)](https://github.com/nullorder/eren/actions/workflows/check.yml)
[![Code: MIT](https://img.shields.io/badge/code-MIT-blue)](LICENSE)
[![Data: CC BY 4.0](https://img.shields.io/badge/data-CC%20BY%204.0-lightgrey)](LICENSE-DATA)
[![X](https://img.shields.io/badge/X-%40orderofnull-000?logo=x&logoColor=white)](https://x.com/orderofnull)
[![Discord](https://img.shields.io/badge/Discord-join-5865F2?logo=discord&logoColor=white)](https://discord.gg/AJMEeFXxXy)

Given a transaction and your wallet, which card should you pay with — ranked by
rupee value, not by headline rate.

Every number Eren reports is computed from a versioned ruleset, never
estimated and never generated. Being right, and being able to show why, is the
point of the project.

> Eren tells you what a card's published rules pay. It is not financial
> advice, not an offer, and not a substitute for the issuer's own terms.
> Issuers change their terms without notice; check the issuer's current terms
> before relying on a figure.

## Packages

| Package | What it is | npm |
|---|---|---|
| [`@nullorder/eren`](packages/engine) | The rules engine. Pure TypeScript, no I/O, no framework. | [![npm](https://img.shields.io/npm/v/@nullorder/eren)](https://www.npmjs.com/package/@nullorder/eren) |
| [`@nullorder/eren-rules`](packages/rules) | Card rulesets as versioned JSON, plus the accuracy suite and publish gate. Ships the `eren-cards` CLI. | [![npm](https://img.shields.io/npm/v/@nullorder/eren-rules)](https://www.npmjs.com/package/@nullorder/eren-rules) |
| [`@nullorder/eren-web`](packages/web) | The card explorer. A static site that computes every figure in the browser. | Not published; live at [nullorder.org/eren](https://nullorder.org/eren/) |

Every surface built on top — web, app, or API — is a shell around
`evaluate()`. Nothing else is allowed to produce a number.

## Installing

```bash
npm install @nullorder/eren @nullorder/eren-rules
```

`@nullorder/eren-rules` ships every ruleset with its known-good cases, so
`publishIssues` can tell you which cards clear the publish gate before you show
their figures to anyone.

## Running it

Recipes live in the [justfile](justfile); `just` on its own lists them.

```bash
just install
```

```bash
just check
```

`just check` typechecks and tests every package, and is the gate before
committing. `just test`, `just typecheck`, `just build` and `just clean` do the
narrower things.

```bash
just web
```

Runs the card explorer at `http://localhost:5173`. It regenerates the site's
card data from `packages/rules` first, so what you see is always the current
rulesets; `just web-data` regenerates that data on its own. See the
[web README](packages/web/README.md) for the production build and deploy notes.

## The engine

```ts
import { evaluate, rankWallet } from "@nullorder/eren";

const result = evaluate(card, {
  amountPaise: 200_000,        // ₹2,000
  date: "2026-08-05",
  channel: "online",
  paymentMode: "card-online",
  category: "dining",
  merchantId: "swiggy",
});
```

`result` carries the answer and everything needed to justify it: `units`,
`rupeeValuePaise`, `netValuePaise` (rewards plus savings minus costs), a
per-rule `breakdown`, `capStatus`, `exclusionsHit`, `milestones`, `unresolved`,
and a `confidence` score with reasons.

Three decisions shape the whole thing:

**Money is integer paise.** Point counts are computed as exact integers because
the issuer's award is exact. Only redemption value — a genuine estimate —
involves rounding.

**Unknowns are reported, never guessed.** A rule that needs an MCC the caller
did not supply comes back in `unresolved` rather than being quietly skipped or
quietly applied. A cap with no spend history behind it is reported as
`tracked: false` rather than assumed clear.

**A card does not have one reward rate.** Points worth ₹1 against flights and
₹0.30 as statement credit are two different answers, so the applied valuation
travels with the result.

## State of play

The engine is complete and tested, and all 47 cards in the target set are
modelled across 58 effective-dated versions, each from the issuer's own dated
documents with sources cited. Three rulesets clear the publish gate; the rest
name at least one material fact the issuer does not publish, and the gate
blocks them until it is answered rather than letting a guess ship. See the
[rules README](packages/rules/README.md) for how a card gets added and what it
has to satisfy.

## Contributing

Card terms change all the time, and a report that one has is the most useful
thing anyone can send. Open a [card terms changed](https://github.com/nullorder/eren/issues/new?template=card-changed.yml)
issue with a link to the issuer's document. To change a ruleset yourself, read
[CONTRIBUTING.md](CONTRIBUTING.md) first: every figure needs a citation, and
the publish gate is code.

Questions, ideas, or a card you want added: say hi on
[Discord](https://discord.gg/AJMEeFXxXy) or [X](https://x.com/orderofnull).

## Licence

The code is under the [MIT License](LICENSE). The card data (rulesets,
known-good cases, the MCC map and the target set) is under
[CC BY 4.0](LICENSE-DATA): use it for anything, including commercially, as
long as you credit eren.
