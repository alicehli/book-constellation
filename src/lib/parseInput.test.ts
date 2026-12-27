import { describe, expect, it } from "vitest";
import { parseGoodreadsCSV } from "./parseInput";

describe("parseGoodreadsCSV", () => {
  const parse = (...rows: string[]) => {
    const { books, skipped } = parseGoodreadsCSV(["Book Id,Title,Author", ...rows].join("\n"));
    return { titles: books.map((b) => b.title), skipped };
  };

  it("skips only the row with a stray quote", () => {
    expect(parse("1,Good1,A", '2,"Bad" x",A', "3,Good2,A", "4,Good3,A"))
      .toEqual({ titles: ["Good1", "Good2", "Good3"], skipped: 1 });
  });

  it("skips only the row with a missing column", () => {
    expect(parse("1,Good1,A", "2,Bad", "3,Good2,A")).toEqual({ titles: ["Good1", "Good2"], skipped: 1 });
  });

  it("keeps the Goodreads id", () => {
    expect(parseGoodreadsCSV("Book Id,Title,Author\n42,Dune,Frank Herbert").books[0].goodreadsId).toBe("42");
  });
});
