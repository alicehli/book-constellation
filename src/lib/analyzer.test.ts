import { describe, expect, it } from "vitest";
import { resolveClaudeEdges, type AnalyzerEdge } from "./analyzer";

const NAMES = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Golf"];
const books = NAMES.map((title) => ({ id: title.toLowerCase(), title }));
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
});
