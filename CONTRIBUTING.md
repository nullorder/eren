# Contributing to eren

Thanks for helping. eren is only useful while its rulesets match what the
issuers actually pay, and issuers change their terms often and quietly.

## The easiest way to help: report a change

If a card's terms changed, or a figure here looks wrong, open a
[card terms changed](https://github.com/nullorder/eren/issues/new?template=card-changed.yml)
issue. Include a link to the issuer's own document (T&C, MITC, product page or
change notice) and the date it takes effect. A link to a blog or forum post is
a fine lead, but a ruleset can only change on the issuer's word.

## Changing a ruleset

Read the [rules README](packages/rules/README.md) first. It explains the
schema, how to match the way the issuer wrote a rule, and the publish gate. In
short:

1. **Never edit a published version.** When terms change, add a new file named
   after the new `effectiveFrom`, and close the previous version with
   `effectiveTo` set to the day before.
2. **Cite the issuer.** Every ruleset lists its sources in
   `provenance.sources`, each with a URL, a title that names the document and
   its date, and the day you read it. Prefer a dated document over a product
   page.
3. **Don't guess.** Anything the issuer doesn't state goes in
   `provenance.openQuestions`, not into a rule. The gate blocks a card with
   open questions; that is intended.
4. **Add evidence.** Reproduce any worked example the issuer publishes as a
   known-good case with `"basis": "issuer-terms"` and a `source` quoting it.
   Cases with `"basis": "engine-behaviour"` only restate the engine's
   arithmetic and don't count as evidence.
5. **Keep money in integer paise**, and keep units in field names
   (`limitPaise`, `limitUnits`).
6. **Run the gate.** `just check` typechecks and runs every test, including
   your cases. `just status` shows each card's publish-gate result, and
   `just cards diff <card> <from> <to>` shows what a new version changes.

Keep personal details out of rulesets: describe what the issuer states, not
which cards you hold or what you spent.

## Changing the engine

The engine is pure TypeScript with no I/O. A change to how something is
computed needs a test in `packages/engine/test`, and the known-good cases for
every card must still pass. Open an issue first for anything that changes the
schema, since every ruleset depends on it.

## Licence

By contributing, you agree that code you contribute is licensed under the
[MIT License](LICENSE) and card data you contribute under
[CC BY 4.0](LICENSE-DATA).
