import { isRead } from "./normalize";
import type { Book } from "./types";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Goodreads "2025/11/14" → "Nov 14, 2025"; unknown formats pass through unchanged */
export function formatDateRead(raw: string): string {
  const m = raw.match(/^(\d{4})[/-](\d{1,2})(?:[/-](\d{1,2}))?$/);
  if (!m) return raw;
  const month = MONTHS[parseInt(m[2], 10) - 1];
  if (!month) return raw;
  return m[3] ? `${month} ${parseInt(m[3], 10)}, ${m[1]}` : `${month} ${m[1]}`;
}

/** Claude theme slugs ("grief-and-loss") → readable labels ("grief and loss") */
export function formatTheme(theme: string): string {
  return theme.replace(/[-_]+/g, " ").trim();
}

/** How many full, half and empty stars draw a 0–5 rating */
export function starParts(rating: number): { full: number; half: number; empty: number } {
  const full = Math.floor(rating);
  const half = rating % 1 > 0 ? 1 : 0;
  return { full, half, empty: 5 - full - half };
}

/** Title without its subtitle or series: "Dune: Deluxe Edition" → "Dune", "Dune (Dune, #1)" → "Dune" */
export function shortTitle(title: string): string {
  return title.replace(/(?<=.)(:| \().*$/, "").trim();
}

/** ASCII words joined by "-": "L'Étranger" → "l-etranger". Empty when the text has no such words. */
function slugify(text: string): string {
  const plain = text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return (plain.match(/[a-z0-9]+/g) ?? []).join("-");
}

/**
 * The page slug of each read book, by book id. Slugs must not move once shared, so when two books
 * want the same one, the book read first keeps it and later ones add their author's last name.
 */
export function bookSlugs(books: Book[]): Map<string, string> {
  const UNDATED = "9999"; // sorts after every date, so an undated book counts as read last
  const inReadOrder = books
    .filter(isRead)
    .sort((a, b) => (a.dateRead ?? UNDATED).localeCompare(b.dateRead ?? UNDATED));

  const slugs = new Map<string, string>();
  const taken = new Set<string>();
  for (const book of inReadOrder) {
    const base = slugify(shortTitle(book.title)) || `book-${book.goodreadsId ?? book.id}`;
    const withAuthor = `${base}-${slugify(book.author.trim().split(/\s+/).at(-1)!)}`;
    let slug = taken.has(base) ? withAuthor : base;
    for (let n = 2; taken.has(slug); n++) slug = `${withAuthor}-${n}`;
    taken.add(slug);
    slugs.set(book.id, slug);
  }
  return slugs;
}
