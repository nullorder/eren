import type { ReactElement } from "react";
import { BrowserRouter } from "react-router-dom";
import { Shell } from "./Shell.js";

export function App(): ReactElement {
  return (
    <BrowserRouter>
      <Shell />
    </BrowserRouter>
  );
}
