# @nullorder/eren-rules

[![npm](https://img.shields.io/npm/v/@nullorder/eren-rules)](https://www.npmjs.com/package/@nullorder/eren-rules)
[![Code: MIT](https://img.shields.io/badge/code-MIT-blue)](LICENSE)
[![Data: CC BY 4.0](https://img.shields.io/badge/data-CC%20BY%204.0-lightgrey)](LICENSE-DATA)

Card rulesets, the MCC map, and the accuracy suite.

The engine computes; this package is what it computes *from*. Modelling a card
perfectly matters more than modelling many cards approximately, so the schema
is strict and the publish gate is code.

## Layout

```
cards/<card-id>/<effective-from>.json   one immutable version of one card
known-good/<card-id>.cases.json         what one version should pay, case by case
mcc/mcc-categories.json                 MCC to spend category
```

One file is one version. When an issuer changes its terms you add a file and
close the previous one with `effectiveTo` — you never edit a published version.
A transaction from last March then still evaluates under March's rules, and the
CDN can cache every version forever.

## Tools

```bash
just status
```

Every modelled card with its publish-gate result, plus coverage against
`card-set.json` — the single list of what is in scope.

```bash
just cards new sbi-cashback --from=2026-01-15
```

Scaffolds a card file and a case file from the target-set entry. The skeleton
parses but is deliberately blocked by the gate: unverified, no sources, no
evidenced cases. Filling it in is the work.

```bash
just cards eval hdfc-millennia --amount=2000 --merchant=swiggy --category=dining --channel=online --mode=card-online
```

Evaluates one transaction and prints the breakdown, caps, exclusions,
unresolved rules and confidence. Faster than writing a case to check a rule.

```bash
just cards diff hdfc-millennia 2024-09-01 2026-03-01
```

What changed between two versions of an issuer's terms — the rule, cap or fee
that moved, not the JSON line. Immaterial changes (an `asOf` bump, a reworded
label) are dimmed and counted separately, so a review can go straight to what
costs a cardholder money. `just cards validate` loads everything and reports
faults with file paths.

## Adding a card

1. `mkdir cards/<card-id>` and create `<effective-from>.json`. The filename must
   equal `effectiveFrom` and the directory must equal `cardId`; a test enforces
   both.
2. Model **caps, not just rates**. The schema exists to carry the things a
   headline rate hides:
   - `earnRules` — `per-block` (5 points per ₹150), `rate` (5% cashback), or
     `multiple-of-base` (10X). Use `multiple-of-base` for accelerators written
     as a multiple, so a base-rate change stays a one-line edit.
   - `stacking` — `replace` for "10X on this platform" (which supersedes the
     base rate), `add` for the rarer "an additional 5X".
   - `caps` — `basis` is `reward-units` or `spend`, `period` includes
     `statement-cycle` (which resets on the cardholder's date, not the 1st), and
     `overflow` says whether spend past the cap earns nothing or drops to the
     base rate. Most accelerators drop to base; getting this wrong understates
     the card.
   - `exclusions` — `no-earn`, `base-rate-only`, `no-milestone-credit`. Fuel is
     usually excluded from earning while the surcharge waiver still applies, so
     those are modelled separately.
   - `adjustments` — surcharge waivers, rent fees. `gstApplicable` decides
     whether the tax rides along. On a fuel waiver it usually does not: Axis and
     SBI both state the tax on the surcharge is not waived, so setting it true
     inflates the saving by 18%. Check before assuming either way.
   - `fees.forexMarkupBps` is required on every card. A forgotten markup
     silently oversells every international transaction, so the field cannot be
     omitted and the engine synthesises the adjustment from it.
3. **Match the way the issuer wrote the rule.** If the issuer names merchant
   category codes, key the rule on `mcc`. If it describes the category in words
   — "insurance transactions", "grocery spends" — key it on `categories`.

   The two are not interchangeable and choosing wrongly overstates the card.
   This repository's `groceries` spans 5411 and 5412 through 5499, while SBI's
   grocery accelerator is 5411 alone; matching on the category paid ten times
   the correct rate on every code in the gap. Three SBI rulesets carried that
   error.

   Keying on `mcc` means a transaction that supplies only a category reports the
   rule as unresolved rather than granting it. That is the right outcome: the
   category genuinely does not settle whether the issuer's rule applies.

   When the issuer uses words, check whether it names codes *elsewhere in the
   same document*. HDFC does, constantly — education 8211 onwards, wallet 6540,
   rent 6513, gaming 5816, standalone restaurants 5812/5813/5814 — so its worded
   grocery, utility, telecom and insurance caps are a deliberate choice and the
   category is the right key. ICICI's HPCL card is the opposite case: clause
   IV(e) says "The spend categories (MCC codes) mentioned above shall be deemed
   to be final" and then lists no codes. That is a rule keyed on a code list
   nobody outside the bank can see, and it belongs in `openQuestions`.

   How much this matters depends on how wide the category is. `fuel` covers
   5541, 5542 and 5983, `rent` covers 6513 alone, and `wallet-load`,
   `travel-airline` and `travel-hotel` are single codes — for those the category
   and any issuer's list are the same set. `groceries` spans seven codes,
   `education` and `government` six or seven, and `telecom`, `insurance` and
   `departmental-store` four. An accelerator on one of those is where a wider
   category quietly overpays.
4. Write `known-good/<card-id>.cases.json`. Each case cites its `basis`:
   `issuer-terms`, `statement`, or `engine-behaviour`. Only the first two are
   evidence.

   **Cases belong to a version, not to a card.** The file names the
   `effectiveFrom` it targets, and the publish gate judges each version against
   its own cases only. A card with several versions needs a case file each,
   named `<card-id>-<effective-from>.cases.json` for the extra ones. Tests
   enforce both halves: every version must have cases, and no two files may
   claim the same version.
5. Run `just test` from the repository root. Cases run as tests.

All money is integer **paise**. Field names carry their unit (`limitPaise`,
`limitUnits`) because unit confusion is the failure mode that quietly produces a
wrong number.

## The publish gate

`publishIssues(card, cases, today)` decides whether a ruleset may reach a user.
It blocks on unverified data, uncited sources, cases that only restate the
engine's own arithmetic, and rulesets nobody has re-checked in over a year.

It is code rather than a convention so that a card cannot ship because someone
was in a hurry.

## Current state

All 47 cards in `card-set.json` are modelled across 58 effective-dated
versions, each from dated issuer documents with sources cited. **Three clear the
publish gate**: `hdfc-millennia`, `hdfc-tata-neu-infinity` and
`icici-amazon-pay`.

What those three have in common is that their reward unit has a contractual
rupee value — a CashPoint, a NeuCoin and Amazon Pay balance are each worth a
stated amount — so none of them rests on a valuation nobody publishes. That is
what still blocks most of the rest. Every other ruleset names at least one
material fact it could not verify, and `openQuestions` blocks publication until
it is answered. The recurring blocker is worth knowing before building anything
on top:

- **Reward-point valuations.** 7 cards still default to an assumed rate. Where
  they land depends on how the issuer chooses to publish, and the three patterns
  are worth knowing before valuing a new card:
  - *A rate exists, off the terms page.* HDFC prices Infinia in a redemption
    table on the product page, not in the rewards T&C, which states no rate at
    all. It commits to a flat Re.1 where the redemption is a booking it controls
    and to a ceiling — "up to ₹0.50", "up to ₹0.30" — everywhere else. Kotak and
    SBI likewise publish on sub-pages. Look past the obvious document.
  - *No rate, but a public catalogue.* SBI prices Shop & Smile in the open, and
    it prices a ₹500 voucher anywhere from 2,000 points at Amazon to 4,000 at
    More. The honest output is a range — 12.5 to 25 paise — carried as several
    `observed` valuations, not one number.
  - *No rate by construction.* ICICI's master T&C grants redemption only
    "against redemption offers made by ICICI Bank from time to time" and makes
    its computation "final, conclusive and binding". There is nothing to find,
    and its catalogue is behind a cardholder login. Six ICICI cards are blocked
    on this and cannot be unblocked from anything ICICI publishes. Amex is
    similar in effect, publishing a range spanning 33 to 58 paise.

**GST on fuel surcharge waivers is settled.** A 1% waiver saves the surcharge
and not the tax on it, on every card here. Four issuers say so in their own
words — HDFC's MITC ("GST on Fuel surcharge will not be reversed", and the
waiver is "excluding GST"), Kotak's Key Fact Statements ("GST on fuel surcharge
... shall be applicable and borne by the customer"), Axis's MITC ("Taxes levied
on fuel surcharge (if any) will not be waived") and SBI's. ICICI answers it
conditionally: the reversal excludes tax "at Offus terminals and non HPCL
outlets", which implies it includes tax at an ICICI terminal inside an HPCL
outlet — a distinction a transaction cannot carry, so the tax is never counted
as saved. Only CSB is silent, and its two Jupiter cards keep a narrowed question
saying so.

That correction moved 25 cases. It also changed a fact worth remembering: on
`icici-amazon-pay` a fuel bill over ₹10,000 attracts a 1% fee and a 1% waiver,
which used to look like a wash. The fee carries GST and the waiver does not, so
it is a small loss.

Run `just status` for the live picture and `just cards diff` when a card gains
a new version.

## Historical note

The first two cards modelled here were hand-drafted placeholders, replaced once
their issuers' documents were read. Three lessons from that pass still hold and
still catch people:

- Issuer collateral goes stale in place. HDFC serves a marketing PDF describing
  its pre-2021 structure alongside the current terms, and SBI's T&C booklet
  still describes a cap its own April 2026 notice replaced. Prefer a dated
  document and record the date in `asOf`.
- A card's reward unit decides how its rate is modelled. A CashPoint is worth
  ₹1, so 5% is five points per completed ₹100 block, not a `rate` in basis
  points of paise — which would overstate by 100x.
- Take any worked example the issuer publishes. Millennia's twelve rows caught
  that unit error, and Axis ACE's single example overturned a cap-overflow rule
  and revealed rounding to whole rupees.

## Licence

The rulesets, known-good cases, MCC map and `card-set.json` are under
[CC BY 4.0](LICENSE-DATA); credit eren when you use them. The code in `src` is
under the [MIT License](LICENSE). The facts come from each issuer's published
terms, cited in every ruleset, and are provided as is: check the issuer's
current terms before relying on a figure.
