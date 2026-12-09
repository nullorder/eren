/**
 * Writes real HTML for every route.
 *
 * The app stays a single-page app; this only means the first response for
 * `/card/hdfc-millennia` is that card's markup rather than an empty shell that
 * has to boot React before it says anything. Two things depend on it: search
 * engines, which are the whole SEO argument, and anyone on a slow connection,
 * who gets the card's rates before the bundle arrives.
 *
 * Run after `vite build` and `vite build --ssr`.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const clientDir = join(root, "dist");
const serverEntry = join(root, "dist-ssr", "entry-server.js");

const { render, allPaths, headFor, BASENAME } = (await import(serverEntry)) as {
  render: (path: string) => string;
  BASENAME: string;
  allPaths: () => string[];
  headFor: (path: string) => { title: string; description: string };
};

const template = readFileSync(join(clientDir, "index.html"), "utf8");

const TITLE = /<title>[\s\S]*?<\/title>/;
const DESCRIPTION = /<meta\s+name="description"[\s\S]*?\/?>/;
const ROOT = '<div id="root"></div>';

function pageFor(path: string): string {
  const head = headFor(path);
  const canonical = BASENAME + (path === "/" ? "/" : `${path}/`);

  // A silently unmatched replacement would ship 47 pages sharing one title and
  // one description, which is the exact failure prerendering is meant to fix
  // and which looks fine until someone checks a search result.
  for (const [what, pattern] of [
    ["title", TITLE],
    ["description meta", DESCRIPTION],
    ["root element", ROOT],
  ] as const) {
    const found = typeof pattern === "string" ? template.includes(pattern) : pattern.test(template);
    if (!found) throw new Error(`index.html has no ${what} for the prerender pass to replace`);
  }

  return template
    .replace(TITLE, `<title>${escapeHtml(head.title)}</title>`)
    .replace(
      DESCRIPTION,
      `<meta name="description" content="${escapeHtml(head.description)}" />\n` +
        `    <link rel="canonical" href="${canonical}" />\n` +
        `    <meta property="og:title" content="${escapeHtml(head.title)}" />\n` +
        `    <meta property="og:description" content="${escapeHtml(head.description)}" />`,
    )
    .replace(ROOT, `<div id="root">${render(path)}</div>`);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const paths = allPaths();
for (const path of paths) {
  const file = path === "/" ? join(clientDir, "index.html") : join(clientDir, path, "index.html");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, pageFor(path));
}

// A static host that knows nothing about client routing still needs somewhere
// to send an unknown path, and the shell is the only honest answer.
writeFileSync(join(clientDir, "404.html"), pageFor("/"));

console.log(`prerendered ${paths.length} page(s) to dist/`);
