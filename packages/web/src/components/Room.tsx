import type { ReactElement } from "react";

/**
 * The light the card casts on the room.
 *
 * Rendered rather than attached to `body`, so the colour is present in the
 * prerendered HTML and needs no script to appear. It sits behind everything and
 * is what the glass surfaces refract.
 */
export function Room({ hue }: { hue: number }): ReactElement {
  return <div className="room" style={{ "--card-hue": hue } as React.CSSProperties} aria-hidden="true" />;
}
