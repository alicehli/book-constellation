import { describe, expect, it } from "vitest";
import { mergeLibrary } from "./library";
import type { Book } from "./types";

function book(fields: Partial<Book> & Pick<Book, "id" | "title">): Book {
  return { author: "Some Author", shelves: [], exclusiveShelf: "read", subjects: [], enriched: false, ...fields };
}

describe("mergeLibrary", () => {
  it("matches by Goodreads id after a title change", () => {
    const { books, added, removed } = mergeLibrary(
      [book({ id: "old", goodreadsId: "1", title: "Working Title" })],
      [book({ id: "new", goodreadsId: "1", title: "Final Name", author: "Someone Else" })],
    );
    expect(books).toMatchObject([{ id: "old", title: "Final Name", author: "Someone Else" }]);
    expect(added).toEqual([]);
    expect(removed).toEqual([]);
  });

  it("keeps a read and a to-read copy of one title apart", () => {
    const pachinko = { title: "Pachinko", author: "Min Jin Lee" };
    const { books } = mergeLibrary(
      [
        book({ ...pachinko, id: "wanted", exclusiveShelf: "to-read" }),
        book({ ...pachinko, id: "finished" }),
      ],
      [
        book({ ...pachinko, id: "n1", goodreadsId: "1" }),
        book({ ...pachinko, id: "n2", goodreadsId: "2", exclusiveShelf: "to-read" }),
      ],
    );
    expect(books.map((b) => [b.goodreadsId, b.id])).toEqual([["1", "finished"], ["2", "wanted"]]);
  });

  it("matches on the full title when the author's name changed", () => {
    const { books } = mergeLibrary(
      [book({ id: "old", title: "Hidden Potential: The Science", author: "Adam M. Grant" })],
      [book({ id: "new", goodreadsId: "1", title: "Hidden Potential: The Science", author: "Adam Grant" })],
    );
    expect(books).toMatchObject([{ id: "old", author: "Adam Grant" }]);
  });

  it("never matches titles with no comparable characters by title alone", () => {
    const { added, removed } = mergeLibrary(
      [book({ id: "old", title: "活着", author: "Yu Hua" })],
      [book({ id: "new", goodreadsId: "1", title: "三体", author: "Liu Cixin" })],
    );
    expect(added).toHaveLength(1);
    expect(removed).toHaveLength(1);
  });

  it("keeps enrichment and takes everything else from the library", () => {
    const enrichment = {
      subjects: ["History"], coverUrl: "cover", publishedYear: 1999,
      description: "text", googleBooksId: "g1", enriched: true,
    };
    const { books } = mergeLibrary(
      [book({ id: "old", title: "A Book", rating: 2, review: "old review", ...enrichment })],
      [book({ id: "new", goodreadsId: "1", title: "A Book", rating: 5, dateRead: "2026-01-02" })],
    );
    expect(books).toEqual([
      book({ id: "old", goodreadsId: "1", title: "A Book", rating: 5, dateRead: "2026-01-02", ...enrichment }),
    ]);
  });

  it("removes a book the library no longer has", () => {
    const { books, removed } = mergeLibrary(
      [book({ id: "gone", title: "Dropped" }), book({ id: "stays", title: "Kept" })],
      [book({ id: "new", goodreadsId: "1", title: "Kept" })],
    );
    expect(books.map((b) => b.id)).toEqual(["stays"]);
    expect(removed.map((b) => b.id)).toEqual(["gone"]);
  });

  it("lists books that became read or arrived read as newly read", () => {
    const { newlyRead } = mergeLibrary(
      [book({ id: "a", title: "Finished Now", exclusiveShelf: "to-read" }), book({ id: "b", title: "Read Before" })],
      [
        book({ id: "n1", goodreadsId: "1", title: "Finished Now" }),
        book({ id: "n2", goodreadsId: "2", title: "Read Before" }),
        book({ id: "n3", goodreadsId: "3", title: "Arrived Read" }),
        book({ id: "n4", goodreadsId: "4", title: "Arrived Unread", exclusiveShelf: "to-read" }),
      ],
    );
    expect(newlyRead).toEqual(["a", "n3"]);
  });

  it("changes nothing when run again", () => {
    const incoming = [
      book({ id: "n1", goodreadsId: "1", title: "One" }),
      book({ id: "n2", goodreadsId: "2", title: "Two", exclusiveShelf: "to-read" }),
    ];
    const first = mergeLibrary([book({ id: "old", title: "One" })], incoming);
    const second = mergeLibrary(first.books, incoming.map((b) => ({ ...b, id: `again-${b.id}` })));
    expect(second).toEqual({ books: first.books, added: [], removed: [], newlyRead: [] });
  });
});
