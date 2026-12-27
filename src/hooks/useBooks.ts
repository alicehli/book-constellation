"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Book, EnrichmentProgress } from "@/lib/types";
import type { AnalyzerEdge } from "@/lib/analyzer";
import { clearClaudeEdgeCache, connectBooks, ConnectMode, pairKeyOf } from "@/lib/claudeEdges";
import { enrichBooks } from "@/lib/googleBooks";
import { enrichmentOf, LIBRARY_URL, mergeLibrary } from "@/lib/library";
import { parseLibraryJson } from "@/lib/parseInput";
import { clearEdges, loadBooks, loadEdges, novelBooks, saveBooks, saveEdges } from "@/lib/storage";
import { hasKnownGenre } from "@/lib/buildGraph";

export const READ_ONLY = process.env.NEXT_PUBLIC_READ_ONLY === "true";
const REENRICH_FLAG_KEY = "bookgraph-reenriched";
let backgroundPassStarted = false;

export interface SyncResult {
  added: number;
  matched: number;
  removed: string[];
  newConnections: number;
  failedLookups: number;
  /** Connections kept from an answer that was cut off; undefined when the answer was complete */
  cutOff?: number;
}

async function fetchFresh(url: string): Promise<unknown> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status}).`);
  return res.json();
}

export function useBooks() {
  const [books, setBooks] = useState<Book[]>([]);
  const [precomputedEdges, setPrecomputedEdges] = useState<AnalyzerEdge[] | undefined>(undefined);
  const [progress, setProgress] = useState<EnrichmentProgress | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const booksRef = useRef<Book[]>([]);
  useEffect(() => { booksRef.current = books; }, [books]);

  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);

  // Read-only mode shows the committed library
  useEffect(() => {
    if (!READ_ONLY) return;
    fetch("/alice-library.json")
      .then((r) => {
        if (!r.ok) throw new Error(`status ${r.status}`);
        return r.json();
      })
      .then((data: { books: Book[]; edges: AnalyzerEdge[] }) => {
        setBooks(data.books);
        setPrecomputedEdges(data.edges);
      })
      .catch((err) => {
        console.warn("Failed to load library:", err);
        setLoadError(true);
      })
      .finally(() => setHydrated(true));
  }, [loadAttempt]);

  const retry = useCallback(() => {
    setLoadError(false);
    setHydrated(false);
    setLoadAttempt((n) => n + 1);
  }, []);

  // Edit mode shows the library saved in this browser
  useEffect(() => {
    if (READ_ONLY) return;

    const stored = loadBooks();
    const storedEdges = loadEdges();
    // Deferred so state is set from a callback rather than synchronously in the effect
    queueMicrotask(() => {
      setBooks(stored);
      setPrecomputedEdges(storedEdges);
      setHydrated(true);
    });

    // Background repair (once per session, across hook instances): retry books whose
    // lookup failed, plus a one-time pass over books enriched without a known genre
    // (e.g. a wrong Google Books match was cached).
    if (backgroundPassStarted) return;
    backgroundPassStarted = true;
    let genrePassDone = true;
    try { genrePassDone = localStorage.getItem(REENRICH_FLAG_KEY) === "1"; } catch {}
    const stale = stored.filter((b) => !b.enriched || (!genrePassDone && !hasKnownGenre(b.subjects)));
    if (stale.length === 0) {
      try { localStorage.setItem(REENRICH_FLAG_KEY, "1"); } catch {}
      return;
    }
    enrichBooks(stale, () => {}).then((results) => {
      const original = new Map(stale.map((b) => [b.id, b]));
      // Accept a result if the lookup succeeded and it isn't a regression to no subjects
      const fixed = new Map(
        results
          .filter((b) => b.enriched && (b.subjects.length > 0 || !original.get(b.id)!.enriched))
          .map((b) => [b.id, b])
      );
      // Only the looked-up fields: a sync may have refreshed the rest in the meantime
      const apply = (list: Book[]) => list.map((b) => {
        const result = fixed.get(b.id);
        return result ? { ...b, ...enrichmentOf(result) } : b;
      });
      // Write straight to storage so results survive even if this component unmounted
      saveBooks(apply(loadBooks()));
      setBooks(apply);
      if (!results.every((b) => b.enriched)) return; // a failed lookup is retried next session
      try { localStorage.setItem(REENRICH_FLAG_KEY, "1"); } catch {}
    });
  }, []);

  // Persist whenever books change (after hydration, non-read-only only)
  useEffect(() => {
    if (!READ_ONLY && hydrated) saveBooks(books);
  }, [books, hydrated]);

  const addBooks = useCallback(async (incoming: Book[]) => {
    if (READ_ONLY) return;

    // Skip books already in the library so we don't re-query Google Books for them
    const fresh = novelBooks(booksRef.current, incoming);
    if (fresh.length === 0) return;
    setBooks((prev) => [...prev, ...novelBooks(prev, fresh)]);
    setPrecomputedEdges(undefined);
    clearEdges();

    const toEnrich = fresh.filter((b) => !b.enriched);
    if (toEnrich.length === 0) return;

    setProgress({ total: toEnrich.length, current: 0, currentTitle: "", done: false });

    const enriched = await enrichBooks(toEnrich, (current, currentTitle) => {
      setProgress({ total: toEnrich.length, current, currentTitle, done: false });
    });

    const enrichedMap = new Map(enriched.map((b) => [b.id, b]));
    const next = booksRef.current.map((b) => enrichedMap.get(b.id) ?? b);
    setBooks(next);
    // Save immediately: callers usually navigate away right after this resolves
    saveBooks(next);

    setProgress((p) => (p ? { ...p, done: true } : null));
    setTimeout(() => setProgress(null), 2000);
  }, []);

  /** Starts from the committed galaxy, not this browser's saved books. Any failure throws and leaves those unchanged. */
  const syncLibrary = useCallback(async (mode: ConnectMode): Promise<SyncResult | null> => {
    if (READ_ONLY) return null;

    const [committed, library] = await Promise.all([
      fetchFresh("/alice-library.json") as Promise<{ books: Book[]; edges: AnalyzerEdge[] }>,
      fetchFresh(LIBRARY_URL),
    ]);
    const merged = mergeLibrary(committed.books, parseLibraryJson(library));
    // Before enrichment: this needs only titles, so a failure shows before a minute of lookups
    const { edges, truncated } = await connectBooks(merged.books, mode, committed.edges, merged.newlyRead);

    const toEnrich = merged.books.filter((b) => !b.enriched);
    const enriched = await enrichBooks(toEnrich, (current, currentTitle) => {
      setProgress({ total: toEnrich.length, current, currentTitle, done: false });
    });
    setProgress(null);
    const enrichedById = new Map(enriched.map((b) => [b.id, b]));
    const next = merged.books.map((b) => enrichedById.get(b.id) ?? b);

    const previous = loadBooks();
    if (!saveBooks(next) || !saveEdges(edges)) {
      saveBooks(previous);
      throw new Error("This browser could not store the library; its storage may be full.");
    }
    setBooks(next);
    setPrecomputedEdges(edges);

    const committedEdges = new Set(committed.edges);
    const committedPairs = new Set(committed.edges.map((e) => pairKeyOf(e.source, e.target)));
    return {
      added: merged.added.length,
      matched: merged.books.length - merged.added.length,
      removed: merged.removed.map((b) => b.title),
      newConnections: edges.filter((e) => !committedPairs.has(pairKeyOf(e.source, e.target))).length,
      failedLookups: enriched.filter((b) => !b.enriched).length,
      // Kept edges are the committed objects themselves, so what is left came from Claude
      cutOff: truncated ? edges.filter((e) => !committedEdges.has(e)).length : undefined,
    };
  }, []);

  const clearLibrary = useCallback(() => {
    if (READ_ONLY) return;
    setBooks([]);
    saveBooks([]);
    setPrecomputedEdges(undefined);
    clearEdges();
    clearClaudeEdgeCache();
  }, []);

  return { books, loadError, retry, precomputedEdges, addBooks, syncLibrary, clearLibrary, progress, hydrated, readOnly: READ_ONLY };
}
