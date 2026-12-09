/**
 * Social links.
 *
 * Left empty deliberately: an icon pointing at an account that does not exist
 * is worse than no icon, so the footer renders only the entries with a URL.
 * Fill one in and it appears.
 */
export interface Social {
  id: "github" | "x" | "discord" | "reddit";
  label: string;
  url: string;
}

export const SOCIALS: Social[] = [
  { id: "github", label: "GitHub", url: "https://github.com/nullorder/eren" },
  { id: "x", label: "X", url: "https://x.com/orderofnull" },
  { id: "discord", label: "Discord", url: "https://discord.gg/AJMEeFXxXy" },
  { id: "reddit", label: "Reddit", url: "" },
];

/**
 * Where a card request lands when the search comes up empty.
 *
 * A mailto because the site has no backend by design, and a request that opens
 * the reader's own mail client is the one mechanism that works with zero
 * infrastructure and zero data collected. Swap for a form URL when one exists.
 */
export const CARD_REQUEST_EMAIL = "eren@nullorder.com";
