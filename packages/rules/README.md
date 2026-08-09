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

Both seeded cards are **drafts and are correctly blocked**. Their structures
were sketched from general familiarity with the products, not read from any
issuer document, and every rate, cap and exclusion needs checking against
current terms before publication. `provenance.verification` is `unverified`,
`sources` is empty, and each file lists what specifically needs confirming.

They are here to exercise the pipeline, not to be believed.
