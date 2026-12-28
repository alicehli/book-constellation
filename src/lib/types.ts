export interface Book {
  id: string;
  goodreadsId?: string;
  title: string;
  author: string;
  rating?: number; // 1–5 from Goodreads
  dateRead?: string;
  shelves: string[];
  exclusiveShelf?: "read" | "currently-reading" | "to-read" | string;
  review?: string;
  // Google Books enrichment
  subjects: string[];
  coverUrl?: string;
  publishedYear?: number;
  description?: string;
  googleBooksId?: string;
  enriched: boolean;
}

export interface RawGoodreadsRow {
  Title: string;
  Author: string;
  "My Rating": string;
  "Date Read": string;
  Bookshelves: string;
  "My Review": string;
  [key: string]: string;
}

export interface GoogleBooksCandidate {
  googleBooksId: string;
  title: string;
  author: string;
  coverUrl?: string;
  description?: string;
  subjects: string[];
  publishedYear?: number;
  pageCount?: number;
}

// Graph types (shaped for react-force-graph-2d)
export type NodeShape = "star" | "diamond" | "circle";

export interface GraphNode {
  id: string;
  val: number; // node size = connection count (min 1)
  color: string;
  book: Book;
  shape: NodeShape; // from RATING_TIERS
  phase: number; // where in its twinkle the star starts, in radians
  label: string; // drawn below the star
  drifter: boolean; // a read book with no links, held at the galaxy's edge
  // force-graph internals (populated at runtime)
  x?: number;
  y?: number;
  fx?: number;
  fy?: number;
}

export interface GraphLink {
  source: string;
  target: string;
  weight: number; // raw analyzer score
  strength?: number; // 0–1 normalized score; undefined for Claude edges (flat score)
  sharedSubjects: string[];
}

export interface GraphData {
  nodes: GraphNode[];
  links: GraphLink[];
}

/** One pair as Claude names it: "Title by Author" strings, not ids */
export interface ClaudeEdge {
  a: string;
  b: string;
  themes: string[];
}

/** What POST /api/analyze-library answers */
export interface AnalyzeResponse {
  edges: ClaudeEdge[];
  /** Claude's answer was cut off, so some pairs are missing */
  truncated: boolean;
}

export interface EnrichmentProgress {
  total: number;
  current: number;
  currentTitle: string;
  done: boolean;
}
