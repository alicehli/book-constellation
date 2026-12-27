/** Connections found by Claude: asking for them, caching them and mapping its answers back to books. */

import type { AnalyzerEdge, BookThemes } from "./analyzer";
import { deduplicateBooks } from "./dedupe";
import { isRead, normAuthor, normTitle } from "./normalize";
import type { AnalyzeResponse, Book, ClaudeEdge } from "./types";

// ─── Claude edge cache ────────────────────────────────────────────────────────

const CLAUDE_EDGES_KEY = "bookgraph-claude-edges:";

function libraryHash(titles: string[]): string {
  const str = [...titles].sort().join("|");
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (Math.imul(31, h) + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

function readEdgeCache(hash: string): ClaudeEdge[] | null {
  try {
    const raw = localStorage.getItem(CLAUDE_EDGES_KEY + hash);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : null;
  } catch { return null; }
}

// Only the current library's edges are worth keeping; stale entries would otherwise
// accumulate with every library change until they crowd out the library itself.
function writeEdgeCache(hash: string, edges: ClaudeEdge[]): void {
  clearClaudeEdgeCache();
  try { localStorage.setItem(CLAUDE_EDGES_KEY + hash, JSON.stringify(edges)); }
  catch { /* localStorage full or unavailable */ }
}

export function clearClaudeEdgeCache(): void {
  try {
    const stale: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k?.startsWith(CLAUDE_EDGES_KEY)) stale.push(k);
    }
    for (const k of stale) localStorage.removeItem(k);
  } catch { /* unavailable */ }
}

// ─── Claude edge fetching ─────────────────────────────────────────────────────

type BookInput = Pick<Book, "title" | "author">;

/** Throws when the route could not get an answer from Claude */
async function requestEdges(body: { books: BookInput[]; newBooks?: BookInput[] }): Promise<AnalyzeResponse> {
  const res = await fetch("/api/analyze-library", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const failure = await res.json().catch(() => null);
    throw new Error(failure?.error ?? `Finding connections failed (${res.status}).`);
  }
  return res.json();
}

// Deduplicates concurrent requests for the same library hash
const _inFlight = new Map<string, Promise<ClaudeEdge[]>>();

async function fetchClaudeEdges(themes: BookThemes[]): Promise<ClaudeEdge[]> {
  const hash = libraryHash(themes.map((t) => t.title));
  const cached = readEdgeCache(hash);
  if (cached !== null) return cached;

  const inFlight = _inFlight.get(hash);
  if (inFlight) return inFlight;

  const books = themes.map((t) => ({ title: t.title, author: t.author }));

  const request = requestEdges({ books })
    .then(({ edges, truncated }) => {
      if (edges.length > 0 && !truncated) writeEdgeCache(hash, edges);
      return edges;
    })
    .finally(() => _inFlight.delete(hash));

  _inFlight.set(hash, request);
  return request;
}

export const pairKeyOf = (a: string, b: string) => (a < b ? `${a}|||${b}` : `${b}|||${a}`);

type TitledBook = Pick<Book, "id" | "title" | "author">;

/** Lowercase, drop subtitle/series, strip the leading article */
const normNoArticle = (title: string) => normTitle(title).replace(/^(the|a|an) /, "");

/** Claude is sent "Title by Author" lines and echoes them back, sometimes loosely. */
function answerResolver(books: TitledBook[]): (answer: string) => string | undefined {
  const indexBy = (keyOf: (book: TitledBook) => string) => {
    const index = new Map<string, TitledBook[]>();
    for (const book of books) {
      const key = keyOf(book);
      if (!key) continue; // titles with no Latin letters or digits all normalise to ""
      index.set(key, [...(index.get(key) ?? []), book]);
    }
    return index;
  };
  const byExact = indexBy((b) => `${b.title} by ${b.author}`);
  const byNormTitle = indexBy((b) => normTitle(b.title));
  const byNormNoArticle = indexBy((b) => normNoArticle(b.title));

  const containing = (title: string): TitledBook[] => {
    if (title.length < 8) return [];
    return [...byNormTitle]
      .filter(([known]) => known.length >= 8 && (known.includes(title) || title.includes(known)))
      .flatMap(([, matches]) => matches);
  };

  return (answer) => {
    // The last " by ": titles such as "Poverty, by America" contain one of their own
    const split = answer.lastIndexOf(" by ");
    const title = split > 0 ? answer.slice(0, split).trim() : answer;
    const author = split > 0 ? normAuthor(answer.slice(split + " by ".length)) : "";

    const passes: (() => TitledBook[] | undefined)[] = [
      () => byExact.get(answer),
      () => byNormTitle.get(normTitle(answer)),
      () => byNormTitle.get(normTitle(title)),
      () => byNormNoArticle.get(normNoArticle(title)),
      () => containing(normTitle(title)),
    ];
    for (const pass of passes) {
      const matches = pass() ?? [];
      if (matches.length === 0) continue;
      if (matches.length === 1) return matches[0].id;
      const byAuthor = matches.filter((b) => normAuthor(b.author) === author);
      // Ambiguous: dropping the pair beats connecting the wrong book
      return byAuthor.length === 1 ? byAuthor[0].id : undefined;
    }
    return undefined;
  };
}

