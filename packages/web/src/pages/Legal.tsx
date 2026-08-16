import type { ReactElement } from "react";
import { Link } from "react-router-dom";
import { Room } from "../components/Room.js";
import { CARDS, GENERATED_ON } from "../generated/cards.js";

/**
 * Both legal pages are short because the site genuinely is: a static bundle of
 * card rules with every figure computed in the reader's own browser. Padding
 * them out with clauses that do not apply would be its own kind of dishonesty.
 */
export function Privacy(): ReactElement {
  return (
    <>
      <Room hue={222} />
      <Link className="backlink" to="/">
        ← back
      </Link>
      <article className="prose">
        <h1>Privacy</h1>
        <p className="prose__lead">
          Eren collects nothing. There is no account to create, no cookie set, and no analytics
          script on any page.
        </p>

        <h2>What happens when you use the site</h2>
        <p>
          The card rules are static files served with the page. Every figure you see, whether the
          annual value, the effective rate or the category breakdown, is computed in your browser
          from those files. Nothing about what you searched for, which card you opened, or what spend
          you entered is sent anywhere, because there is no server to send it to.
        </p>

        <h2>What is stored on your device</h2>
        <p>
          Nothing. The spend assumption you set lasts as long as the tab and is gone when you
          close it.
        </p>

        <h2>Third parties</h2>
        <p>
          The only outbound links are the issuer documents cited on each card page. Following one
          takes you to that bank&rsquo;s site, which has its own policy. Whoever hosts this site
          will keep ordinary web server logs.
        </p>

        <h2>Contact</h2>
        <p>
          If something here is wrong, it should be corrected rather than argued about. Use the
          links in the footer.
        </p>
      </article>
    </>
  );
}

export function Terms(): ReactElement {
  return (
    <>
      <Room hue={222} />
      <Link className="backlink" to="/">
        ← back
      </Link>
      <article className="prose">
        <h1>Terms</h1>
        <p className="prose__lead">
          Eren tells you what a card&rsquo;s published rules pay. It is not financial advice, not
          an offer, and not a substitute for the issuer&rsquo;s own terms.
        </p>

        <h2>What the figures are</h2>
        <p>
          Each of the {CARDS.length} cards is modelled from that issuer&rsquo;s dated documents,
          which are linked on the card&rsquo;s page along with the date they were read. The rules
          on this site were last built on {GENERATED_ON}. Issuers change terms without notice, and
          a figure here is only as current as that date.
        </p>

        <h2>What the figures are not</h2>
        <p>
          A year&rsquo;s value is a simulation of the spend assumption shown on the page, not a
          projection of your spending and not a quote. Where a card&rsquo;s rules turn on
          something a spend category cannot settle, usually which merchant was paid, those rules
          are left out of the total rather than guessed, and the card page says so. Where the
          issuer does not publish a fact the figure depends on, the card page lists it.
        </p>

        <h2>If the two disagree</h2>
        <p>
          The issuer&rsquo;s terms govern. If a card page and a bank&rsquo;s document conflict,
          the bank is right and this site has a bug worth reporting.
        </p>

        <h2>Trademarks</h2>
        <p>
          Card and issuer names are used to identify the products described. No card art or logo
          is reproduced. The coloured cards on this site are generated and resemble nothing.
        </p>
      </article>
    </>
  );
}
