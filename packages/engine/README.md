# @nullorder/eren

[![npm](https://img.shields.io/npm/v/@nullorder/eren)](https://www.npmjs.com/package/@nullorder/eren)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

The rules engine behind [eren](https://github.com/nullorder/eren): given a
credit card's ruleset and a transaction, what the card pays, in rupees, and
why. Pure TypeScript, no I/O, no framework.

```bash
npm install @nullorder/eren
```

Card rulesets come from [`@nullorder/eren-rules`](https://www.npmjs.com/package/@nullorder/eren-rules),
or you can write your own against the schema exported here (`zCard`).

```ts
import { evaluate } from "@nullorder/eren";

const result = evaluate(card, {
  amountPaise: 200_000, // ₹2,000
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
and a `confidence` score with reasons. `rankWallet` ranks several cards for one
transaction.

- **Money is integer paise.** Point counts are exact integers, because the
  issuer's award is exact. Only redemption value, a genuine estimate, rounds.
- **Unknowns are reported, never guessed.** A rule that needs an MCC the caller
  did not supply comes back in `unresolved` instead of being skipped or applied.
- **A card does not have one reward rate.** The valuation used travels with the
  result.

Figures are only as good as the ruleset behind them. They are for information,
not financial advice: the issuer's own terms win.

MIT licensed.
