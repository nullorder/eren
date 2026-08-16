import { GENERATED_ON } from "../generated/cards.js";

/**
 * The year the rulesets were built, used wherever a date is needed.
 *
 * Prerendered markup has to match what the browser renders when it hydrates, so
 * nothing may read the wall clock. Keying off the build date is also the honest
 * choice: the generated data holds the card version in force on that day, so
 * evaluating against any other date would use one card's rules under another
 * date's label.
 */
export const RULES_YEAR = Number(GENERATED_ON.slice(0, 4));
