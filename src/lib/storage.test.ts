import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadBooks, saveBooks } from "./storage";
import type { Book } from "./types";

const KEY = "bookgraph_library";
const library: Book[] = [{ id: "a", title: "A", author: "B", shelves: [], subjects: [], enriched: true }];

describe("saved books", () => {
  let saved: Map<string, string>;
  beforeEach(() => {
    saved = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
    });
    return () => vi.unstubAllGlobals();
  });

  it("round-trip", () => {
    saveBooks(library);
    expect(loadBooks()).toEqual(library);
  });

  it("read from the older bare array, which is rewritten", () => {
    saved.set(KEY, JSON.stringify(library));
    expect(loadBooks()).toEqual(library);
    expect(JSON.parse(saved.get(KEY)!)).toEqual({ v: 1, data: library });
  });

  it.each(['{"v":2,"data":[]}', '"text"', "not json"])("are ignored in an unknown shape: %s", (value) => {
    saved.set(KEY, value);
    expect(loadBooks()).toEqual([]);
  });
});
