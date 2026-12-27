import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnalyzerEdge } from "./analyzer";
import { connectBooks, resolveClaudeEdges } from "./claudeEdges";
import type { Book } from "./types";

const NAMES = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf"];
const books = NAMES.map((title) => ({ id: title.toLowerCase(), title, author: `${title} Author` }));
const pair = (a: string, b: string) => ({ a, b, themes: ["theme"] });
const pairs = (edges: AnalyzerEdge[]) => edges.map((e) => `${e.source}-${e.target}`);

describe("resolveClaudeEdges", () => {
  it("keeps existing edges and does not repeat them", () => {
    const kept = resolveClaudeEdges([pair("Alpha", "Bravo")], books);
    const edges = resolveClaudeEdges([pair("Bravo by Someone", "Alpha"), pair("Alpha", "Charlie")], books, kept);
    expect(edges[0]).toBe(kept[0]);
    expect(pairs(edges)).toEqual(["alpha-bravo", "alpha-charlie"]);
  });

  it("drops pairs with no new book", () => {
    const raw = [pair("Alpha", "Bravo"), pair("Bravo", "Charlie")];
    expect(pairs(resolveClaudeEdges(raw, books, [], new Set(["charlie"])))).toEqual(["bravo-charlie"]);
  });

  it("stops at five edges per book, counting existing ones", () => {
    const kept = resolveClaudeEdges(["Bravo", "Charlie", "Delta", "Echo"].map((t) => pair("Alpha", t)), books);
    const edges = resolveClaudeEdges([pair("Alpha", "Foxtrot"), pair("Golf", "Alpha")], books, kept);
    expect(pairs(edges)).toEqual([...pairs(kept), "alpha-foxtrot"]);
  });

  it("never matches one non-Latin title to another", () => {
    const shelf = [{ id: "huozhe", title: "活着", author: "Yu Hua" }, ...books];
    expect(pairs(resolveClaudeEdges([pair("三体", "Alpha")], shelf))).toEqual([]);
    expect(pairs(resolveClaudeEdges([pair("活着 by Yu Hua", "Alpha")], shelf))).toEqual(["huozhe-alpha"]);
  });

  describe("with titles that are easy to confuse", () => {
    const shelf = [
      { id: "poverty", title: "Poverty, by America", author: "Matthew Desmond" },
      { id: "evicted", title: "Evicted: Poverty and Profit in the American City", author: "Matthew Desmond" },
      { id: "isaacson", title: "Elon Musk", author: "Walter Isaacson" },
      { id: "vance", title: "Elon Musk: Tesla, SpaceX, and the Quest for a Fantastic Future", author: "Ashlee Vance" },
    ];
    const EVICTED = "Evicted by Matthew Desmond";

    it.each([
      ["a title containing ' by '", "Poverty, by America by Matthew Desmond", ["poverty-evicted"]],
      ["the same title without its author", "Poverty, by America", ["poverty-evicted"]],
      ["a short title two books share, by author", "Elon Musk by Walter Isaacson", ["isaacson-evicted"]],
      ["the other book with that short title", "Elon Musk by Ashlee Vance", ["vance-evicted"]],
      ["nothing when the author cannot split them", "Elon Musk", []],
    ])("matches %s", (_, answer, expected) => {
      expect(pairs(resolveClaudeEdges([pair(answer, EVICTED)], shelf))).toEqual(expected);
    });
  });
});

describe("connectBooks", () => {
  afterEach(() => vi.unstubAllGlobals());

  const book = (id: string, fields: Partial<Book> = {}): Book => ({
    id, title: `Title ${id}`, author: `Author ${id}`, shelves: [], exclusiveShelf: "read", subjects: [], enriched: true, ...fields,
  });
  const titles = (list: { title: string }[]) => list.map((b) => b.title);

  it("asks about the newly read book and every unconnected read book", async () => {
    const fetchStub = vi.fn(async (_url: string, _init: { body: string }) => Response.json({ edges: [] }));
    vi.stubGlobal("fetch", fetchStub);
    const library = [book("a"), book("b"), book("fresh"), book("lonely"), book("unread", { exclusiveShelf: "to-read" })];
    const existing = resolveClaudeEdges([pair("Title a", "Title b"), pair("Title a", "Title fresh")], library);

    await connectBooks(library, "new", existing, ["fresh"]);

    const sent = JSON.parse(fetchStub.mock.calls[0][1].body);
    expect(titles(sent.books)).toEqual(["Title a", "Title b", "Title fresh", "Title lonely"]);
    expect(titles(sent.newBooks)).toEqual(["Title fresh", "Title lonely"]);
  });
});
