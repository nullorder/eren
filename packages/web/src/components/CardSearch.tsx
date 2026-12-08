import { formatRupees } from "@nullorder/eren";
import { type ReactElement, useId, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CARD_REQUEST_EMAIL } from "../config.js";
import { CARDS } from "../generated/cards.js";
import { annualOutcome } from "../lib/annual.js";
import { RULES_YEAR } from "../lib/asOf.js";
import type { SpendProfile } from "../lib/profile.js";
import { CardFace } from "./CardFace.js";

const LIMIT = 7;

/**
 * The only way into the site.
 *
 * There is no list of 46 cards because a list is a decision the reader has not
 * been asked to make yet. They already know which card is in their pocket; the
 * job is to take that name and get out of the way.
 */
export function CardSearch({ profile }: { profile: SpendProfile }): ReactElement {
  const navigate = useNavigate();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (needle.length < 2) return [];
    return CARDS.filter((entry) =>
      `${entry.card.productName} ${entry.card.issuer}`.toLowerCase().includes(needle),
    )
      .map((entry) => ({
        entry,
        outcome: annualOutcome(entry.card, profile, { year: RULES_YEAR }),
      }))
      .sort((a, b) => b.outcome.netPaise - a.outcome.netPaise)
      .slice(0, LIMIT);
  }, [query, profile]);

  const open = matches.length > 0;

  function choose(cardId: string): void {
    navigate(`/card/${cardId}`);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>): void {
    if (!open) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((i) => (i + 1) % matches.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((i) => (i - 1 + matches.length) % matches.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const picked = matches[active] ?? matches[0];
      if (picked) choose(picked.entry.card.cardId);
    } else if (event.key === "Escape") {
      setQuery("");
    }
  }

  return (
    <div className="search">
      <input
        ref={inputRef}
        className="search__field"
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        aria-label="Find a credit card by name"
        placeholder="Type a card name"
        autoComplete="off"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
      />

      <p className="search__hint u-eyebrow" aria-live="polite">
        {query.trim().length === 0 ? (
          `${CARDS.length} cards · rates read from issuer documents`
        ) : open ? (
          `${matches.length} match${matches.length === 1 ? "" : "es"}`
        ) : query.trim().length < 2 ? (
          "keep typing"
        ) : (
          <>
            no card by that name
            <a
              className="search__request"
              href={`mailto:${CARD_REQUEST_EMAIL}?subject=${encodeURIComponent(
                `Card request: ${query.trim()}`,
              )}&body=${encodeURIComponent(
                `Please add "${query.trim()}" to Eren.`,
              )}`}
            >
              request this card →
            </a>
          </>
        )}
      </p>

      {open && (
        <ul className="search__results glass" id={listId} role="listbox" aria-label="Matching cards">
          {matches.map(({ entry, outcome }, i) => (
            <li key={entry.card.cardId} role="none">
              <button
                type="button"
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className="search__option"
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(entry.card.cardId)}
              >
                <CardFace
                  cardId={entry.card.cardId}
                  issuer={entry.card.issuer}
                  network={entry.card.networks[0] ?? ""}
                />
                <span>
                  <span className="search__option-issuer">{entry.card.issuer}</span>
                  <span className="search__option-name">{entry.card.productName}</span>
                </span>
                <span className="search__option-value">
                  {formatRupees(outcome.netPaise, { decimals: false })}/yr
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
