import { formatRupees } from "@nullorder/eren";
import { type ReactElement, useState } from "react";
import { monthlyTotalPaise, scaleProfile, type SpendProfile } from "../lib/profile.js";

const MIN_RUPEES = 10_000;
const MAX_RUPEES = 300_000;
const STEP_RUPEES = 5_000;

/**
 * The spend assumption, stated on one line and never hidden.
 *
 * Every figure on the page is a function of this number. A slider rather than
 * presets, because the interesting question is usually "what about my spend",
 * which is never one of four round numbers. Dragging recomputes the whole year
 * live — one card's simulation is cheap enough to follow the thumb.
 */
export function SpendBar({
  profile,
  onChange,
}: {
  profile: SpendProfile;
  onChange: (next: SpendProfile) => void;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const monthly = monthlyTotalPaise(profile);
  const rupees = Math.round(monthly / 100);
  const clamped = Math.min(MAX_RUPEES, Math.max(MIN_RUPEES, rupees));
  const fill = ((clamped - MIN_RUPEES) / (MAX_RUPEES - MIN_RUPEES)) * 100;

  return (
    <>
      <div className="assumption glass">
        <span className="assumption__reading">
          Assuming{" "}
          <span className="assumption__value">{formatRupees(monthly, { decimals: false })}</span> a
          month across {profile.lines.length} categories
        </span>

        <input
          className="assumption__slider"
          type="range"
          min={MIN_RUPEES}
          max={MAX_RUPEES}
          step={STEP_RUPEES}
          value={clamped}
          aria-label="Monthly spend"
          aria-valuetext={`${formatRupees(monthly, { decimals: false })} a month`}
          style={{ "--fill": `${fill}%` } as React.CSSProperties}
          onChange={(e) => onChange(scaleProfile(profile, Number(e.target.value) * 100))}
        />

        <button
          type="button"
          className="tick"
          aria-pressed={open}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          split
        </button>
      </div>

      {open && (
        <div className="splitter glass">
          <p className="u-soft" style={{ fontSize: "0.82rem", margin: 0 }}>
            Transactions a month matter as much as the amount. Surcharge waivers are written as
            per-transaction bands, so one ₹5,000 fill and four ₹1,250 fills do not pay the same.
          </p>
          <table className="split">
            <thead>
              <tr>
                <th>Category</th>
                <th>₹ / month</th>
                <th>Transactions</th>
              </tr>
            </thead>
            <tbody>
              {profile.lines.map((line, i) => (
                <tr key={line.category}>
                  <td>{line.label}</td>
                  <td>
                    <input
                      type="number"
                      min={0}
                      step={500}
                      aria-label={`${line.label} spend per month`}
                      value={Math.round(line.monthlyPaise / 100)}
                      onChange={(e) => {
                        const lines = [...profile.lines];
                        lines[i] = { ...line, monthlyPaise: Number(e.target.value) * 100 };
                        onChange({ ...profile, lines, label: "Custom" });
                      }}
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      aria-label={`${line.label} transactions per month`}
                      value={line.txnsPerMonth}
                      onChange={(e) => {
                        const lines = [...profile.lines];
                        lines[i] = { ...line, txnsPerMonth: Math.max(1, Number(e.target.value)) };
                        onChange({ ...profile, lines, label: "Custom" });
                      }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
