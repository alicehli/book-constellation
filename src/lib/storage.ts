import type { AnalyzerEdge } from "./analyzer";
import { Book } from "./types";
import { bookKey } from "./normalize";

const STORAGE_KEY = "bookgraph_library";
const EDGES_KEY = "bookgraph_edges";

/** Saved values are `{ v: 1, data }`; before that they were the bare array */
const VERSION = 1;

/** False when the browser refused the write, leaving the old value in place */
function write(key: string, data: unknown[]): boolean {
  try {
    localStorage.setItem(key, JSON.stringify({ v: VERSION, data }));
    return true;
  } catch {
    console.warn("localStorage write failed — storage may be full");
    return false;
  }
}

/** Undefined when nothing is saved, or what is saved has an unknown shape */
function read<T>(key: string): T[] | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "null");
    if (Array.isArray(saved)) {
      write(key, saved);
      return saved;
    }
    return saved?.v === VERSION && Array.isArray(saved.data) ? saved.data : undefined;
  } catch {
    return undefined;
  }
}

/** False when the browser refused the write */
export function saveBooks(books: Book[]): boolean {
  return write(STORAGE_KEY, books);
}

export function loadBooks(): Book[] {
  return read<Book>(STORAGE_KEY) ?? [];
}

/** False when the browser refused the write */
export function saveEdges(edges: AnalyzerEdge[]): boolean {
  return write(EDGES_KEY, edges);
}

/** Connections saved by the last sync; undefined when the graph should compute its own */
export function loadEdges(): AnalyzerEdge[] | undefined {
  return read<AnalyzerEdge>(EDGES_KEY);
}

export function clearEdges(): void {
  try { localStorage.removeItem(EDGES_KEY); } catch {}
}

/** Books from `incoming` not already in `existing` (or earlier in `incoming`), by title + author */
export function novelBooks(existing: Book[], incoming: Book[]): Book[] {
  const seen = new Set(existing.map(bookKey));
  return incoming.filter((b) => {
    const key = bookKey(b);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
