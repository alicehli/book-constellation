import { describe, expect, it } from "vitest";
import { bookSlugs, starParts } from "./format";
import type { Book } from "./types";

describe("starParts", () => {
  it.each([
    [2.5, { full: 2, half: 1, empty: 2 }],
    [3.5, { full: 3, half: 1, empty: 1 }],
    [5, { full: 5, half: 0, empty: 0 }],
  ])("splits %s stars", (rating, parts) => {
    expect(starParts(rating)).toEqual(parts);
  });
});

describe("bookSlugs", () => {
  const book = (id: string, title: string, fields: Partial<Book> = {}): Book => ({
    id, title, author: "Some Author", shelves: [], exclusiveShelf: "read", subjects: [], enriched: true, ...fields,
  });
  const slugsOf = (...books: Book[]) => Object.fromEntries(bookSlugs(books));

  it("uses the short title in plain ASCII", () => {
    expect(slugsOf(book("a", "L'Étranger"), book("b", "Shoe Dog: A Memoir"), book("c", "Dune (Dune, #1)")))
      .toEqual({ a: "l-etranger", b: "shoe-dog", c: "dune" });
  });

  it("gives a shared title to the book read first, whatever the order", () => {
    const vance = book("vance", "Elon Musk: Tesla, SpaceX, and the Quest", { author: "Ashlee Vance" });
    const isaacson = book("isaacson", "Elon Musk", { author: "Walter Isaacson", dateRead: "2024-01-02" });
    const expected = { isaacson: "elon-musk", vance: "elon-musk-vance" };
    expect(slugsOf(vance, isaacson)).toEqual(expected);
    expect(slugsOf(isaacson, vance)).toEqual(expected);
  });

  it("leaves out unread books and never yields an empty slug", () => {
    expect(slugsOf(book("a", "Later", { exclusiveShelf: "to-read" }), book("b", "活着", { goodreadsId: "7" })))
      .toEqual({ b: "book-7" });
  });
});
