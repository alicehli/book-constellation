import type { AnalyzerEdge } from "./analyzer";
import { Book } from "./types";
import { bookKey } from "./normalize";

const STORAGE_KEY = "bookgraph_library";
const EDGES_KEY = "bookgraph_edges";

/** False when the browser refused the write, leaving the old value in place */
export function saveBooks(books: Book[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(books));
    return true;
  } catch {
    console.warn("localStorage write failed — storage may be full");
    return false;
  }
}

export function loadBooks(): Book[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as Book[];
  } catch {
    return [];
  }
}

export function saveEdges(edges: AnalyzerEdge[]): boolean {
  try {
    localStorage.setItem(EDGES_KEY, JSON.stringify(edges));
    return true;
  } catch {
    console.warn("localStorage write failed — storage may be full");
    return false;
  }
}

/** Connections saved by the last sync; undefined when the graph should compute its own */
export function loadEdges(): AnalyzerEdge[] | undefined {
  try {
    const raw = localStorage.getItem(EDGES_KEY);
    return raw ? (JSON.parse(raw) as AnalyzerEdge[]) : undefined;
  } catch {
    return undefined;
  }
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
