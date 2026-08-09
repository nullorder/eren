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

# Remove build output
clean:
    rm -rf packages/*/dist
