import { formatRupees } from "@nullorder/eren";
import { type ReactElement, useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { AppCta } from "../components/AppCta.js";
import { FloatStage, type Floater } from "../components/FloatStage.js";
import { CardFace, hueOf } from "../components/CardFace.js";
import { Room } from "../components/Room.js";
import { ExclusionBubbles } from "../components/Visuals.js";
import { capGroups, rateGroups } from "../lib/rates.js";
import { capHint, feeHint, netHint, openHint, rateGroupHint, rateHint } from "../lib/hints.js";
import { SpendBar } from "../components/SpendBar.js";
import { CARDS } from "../generated/cards.js";
import { annualOutcome } from "../lib/annual.js";
import { RULES_YEAR } from "../lib/asOf.js";
import type { SpendProfile } from "../lib/profile.js";

export function CardDetail({
  profile,
  setProfile,
}: {
  profile: SpendProfile;
  setProfile: (p: SpendProfile) => void;
}): ReactElement {
  const { cardId } = useParams();
  const entry = CARDS.find((c) => c.card.cardId === cardId);
  const outcome = useMemo(
    () => (entry ? annualOutcome(entry.card, profile, { year: RULES_YEAR }) : null),
    [entry, profile],
  );

  if (!entry || !outcome) {
    return (
      <section className="opening">
        <h1 className="opening__lead">No card by that id.</h1>
        <Link className="backlink" to="/">
          ← start again
        </Link>
      </section>
    );
  }

  const { card } = entry;
  const queries = card.provenance.openQuestions;
  const hue = hueOf(card.cardId);

  // Four headline figures, then the five best rates and the five biggest
  // ceilings. Radius is the hierarchy: the year's value is the largest thing
  // on the stage, the headline row next, and the detail smallest, scaled
  // within its group by how much it matters.
  const shownRates = rateGroups(card).slice(0, 5);
  const shownCaps = capGroups(card).slice(0, 5);
  const ratePeak = Math.max(...shownRates.map((g) => g.rateBps), 1);
  const capPeak = Math.max(...shownCaps.map((g) => g.valuePaise ?? 0), 1);

  const floaters: Floater[] = [
    {
      key: "net",
      figure: formatRupees(outcome.netPaise, { decimals: false }),
      label: "back a year, after the fee",
      hint: netHint(card, outcome),
      radius: 96,
      tone: "earn" as const,
    },
    {
      key: "rate",
      figure: `${(outcome.effectiveRateBps / 100).toFixed(2)}%`,
      label: "back on all spending",
      hint: rateHint(outcome),
      radius: 78,
      tone: "earn" as const,
    },
    {
      key: "fee",
      figure: outcome.feeWaived ? "waived" : formatRupees(outcome.feePaise, { decimals: false }),
      label: "annual fee",
      hint: feeHint(card, outcome),
      radius: 74,
      // A waived fee is money kept; a payable one is just a fact of the card.
      tone: outcome.feeWaived ? ("save" as const) : ("limit" as const),
    },
    {
      key: "open",
      figure: queries.length === 0 ? "verified" : String(queries.length),
      label: queries.length === 0 ? "every fact checked" : "facts nobody publishes",
      hint: openHint(queries.length),
      radius: 74,
      tone: queries.length === 0 ? ("save" as const) : ("flag" as const),
    },
    ...shownRates.map((g) => ({
      key: `rate-${g.label}`,
      figure: `${(g.rateBps / 100).toFixed(2)}%`,
      label: g.label,
      hint: rateGroupHint(g),
      radius: Math.round(48 + 18 * Math.sqrt(g.rateBps / ratePeak)),
      tone: "earn" as const,
    })),
    ...shownCaps.map((g) => ({
      key: `cap-${g.key}`,
      figure: g.valuePaise === null ? "capped" : formatRupees(g.valuePaise, { decimals: false }),
      // The long form ("Tata electronics spend, a month") wraps one word per
      // line inside a circle, so bubbles get the compact reading.
      label: g.compactLabel,
      hint: capHint(g),
      radius: Math.round(50 + 18 * Math.sqrt((g.valuePaise ?? 0) / capPeak)),
      tone: "limit" as const,
    })),
  ];

  return (
    <div style={{ "--card-hue": hue } as React.CSSProperties}>
      <Room hue={hue} />
      <Link className="backlink" to="/">
        ← another card
      </Link>

      <FloatStage items={floaters} seed={hue * 977 + card.cardId.length}>
        <CardFace
          cardId={card.cardId}
          issuer={card.issuer}
          network={card.networks[0] ?? ""}
          variant="hero"
        />
        <div className="float__caption">
          <span className="u-eyebrow">{card.issuer}</span>
          <h1 className="float__product">{card.productName}</h1>
        </div>
      </FloatStage>

      <SpendBar profile={profile} onChange={setProfile} />

      {outcome.hasUnresolved && (
        <p className="caveat">
          Some rules on this card turn on which merchant was paid, which a spend category cannot
          settle. They are left out of the figure rather than assumed, so the number above is a
          floor.
        </p>
      )}

      {card.exclusions.length > 0 && (
        <Section title="Earns nothing">
          <ExclusionBubbles card={card} />
        </Section>
      )}

      <AppCta cardName={card.productName} />
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }): ReactElement {
  return (
    <section className="clause">
      <div className="clause__head">
        <h2 className="clause__title">{title}</h2>
      </div>
      {children}
    </section>
  );
}
