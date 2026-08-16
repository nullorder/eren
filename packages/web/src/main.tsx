import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { App } from "./App.js";
import "./styles.css";

const root = document.getElementById("root")!;
const tree = (
  <StrictMode>
    <App />
  </StrictMode>
);

// Prerendered pages ship real markup, so attach to it rather than throwing it
// away and painting the same tree a second time.
if (root.hasChildNodes()) hydrateRoot(root, tree);
else createRoot(root).render(tree);
