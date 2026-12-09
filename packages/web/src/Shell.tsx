import { type ReactElement, useState } from "react";
import { Link, NavLink, Route, Routes } from "react-router-dom";
import { GENERATED_ON } from "./generated/cards.js";
import { DEFAULT_PROFILE, type SpendProfile } from "./lib/profile.js";
import { Footer } from "./components/Footer.js";
import { CardDetail } from "./pages/CardDetail.js";
import { Docs } from "./pages/Docs.js";
import { Privacy, Terms } from "./pages/Legal.js";
import { Home } from "./pages/Home.js";

/**
 * Everything inside the router, so the same tree renders under `BrowserRouter`
 * in the browser and `StaticRouter` in the prerender pass.
 */
export function Shell(): ReactElement {
  // Held here rather than per page so changing the assumption on a card page
  // survives going back and looking up another card.
  const [profile, setProfile] = useState<SpendProfile>(DEFAULT_PROFILE);

  return (
    <div className="frame">
      <header className="masthead glass">
        <Link className="masthead__mark" to="/">
          eren
        </Link>
        <div className="masthead__end">
          <nav className="masthead__nav" aria-label="Main">
            <NavLink to="/docs">Docs</NavLink>
          </nav>
          <span className="masthead__stamp">rules as of {GENERATED_ON}</span>
        </div>
      </header>

      <main>
        <Routes>
          <Route path="/" element={<Home profile={profile} />} />
          <Route
            path="/card/:cardId"
            element={<CardDetail profile={profile} setProfile={setProfile} />}
          />
          <Route path="/docs" element={<Docs />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
        </Routes>
      </main>

      <Footer />
    </div>
  );
}
