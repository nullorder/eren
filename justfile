# Eren task runner. Run `just` with no arguments to list recipes.

default:
    @just --list

# Install workspace dependencies
install:
    pnpm install

# Run every test suite
test:
    pnpm -r test

# Typecheck every package
typecheck:
    pnpm -r typecheck

# Compile every package to dist/
build:
    pnpm -r build

# Typecheck and test. This is the gate before committing.
check: typecheck test

# Card authoring tools. `just cards` on its own lists the commands.
cards *ARGS:
    @pnpm -r build >/dev/null && node packages/rules/dist/cli.js {{ARGS}}

# Every modelled card, its publish-gate result, and coverage of the target set
status: (cards "status")

# Publish the engine and the rules to npm, then tag the release. Run `npm login` first.
publish:
    #!/usr/bin/env bash
    set -euo pipefail
    version=$(node -p 'require("./packages/engine/package.json").version')
    rules=$(node -p 'require("./packages/rules/package.json").version')
    tag="v$version"
    [ "$version" = "$rules" ] || { echo "The engine is $version but the rules are $rules. Bump both to the same version."; exit 1; }
    [ "$(git branch --show-current)" = main ] || { echo "Publish from main."; exit 1; }
    [ -z "$(git status --porcelain)" ] || { echo "The working tree has uncommitted changes."; exit 1; }
    git fetch -q origin main --tags
    [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || { echo "main is not the same as origin/main. Pull or push first."; exit 1; }
    git rev-parse -q --verify "refs/tags/$tag" >/dev/null && { echo "$tag is already tagged. Bump the version first."; exit 1; }
    who=$(npm whoami 2>/dev/null) || { echo "Not logged in to npm. Run npm login, then just publish again."; exit 1; }
    pnpm -r build
    pnpm -r typecheck
    pnpm -r test
    read -r -p "Publish @nullorder/eren and @nullorder/eren-rules $version as $who, and push $tag? [y/N] " ok
    [ "$ok" = y ] || [ "$ok" = Y ] || { echo "Nothing published."; exit 1; }
    pnpm -r --filter @nullorder/eren --filter @nullorder/eren-rules publish
    git tag -a "$tag" -m "$tag"
    git push origin "$tag"

# What `npm publish` would ship for the engine and the rules, without publishing
publish-dry:
    pnpm --filter @nullorder/eren --filter @nullorder/eren-rules publish --dry-run --no-git-checks

# Remove build output
clean:
    rm -rf packages/*/dist

# Run the web card explorer against the current rulesets
web:
    pnpm --filter @nullorder/eren-web dev

# Regenerate the web app's card data from packages/rules
web-data:
    pnpm --filter @nullorder/eren-web data
