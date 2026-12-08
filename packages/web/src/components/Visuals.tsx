import type { Card } from "@nullorder/eren";
import type { ReactElement } from "react";
import { chipLabel } from "../lib/rates.js";

/**
 * What earns nothing, as red-glowing bubbles.
 *
 * Same bubble language as the stage above, same reserved meaning for red. They
 * bob on CSS alone rather than joining the physics, because a list is allowed
 * to stay where the reader left it.
 */
export function ExclusionBubbles({ card }: { card: Card }): ReactElement {
  return (
    <ul className="noearn">
      {card.exclusions.map((e, i) => {
        const label = chipLabel(e.id);
        // Just enough circle for its own words.
        const d = Math.round(Math.min(134, Math.max(88, 52 + label.length * 3.4)));
        return (
          <li
            key={e.id}
            className="noearn__bubble"
            style={{
              width: `${d}px`,
              height: `${d}px`,
              animationDelay: `-${(i * 1.3).toFixed(1)}s`,
              animationDuration: `${8 + (i % 4)}s`,
            }}
          >
            {label}
          </li>
        );
      })}
    </ul>
  );
}
