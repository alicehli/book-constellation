import type { Book } from "./types";
import { bookKey, isRead } from "./normalize";

/** Every book on Alice's Goodreads, published by personal-website/build-books.mjs */
export const LIBRARY_URL = "https://www.alicehli.com/data/library.json";

export interface LibraryMerge {
  /** The library's books in its order, each keeping the id and enrichment of the book it matched */
  books: Book[];
  added: Book[];
  removed: Book[];
  /** Ids of books that are read now and were absent or not read before */
  newlyRead: string[];
}

/** Whole title including subtitle and series, unlike normTitle; "" when nothing is comparable */
function fullTitle(book: Book): string {
  return book.title.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const keyWhenTitled = (book: Book, key: string) => (fullTitle(book) ? key : undefined);

// Strictest first. The same title can appear under two Goodreads ids (a read copy and a
// to-read one), so the shelf has to be tried before title and author alone.
const FALLBACK_KEYS: ((book: Book) => string | undefined)[] = [
  (b) => keyWhenTitled(b, JSON.stringify([bookKey(b), b.exclusiveShelf, fullTitle(b)])),
  (b) => JSON.stringify([bookKey(b), b.exclusiveShelf]),
  (b) => bookKey(b),
  (b) => keyWhenTitled(b, fullTitle(b)),
];

/** Makes `existing` match `incoming` exactly, keeping the ids and enrichment of matched books. */
export function mergeLibrary(existing: Book[], incoming: Book[]): LibraryMerge {
  const matches = new Map<Book, Book>(); // incoming → existing
  const used = new Set<Book>();

  const matchBy = (candidates: Book[], keyOf: (book: Book) => string | undefined) => {
    const available = new Map<string, Book[]>();
    for (const book of candidates) {
      const key = keyOf(book);
      if (key === undefined || used.has(book)) continue;
      available.set(key, [...(available.get(key) ?? []), book]);
    }
    for (const book of incoming) {
      const key = keyOf(book);
      if (key === undefined || matches.has(book)) continue;
      const match = available.get(key)?.shift();
      if (!match) continue;
      matches.set(book, match);
      used.add(match);
    }
  };

  matchBy(existing, (b) => b.goodreadsId);
  const withoutGoodreadsId = existing.filter((b) => !b.goodreadsId);
  for (const keyOf of FALLBACK_KEYS) matchBy(withoutGoodreadsId, keyOf);

  const added: Book[] = [];
  const newlyRead: string[] = [];
  const books = incoming.map((book) => {
    const match = matches.get(book);
    if (!match) added.push(book);
    const merged = match ? { ...book, id: match.id, ...enrichmentOf(match) } : book;
    if (isRead(merged) && !(match && isRead(match))) newlyRead.push(merged.id);
    return merged;
  });

  return { books, added, removed: existing.filter((b) => !used.has(b)), newlyRead };
}

/** The fields that come from Google Books rather than Goodreads */
export function enrichmentOf(book: Book) {
  const { subjects, coverUrl, publishedYear, description, googleBooksId, enriched } = book;
  return { subjects, coverUrl, publishedYear, description, googleBooksId, enriched };
}
