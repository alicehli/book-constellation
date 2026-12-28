import { Book, GraphData, GraphLink, GraphNode, NodeShape } from "./types";
import type { AnalyzerEdge } from "./analyzer";
import { shortTitle } from "./format";
import { isRead } from "./normalize";
import { MAX_SCORE_LOCAL } from "./tfidf";

// ─── Genres ─────────────────────────────────────────────────────────────────

interface Genre {
  label: string;
  color: string;
  /** Matched at a word start of Google Books subjects, longest key of any genre first */
  keys: string[];
}

const DEFAULT_NODE_COLOR = "#9e9e9e";

/** In the order the legend lists them */
export const GENRES: Genre[] = [
  { label: "Literary Fiction",        color: "#e8a0bf", keys: ["Literary Fiction", "Literary", "Fiction"] },
  { label: "Historical Fiction",      color: "#d4a054", keys: ["Historical Fiction", "Historical"] },
  { label: "Science Fiction",         color: "#4fc3f7", keys: ["Science Fiction", "Time Travel"] },
  { label: "Fantasy",                 color: "#4caf50", keys: ["Fantasy"] },
  { label: "Mystery / Thriller",      color: "#ef5350", keys: ["Mystery", "Thriller"] },
  { label: "History",                 color: "#ff9800", keys: ["History"] },
  { label: "Biography / Memoir",      color: "#ff7043", keys: ["Biography", "Memoir"] },
  { label: "Self-Help",               color: "#8bc34a", keys: ["Self-Help"] },
  { label: "Science",                 color: "#26c6da", keys: ["Science"] },
  { label: "Philosophy",              color: "#b39ddb", keys: ["Philosophy"] },
  { label: "Political Science",       color: "#5c6bc0", keys: ["Political Science"] },
  { label: "Social Science",          color: "#ab47bc", keys: ["Social Science"] },
  { label: "Business / Economics",    color: "#ffd54f", keys: ["Business", "Economics"] },
  {
    label: "Religion / Spirituality", color: "#e0e0e0",
    // "Body, Mind & Spirit" is Google's umbrella for religion
    keys: ["Body, Mind & Spirit", "Christian Living", "Religion", "Spirituality", "Christian", "Islamic", "Jewish", "Buddhist"],
  },
  { label: "Poetry",                  color: "#ce93d8", keys: ["Poetry"] },
  { label: "Young Adult",             color: "#26a69a", keys: ["Young Adult", "Juvenile"] },
  { label: "Computers / Technology",  color: "#00bcd4", keys: ["Computers", "Technology"] },
  { label: "Psychology",              color: "#a3e635", keys: ["Psychology"] },
  { label: "Art",                     color: "#fb7185", keys: ["Art"] },
  { label: "Travel",                  color: "#2dd4bf", keys: ["Travel"] },
  // Listed so that "Art" does not claim writing craft
  { label: "Other / unknown",         color: DEFAULT_NODE_COLOR, keys: ["Language Arts"] },
];

// Each key matches at a word start ("Christian" → "Christianity", but "Art" ≠ "Smart").
// Keys are tried longest-first so "Science Fiction" beats "Science".
const GENRE_MATCHERS = GENRES.flatMap(({ color, keys }) => keys.map((key) => ({ key, color })))
  .sort((a, b) => b.key.length - a.key.length)
  .map(({ key, color }) => ({
    key,
    re: new RegExp(`\\b${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "i"),
    color,
  }));

// Subjects are in Google's priority order, so the first one with a genre wins —
// except bare "Fiction", which only applies if nothing more specific (e.g. a later
// "Historical" or "Science Fiction") turns up in the remaining subjects.
/** The colour of the book's genre, from its Google Books subjects */
export function pickNodeColor(subjects: string[]): string {
  let fallback: string | undefined;
  for (const subject of subjects) {
    const match = GENRE_MATCHERS.find(({ re }) => re.test(subject));
    if (!match) continue;
    if (match.key !== "Fiction") return match.color;
    fallback ??= match.color;
  }
  return fallback ?? DEFAULT_NODE_COLOR;
}

/** Returns true if at least one subject maps to a known genre color. */
export function hasKnownGenre(subjects: string[]): boolean {
  return pickNodeColor(subjects) !== DEFAULT_NODE_COLOR;
}

// ─── Node shape ──────────────────────────────────────────────────────────────

/** Highest first; a book takes the first tier its rating reaches */
export const RATING_TIERS: { min: number; shape: NodeShape; label: string }[] = [
  { min: 4.5, shape: "star",    label: "4.5★+" },
  { min: 3.5, shape: "diamond", label: "3.5–4★" },
  { min: 0,   shape: "circle",  label: "≤3★ or unrated" },
];

const nodeShape = (rating = 0): NodeShape => RATING_TIERS.find(({ min }) => rating >= min)!.shape;

// Spread by id so the stars do not twinkle in step
function twinklePhase(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (Math.imul(31, h) + id.charCodeAt(i)) | 0;
  return ((h >>> 0) / 4294967295) * Math.PI * 2;
}

// ─── Node sizing ─────────────────────────────────────────────────────────────

/**
 * Log-scale so hubs are prominent without overwhelming isolated nodes.
 * Rating multiplier: unrated books get 0.65×, 5★ books get 1.0×.
 */
export function nodeRadius(degree: number, rating: number | undefined): number {
  const BASE = 7;
  const ratingFactor = rating ? 0.55 + (rating / 5) * 0.45 : 0.65;
  return (BASE + Math.log(1 + degree) * 8) * ratingFactor * 0.75;
}

const STAR_SCALE = 2;

/** Stars draw larger than the nodeRadius the layout spaces them by; a drifter draws as if it had one link. */
export function drawnRadius(node: GraphNode): number {
  return nodeRadius(node.drifter ? 1 : node.val, node.book.rating) * STAR_SCALE;
}

// ─── Graph builder ───────────────────────────────────────────────────────────

/** A link's end is an id until force-graph swaps in the node itself */
export const linkEndId = (end: GraphLink["source"]): string =>
  typeof end === "object" ? (end as GraphNode).id : end;

export function buildGraph(books: Book[], edges: AnalyzerEdge[]): GraphData {
  const ids = new Set(books.map((b) => b.id));
  const valid = edges.filter((e) => ids.has(e.source) && ids.has(e.target));

  // Count degree per book
  const degree = new Map<string, number>();
  for (const e of valid) {
    degree.set(e.source, (degree.get(e.source) ?? 0) + 1);
    degree.set(e.target, (degree.get(e.target) ?? 0) + 1);
  }

  const nodes: GraphNode[] = books.map((book) => {
    const deg = degree.get(book.id) ?? 0;
    return {
      id: book.id,
      val: deg,
      color: pickNodeColor(book.subjects),
      book,
      shape: nodeShape(book.rating),
      phase: twinklePhase(book.id),
      label: shortTitle(book.title),
      drifter: valid.length > 0 && deg === 0 && isRead(book), // with no links at all there is no galaxy to sit around
    };
  });

  // valid: an edge to a book that isn't in the graph would crash the force layout
  const links: GraphLink[] = valid.map((e) => ({
    source: e.source,
    target: e.target,
    weight: e.score,
    // Claude edges all carry a flat score of 1, so a percentage would be meaningless
    strength: e.breakdown.tfidfEnriched > 0 ? undefined : Math.min(1, e.score / MAX_SCORE_LOCAL),
    sharedSubjects: e.sharedThemes,
  }));

  return { nodes, links };
}
