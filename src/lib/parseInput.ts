import Papa from "papaparse";
import { Book, RawGoodreadsRow } from "./types";
import { nanoid } from "./nanoid";

/** `skipped` counts the malformed rows left out, whose columns may not line up with the header */
export function parseGoodreadsCSV(csvText: string): { books: Book[]; skipped: number } {
  const result = Papa.parse<RawGoodreadsRow>(csvText, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });

  // Papa Parse counts the header line in the row of a quoting error, but not in that of a wrong column count
  const malformed = new Set(
    result.errors.flatMap((e) => (e.row === undefined ? [] : [e.type === "Quotes" ? e.row - 1 : e.row]))
  );
  const books = result.data
    .filter((row, i) => !malformed.has(i) && row.Title?.trim())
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
        goodreadsId: row["Book Id"]?.trim() || undefined,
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
  return { books, skipped: malformed.size };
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

function isLibraryEntry(raw: unknown): raw is LibraryEntry {
  const entry = raw as LibraryEntry | null;
  return !!entry && Array.isArray(entry.shelves) &&
    [entry.id, entry.title, entry.author, entry.exclusiveShelf].every((v) => typeof v === "string");
}

export function parseLibraryJson(raw: unknown): Book[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new Error("The book list is empty or not a list.");

  const invalid = raw.findIndex((entry) => !isLibraryEntry(entry));
  if (invalid !== -1) throw new Error(`Entry ${invalid} of the book list is malformed.`);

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
