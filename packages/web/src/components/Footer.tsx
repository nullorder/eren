import type { ReactElement } from "react";
import { Link } from "react-router-dom";
import { SOCIALS } from "../config.js";
import { SocialIcon } from "./SocialIcon.js";

export function Footer(): ReactElement {
  const socials = SOCIALS.filter((s) => s.url !== "");

  return (
    <footer className="footer">
      <div className="footer__bar">
        <Link className="footer__mark" to="/">
          eren
        </Link>

        <nav className="footer__nav" aria-label="Site">
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
        </nav>

        {socials.length > 0 && (
          <div className="footer__socials">
            {socials.map((s) => (
              <SocialIcon key={s.id} social={s} />
            ))}
          </div>
        )}
      </div>

      {/*
       * The one accuracy line that has to stay. No third party can see the
       * merchant category code a bank actually settles a transaction under, so
       * a category here is an assumption about the merchant rather than a fact
       * about the transaction — and every figure on the site follows from it.
       */}
      <p className="footer__note">
        Rates are modelled from issuers&rsquo; own dated documents. No merchant category code is
        visible to anyone but the bank, so a spend category is an assumption about the merchant
        rather than a fact about the transaction.
      </p>
    </footer>
  );
}
