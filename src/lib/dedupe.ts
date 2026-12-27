import type { Book } from "./types";
import { bookKey, isRead } from "./normalize";

/** Collapse duplicate imports of the same book, keeping the most complete copy */
export function deduplicateBooks(books: Book[]): Book[] {
  const groups = new Map<string, Book[]>();
  for (const book of books) {
    const key = bookKey(book);
    const group = groups.get(key) ?? [];
    group.push(book);
    groups.set(key, group);
  }

  const result: Book[] = [];
  for (const group of groups.values()) {
    if (group.length === 1) {
      result.push(group[0]);
      continue;
    }
    const best = group.reduce((a, b) => {
      const score = (x: Book) =>
        (isRead(x) ? 10 : 0) +
        (x.review ? 4 : 0) +
        x.shelves.length +
        (x.rating ?? 0) +
        x.subjects.length;
      return score(b) > score(a) ? b : a;
    });
    result.push(best);
  }
  return result;
}
