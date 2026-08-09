# Eren

Given a transaction and your wallet, which card should you pay with — ranked by
rupee value, not by headline rate.

Every number Eren reports is computed from a versioned ruleset, never
estimated and never generated. Being right, and being able to show why, is the
point of the project.

## Packages

| Package | What it is |
|---|---|
| [`@eren/engine`](packages/engine) | The rules engine. Pure TypeScript, no I/O, no framework. |
| [`@eren/rules`](packages/rules) | Card rulesets as versioned JSON, plus the accuracy suite and publish gate. |

Every surface built on top — web, app, or API — is a shell around
`evaluate()`. Nothing else is allowed to produce a number.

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

## The engine

```ts
import { evaluate, rankWallet } from "@eren/engine";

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

The engine is complete and tested. The card data is not: the two seeded cards
are drafts, are marked unverified, and are correctly blocked by the publish
gate, so nothing in this repository is ready to be quoted to anyone yet.
Modelling cards against real issuer terms — with sources cited — is the work in
front of it. See the [rules README](packages/rules/README.md) for how a card
gets added and what it has to satisfy before it can ship.
