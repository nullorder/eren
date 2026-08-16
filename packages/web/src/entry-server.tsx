import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
// react-router v7 merged the server entry into the main export; there is no
// longer a "react-router-dom/server" subpath.
import { StaticRouter } from "react-router-dom";
import { Shell } from "./Shell.js";

/** Renders one route to HTML for the prerender pass. */
export function render(path: string): string {
  return renderToString(
    <StrictMode>
      <StaticRouter location={path}>
        <Shell />
      </StaticRouter>
    </StrictMode>,
  );
}

export { allPaths, headFor } from "./head.js";
