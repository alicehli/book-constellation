import Papa from "papaparse";
import { Book, RawGoodreadsRow } from "./types";
import { nanoid } from "./nanoid";

export function parseGoodreadsCSV(csvText: string): Book[] {
  const result = Papa.parse<RawGoodreadsRow>(csvText, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });

  return result.data
    .filter((row) => row.Title?.trim())
    .map((row) => {
      const shelvesRaw = row["Bookshelves"] ?? "";
      const shelves = shelvesRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const rating = parseInt(row["My Rating"] ?? "0", 10);
      const exclusiveShelf = row["Exclusive Shelf"]?.trim() || undefined;

      return {
        id: nanoid(),
        title: row["Title"].trim(),
        author: row["Author"]?.trim() ?? "",
        rating: rating > 0 ? rating : undefined,
        dateRead: row["Date Read"]?.trim() || undefined,
        shelves,
        exclusiveShelf,
        review: row["My Review"]?.trim() || undefined,
        subjects: [],
        enriched: false,
      } satisfies Book;
    });
}

interface LibraryEntry {
  id: string;
  title: string;
  author: string;
  rating: number; // 0 when unrated
  read: string; // "" when undated
  shelves: string[];
  exclusiveShelf: string;
  review: string;
}

/** Books from alicehli.com's library.json. Throws when `raw` is not a non-empty array. */
export function parseLibraryJson(raw: unknown): Book[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new Error("The book list is empty or not a list.");

  return (raw as LibraryEntry[]).map((entry) => ({
    id: nanoid(),
    goodreadsId: entry.id,
    title: entry.title,
    author: entry.author,
    rating: entry.rating || undefined,
    dateRead: entry.read || undefined,
    shelves: entry.shelves,
    exclusiveShelf: entry.exclusiveShelf,
    review: entry.review || undefined,
    subjects: [],
    enriched: false,
  }));
}

// One title per line — commas are common inside titles ("Guns, Germs, and Steel")
export function parsePlainText(raw: string): string[] {
  return raw
    .split(/\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}
