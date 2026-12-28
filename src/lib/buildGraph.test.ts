import { describe, expect, it } from "vitest";
import type { AnalyzerEdge } from "./analyzer";
import { buildGraph, drawnRadius, nodeRadius } from "./buildGraph";
import type { Book } from "./types";

function book(fields: Partial<Book> & Pick<Book, "id">): Book {
  return { title: fields.id, author: "Some Author", shelves: [], exclusiveShelf: "read", subjects: [], enriched: false, ...fields };
}

function edge(source: string, target: string): AnalyzerEdge {
  return {
    source, target, score: 1, sharedThemes: [],
    breakdown: { tfidfCat: 0, tfidfDesc: 0, tfidfShelf: 0, tfidfEnriched: 1, rating: 0 },
  };
}

describe("drawnRadius", () => {
  it("draws a 5★ book with 5 links at twice its layout radius", () => {
    const others = ["a", "b", "c", "d", "e"];
    const { nodes } = buildGraph(
      [book({ id: "hub", rating: 5 }), ...others.map((id) => book({ id }))],
      others.map((id) => edge("hub", id)),
    );
    expect(nodeRadius(5, 5)).toBeCloseTo(16.0, 1);
    expect(drawnRadius(nodes[0])).toBeCloseTo(32.0, 1);
  });

  it("draws a drifter at the size of a one-link star", () => {
    const { nodes } = buildGraph(
      [book({ id: "drifter", rating: 4 }), book({ id: "linked", rating: 4 }), book({ id: "other" })],
      [edge("linked", "other")],
    );
    expect(drawnRadius(nodes[0])).toBe(drawnRadius(nodes[1]));
  });
});

describe("drifters", () => {
  const books = [
    book({ id: "a" }),
    book({ id: "b" }),
    book({ id: "read" }),
    book({ id: "wanted", exclusiveShelf: "to-read" }),
    book({ id: "reading", exclusiveShelf: "currently-reading" }),
  ];
  const drifterIds = (edges: AnalyzerEdge[]) =>
    buildGraph(books, edges).nodes.filter((n) => n.drifter).map((n) => n.id);

  it("are the read books with no links", () => {
    expect(drifterIds([edge("a", "b")])).toEqual(["read"]);
  });

  it("do not exist in a graph with no links", () => {
    expect(drifterIds([])).toEqual([]);
    expect(drifterIds([edge("a", "not-in-the-library")])).toEqual([]);
  });
});
