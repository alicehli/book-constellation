/**
 * Connection engine — TF-IDF scoring (local mode) or Claude-derived edge pairs
 * (claude mode). Mode is chosen by NEXT_PUBLIC_ANALYSIS_MODE.
 */

import type { Book } from "./types";
import { buildClaudeEdges } from "./claudeEdges";
import { deduplicateBooks } from "./dedupe";
import { isRead } from "./normalize";
import { htmlToText } from "./richText";
import { buildLocalEdges, tokeniseCategories, tokeniseDescription } from "./tfidf";

type AnalysisMode = "local" | "claude";

// Set NEXT_PUBLIC_ANALYSIS_MODE=claude to derive edges from Claude instead of TF-IDF
const ANALYSIS_MODE: AnalysisMode =
  process.env.NEXT_PUBLIC_ANALYSIS_MODE === "claude" ? "claude" : "local";

// ─── Public types ─────────────────────────────────────────────────────────────

export interface BookThemes {
  bookId: string;
  title:  string;
  author: string;
  categoryTokens:    string[];
  descriptionTokens: string[];
  shelfTokens:       string[];
  rating: number;
}

export interface AnalyzerEdge {
  source: string;
  target: string;
  score: number;
  breakdown: {
    tfidfCat:      number;
    tfidfDesc:     number;
    tfidfShelf:    number;
    tfidfEnriched: number; // 1.0 in claude mode, 0 in local mode
    rating:        number;
  };
  sharedThemes: string[];
}

// ─── Shelves ─────────────────────────────────────────────────────────────────

const SHELF_SYSTEM = new Set([
  "read","currently-reading","to-read","owned","owned-books","to-buy",
]);

const SHELF_ORIGIN_NOISE = new Set([
  "canadian-authors", "books-around-the-world", "audiobook", "audiobooks",
  "kindle", "ebook", "e-book", "library-book", "borrowed", "dnf",
  "did-not-finish", "wishlist", "to-buy", "owned", "owned-books",
]);

function isThematicShelf(shelf: string): boolean {
  if (SHELF_SYSTEM.has(shelf)) return false;
  if (SHELF_ORIGIN_NOISE.has(shelf)) return false;
  if (/\b(19|20)\d{2}\b/.test(shelf)) return false;
  if (/favou?rit/i.test(shelf)) return false;
  if (/^(en-|in-)[\w-]+$/.test(shelf)) return false;
  if (/\b(author|around.the.world)\b/i.test(shelf)) return false;
  return true;
}

let _shelfCacheKey = "";
let _shelfCacheMap: Map<string, string[]> = new Map();

async function normalizeShelfNames(shelves: string[]): Promise<Map<string, string[]>> {
  if (shelves.length === 0) return new Map();
  const key = [...shelves].sort().join("|");
  if (key === _shelfCacheKey) return _shelfCacheMap;

  try {
    const res = await fetch("/api/normalize-shelves", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ shelves }),
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const data = await res.json() as { mapping: Record<string, string[]> };
    _shelfCacheMap = new Map(Object.entries(data.mapping));
    _shelfCacheKey = key;
    return _shelfCacheMap;
  } catch (err) {
    console.warn("Shelf normalisation unavailable, shelfTokens will be empty:", err);
    return new Map();
  }
}

// ─── Public API ──────────────────────────────────────────────────────────────

export async function analyzeBooks(rawBooks: Book[]): Promise<BookThemes[]> {
  const deduped = deduplicateBooks(rawBooks);
  // Claude mode only analyzes read books — keeps the payload small and focused
  const books = ANALYSIS_MODE === "claude"
    ? deduped.filter(isRead)
    : deduped;

  let shelfMapping = new Map<string, string[]>();

  if (ANALYSIS_MODE === "local") {
    const allShelves = new Set<string>();
    for (const book of books) {
      for (const raw of book.shelves) {
        const s = raw.trim().toLowerCase();
        if (s.length > 1 && isThematicShelf(s)) allShelves.add(s);
      }
    }
    shelfMapping = await normalizeShelfNames([...allShelves]);
  }

  return books.map((book) => {
    const shelfTokens = ANALYSIS_MODE === "local"
      ? [
          ...new Set(
            book.shelves
              .map((s) => s.trim().toLowerCase())
              .filter((s) => shelfMapping.has(s))
              .flatMap((s) => shelfMapping.get(s)!)
          ),
        ]
      : [];

    return {
      bookId: book.id,
      title:  book.title,
      author: book.author,
      categoryTokens:    tokeniseCategories(book.subjects),
      descriptionTokens: tokeniseDescription(htmlToText(book.description ?? "")),
      shelfTokens,
      rating: book.rating ?? 0,
    };
  });
}

/** Connections for the analyzed books, from Claude or TF-IDF depending on the mode */
export async function buildEdges(themes: BookThemes[]): Promise<AnalyzerEdge[]> {
  if (themes.length < 2) return [];
  return ANALYSIS_MODE === "claude" ? buildClaudeEdges(themes) : buildLocalEdges(themes);
}
