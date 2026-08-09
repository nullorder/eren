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

# Remove build output
clean:
    rm -rf packages/*/dist
