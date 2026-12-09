# @nullorder/eren-web

The card explorer: search a card, see what a year on it is worth, and what the
app will tell you beyond that. A static site — every figure is computed in the
browser by `@nullorder/eren`, and nothing is collected or sent anywhere.

## Running it

```bash
just web
```

Dev server at `http://localhost:5173`. Card data is regenerated from
`packages/rules` on every start, so the site always reflects the current
rulesets. `just web-data` regenerates the data without starting the server.

## Building it

```bash
pnpm --filter @nullorder/eren-web build
```

The build runs five steps in order: regenerate the card data, typecheck, build
the client bundle, build the server bundle, and prerender. The output is
`dist/` — plain static files, one real HTML page per route (home, docs, one
per card, privacy, terms), each with its own title, description and canonical tag,
plus a `404.html`.

It is live at [nullorder.org/eren](https://nullorder.org/eren/),
which the `pages` workflow rebuilds on every push to `main`. A host that
serves the site from a subpath needs `BASE_PATH` set for the build, as the
workflow does with `BASE_PATH=/eren/`; on its own domain, leave it unset.

Deploying anywhere else is serving `dist/` from a static host. Two things to
configure on the host:

- serve `404.html` for unknown paths, so client-side routing has a landing
  place
- nothing else — there is no server component

Because the card data is baked in at build time, **a change to the rulesets is
a rebuild**, which is the point: the site cannot drift from the data.

The docs page shows the versions of `@nullorder/eren` and `@nullorder/eren-rules`
on npm, looked up when the data is generated. Offline, it says "published" and
leaves the number out.

## Configuration

Both knobs live in [`src/config.ts`](src/config.ts):

- `CARD_REQUEST_EMAIL` — where "request this card" mailtos go when a search
  comes up empty
- `SOCIALS` — footer icons; entries with an empty `url` are not rendered, so
  fill one in and it appears

## How the year is computed

`src/lib/annual.ts` simulates twelve months of a spend profile transaction by
transaction against a ledger that carries state forward, so monthly caps fill
up and milestones are crossed when they would really be crossed. Transactions
per month matter as much as amounts — surcharge waivers are per-transaction
bands — which is why the spend profile models both. Rules the engine cannot
decide from a category alone are left out of the figure and the page says so.
