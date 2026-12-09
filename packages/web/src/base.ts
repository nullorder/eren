/**
 * Where the site is served from: "/" on its own domain, "/eren" on GitHub Pages.
 * Set at build time through BASE_PATH, which vite.config.ts passes on as `base`.
 */
export const BASENAME = import.meta.env.BASE_URL.replace(/\/$/, "");
