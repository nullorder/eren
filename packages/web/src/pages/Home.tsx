import type { ReactElement } from "react";
import { useNavigate } from "react-router-dom";
import { CardSearch } from "../components/CardSearch.js";
import { Room } from "../components/Room.js";
import { CARDS } from "../generated/cards.js";
import type { SpendProfile } from "../lib/profile.js";

export function Home({ profile }: { profile: SpendProfile }): ReactElement {
  const navigate = useNavigate();

  // Random is fine here: a click handler never runs during prerender or
  // hydration, so the server and client stay in agreement.
  const eenieMeenie = (): void => {
    const pick = CARDS[Math.floor(Math.random() * CARDS.length)];
    if (pick) navigate(`/card/${pick.card.cardId}`);
  };

  return (
    <>
      <Room hue={222} />
      <section className="opening">
        <h1 className="opening__lead">What the card actually pays.</h1>
        <p className="opening__sub">
          Every rate here is read from the issuer&rsquo;s own dated terms, with the caps and
          exclusions the headline leaves out, and with the facts nobody publishes marked as such
          rather than guessed.
        </p>
        <CardSearch profile={profile} />
        <div className="lucky">
          <span className="lucky__or u-eyebrow">or</span>
          <button type="button" className="lucky__button" onClick={eenieMeenie}>
            eenie meenie
          </button>
          <span className="lucky__hint u-eyebrow">a card at random</span>
        </div>
      </section>
    </>
  );
}
