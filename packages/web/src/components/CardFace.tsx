import type { ReactElement } from "react";

/**
 * The only colour on the page.
 *
 * Issuer logos and card art are trademarked, so nothing here is taken from the
 * real product: the palette is derived from the card id, which makes a card
 * recognisable across the site without borrowing anything. Since it is the sole
 * source of colour, it is also the only element carrying a shadow — one object
 * sitting on an otherwise flat sheet.
 */
/** The card's hue, also used to light the room behind the page. */
export function hueOf(cardId: string): number {
  return hash(cardId) % 360;
}

export function CardFace({
  cardId,
  issuer,
  network,
  variant = "sm",
}: {
  cardId: string;
  issuer: string;
  network: string;
  variant?: "sm" | "hero";
}): ReactElement {
  const hue = hueOf(cardId);
  const lean = 24 + (hash(`${cardId}-lean`) % 46);
  const dark = 14 + (hash(`${cardId}-dark`) % 12);

  return (
    <div
      className={`cardface cardface--${variant}`}
      style={{
        background:
          `linear-gradient(148deg, hsl(${hue} 42% ${dark + 16}%) 0%, ` +
          `hsl(${(hue + lean) % 360} 34% ${dark + 5}%) 52%, ` +
          `hsl(${(hue + lean * 2) % 360} 28% ${dark}%) 100%)`,
      }}
      role="img"
      aria-label={`Abstract representation of the ${issuer} ${cardId} card`}
    >
      <span className="cardface__issuer">{issuer}</span>
      <span className="cardface__chip" />
      <span className="cardface__network">{network}</span>
    </div>
  );
}

function hash(value: string): number {
  let out = 0;
  for (let i = 0; i < value.length; i++) out = (out * 31 + value.charCodeAt(i)) >>> 0;
  return out;
}
