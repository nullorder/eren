import type { ReactElement } from "react";

/**
 * The point of the site.
 *
 * Everything above is the summary; the reasoning behind each figure, the
 * sources it was read from, and the facts the issuer does not publish all live
 * in the app, where a reader can act on them.
 */
export function AppCta({ cardName }: { cardName: string }): ReactElement {
  return (
    <section className="cta glass">
      <p className="cta__lead">Every rule behind these numbers, in the app.</p>
      <p className="cta__body">
        The app shows what {cardName} pays on a purchase as you make it, ranks it against the rest
        of your wallet, and cites the issuer document behind every rate.
      </p>
      <span className="cta__soon">Coming to iOS and Android</span>
    </section>
  );
}