/** Kept edges count towards the per-book limit, so full books gain no new ones. */
export function resolveClaudeEdges(
  rawEdges: ClaudeEdge[],
  books: TitledBook[],
  kept: AnalyzerEdge[] = [],
  newIds?: Set<string>,
): AnalyzerEdge[] {
  const resolveId = answerResolver(books);

  const edgeCount = new Map<string, number>();
  const seenPairs = new Set<string>();
  const MAX_PER_BOOK = 5;
  const edges: AnalyzerEdge[] = [...kept];
  const unmatched: string[] = [];

  for (const { source, target } of kept) {
    seenPairs.add(pairKeyOf(source, target));
    edgeCount.set(source, (edgeCount.get(source) ?? 0) + 1);
    edgeCount.set(target, (edgeCount.get(target) ?? 0) + 1);
  }

  for (const raw of rawEdges) {
    const srcId = resolveId(raw.a);
    const tgtId = resolveId(raw.b);

    if (!srcId || !tgtId) {
      unmatched.push(!srcId ? raw.a : raw.b);
      continue;
    }
    if (srcId === tgtId) continue;
    if (newIds && !newIds.has(srcId) && !newIds.has(tgtId)) continue;

    const pairKey = pairKeyOf(srcId, tgtId);
    if (seenPairs.has(pairKey)) continue;
    seenPairs.add(pairKey);

    const srcCount = edgeCount.get(srcId) ?? 0;
    const tgtCount = edgeCount.get(tgtId) ?? 0;
    if (srcCount >= MAX_PER_BOOK || tgtCount >= MAX_PER_BOOK) continue;

    edgeCount.set(srcId, srcCount + 1);
    edgeCount.set(tgtId, tgtCount + 1);

    edges.push({
      source: srcId,
      target: tgtId,
      score: 1.0,
      breakdown: { tfidfCat: 0, tfidfDesc: 0, tfidfShelf: 0, tfidfEnriched: 1.0, rating: 0 },
      sharedThemes: raw.themes.slice(0, 5),
    });
  }

  if (unmatched.length > 0) {
    console.warn(`Claude edges: ${unmatched.length}/${rawEdges.length} referenced unknown titles, e.g.`, unmatched.slice(0, 5));
  }

  return edges;
}

/** Connections for the whole library, cached per set of titles; throws when Claude cannot be reached */
export async function buildClaudeEdges(themes: BookThemes[]): Promise<AnalyzerEdge[]> {
  const rawEdges = await fetchClaudeEdges(themes);
  return resolveClaudeEdges(rawEdges, themes.map((t) => ({ id: t.bookId, title: t.title, author: t.author })));
}

/** `new` connects newly read and unconnected books and keeps the other connections; `all` rebuilds every one */
export type ConnectMode = "new" | "all";

/** Always asks Claude, ignoring NEXT_PUBLIC_ANALYSIS_MODE and the edge cache, so `all` is a real rebuild. */
export async function connectBooks(
  books: Book[],
  mode: ConnectMode,
  existingEdges: AnalyzerEdge[],
  newlyRead: string[],
): Promise<{ edges: AnalyzerEdge[]; truncated: boolean }> {
  const onGraph = deduplicateBooks(books);
  const readBooks = onGraph.filter(isRead);
  const graphIds = new Set(onGraph.map((b) => b.id));
  const kept = mode === "new"
    ? existingEdges.filter((e) => graphIds.has(e.source) && graphIds.has(e.target))
    : [];

  // A read book left without connections gets another chance on every sync
  const connected = new Set(kept.flatMap((e) => [e.source, e.target]));
  const newIds = new Set([...newlyRead, ...readBooks.filter((b) => !connected.has(b.id)).map((b) => b.id)]);
  const newBooks = readBooks.filter((b) => newIds.has(b.id));
  if (mode === "new" && newBooks.length === 0) return { edges: kept, truncated: false };

  const toInput = (b: Book) => ({ title: b.title, author: b.author });
  const { edges: rawEdges, truncated } = await requestEdges({
    books: readBooks.map(toInput),
    ...(mode === "new" && { newBooks: newBooks.map(toInput) }),
  });
  const edges = resolveClaudeEdges(rawEdges, readBooks, kept, mode === "new" ? newIds : undefined);
  if (mode === "all" && edges.length === 0) throw new Error("Claude found no connections.");
  return { edges, truncated };
}
