# @eren/rules

Card rulesets, the MCC map, and the accuracy suite.

The engine computes; this package is what it computes *from*. Modelling a card
perfectly matters more than modelling many cards approximately, so the schema
is strict and the publish gate is code.

## Layout

```
cards/<card-id>/<effective-from>.json   one immutable version of one card
known-good/<card-id>.cases.json         what that card should pay, case by case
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
   - `adjustments` — surcharge waivers, rent fees. `gstApplicable` matters:
     waiving a 1% surcharge waives the GST on it too.
   - `fees.forexMarkupBps` is required on every card. A forgotten markup
     silently oversells every international transaction, so the field cannot be
     omitted and the engine synthesises the adjustment from it.
3. Write `known-good/<card-id>.cases.json`. Each case cites its `basis`:
   `issuer-terms`, `statement`, or `engine-behaviour`. Only the first two are
   evidence.
4. Run `just test` from the repository root. Cases run as tests.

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

41 of the 47 cards in `card-set.json` are modelled, each from dated issuer
documents with sources cited, and **none of them clears the publish gate**.

That is the intended outcome rather than a failure. Every ruleset names at
least one material fact it could not verify, and `openQuestions` blocks
publication until it is answered. The two recurring blockers are worth knowing
before building anything on top:

- **Reward-point valuations.** Eight cards rest on an assumed rate because the
  issuer publishes none. Kotak and ICICI state no conversion anywhere; Amex
  publishes a range spanning 33 to 58 paise. Rates are findable, valuations
  usually are not.
- **GST on fuel surcharge waivers.** Axis states plainly that taxes on the
  surcharge are not waived. No other issuer says either way, so 26 rulesets
  carry the assumption that they are, each inflating its fuel saving by 18%.

Run `just status` for the live picture and `just cards diff` when a card gains
a new version.

## Historical note

**`hdfc-millennia` is desk-checked and clears the gate.** Every rate, cap,
exclusion and fee was read from HDFC's own FAQ (dated 06 Feb 2026) and T&C
(published 27 Feb 2026), both cited in `provenance.sources`. Its cases are
built from the twelve worked examples the issuer publishes in FAQ Q12, so the
suite fails if HDFC's stated arithmetic and ours ever diverge. It is not yet
`statement-verified`, and the gate still warns about that.

**`axis-ace` is still an unverified draft and is correctly blocked.** Its
structure was sketched from general familiarity with the product, not read from
any issuer document. It is here to exercise the pipeline, not to be believed.

Two things learned while verifying the first card, both worth expecting again:

- HDFC still serves a marketing PDF describing the pre-2021 structure (5% on
  PayZapp and SmartBuy, 2.5% online). Issuer collateral goes stale in place, so
  prefer dated documents and record the date in `asOf`.
- A card's reward unit decides how its rate is modelled. A CashPoint is worth
  ₹1, so 5% is five points per completed ₹100 block — not a `rate` in basis
  points of paise, which would overstate by 100×. Check any percentage against a
  published worked example before believing it.
