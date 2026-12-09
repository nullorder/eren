import type { ReactElement } from "react";
import { BrowserRouter } from "react-router-dom";
import { BASENAME } from "./base.js";
import { Shell } from "./Shell.js";

export function App(): ReactElement {
  return (
    <BrowserRouter basename={BASENAME}>
      <Shell />
    </BrowserRouter>
  );
}
