/** Where the site lives. SITE_URL is only read on the server; in the browser this is always the live site. */
export const SITE_URL = process.env.SITE_URL ?? "https://aliceinstories.com";
export const SITE_TITLE = "Alice's reading galaxy";
export const SITE_DESCRIPTION = "Every book Alice Li has read, as a galaxy of stars joined by shared themes.";

export const bookPath = (slug: string) => `/book/${slug}`;
export const bookPageTitle = (bookTitle: string) => `${bookTitle} — ${SITE_TITLE}`;
