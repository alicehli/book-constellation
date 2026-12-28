"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import BookGraph from "./BookGraph";
import BookSidebar, { type SimilarBook } from "./BookSidebar";
import GraphLegend, { POSTER_KEY_HEIGHT, PosterKey } from "./GraphLegend";
import SearchBar from "./SearchBar";
import Timeline from "./Timeline";
import { useBooks } from "@/hooks/useBooks";
import { useGalaxyPath } from "@/hooks/useGalaxyPath";
import { useGraph } from "@/hooks/useGraph";
import { useTimeline } from "@/hooks/useTimeline";
import type { AnalyzerEdge } from "@/lib/analyzer";
import { linkEndId } from "@/lib/buildGraph";
import { bookSlugs, shortTitle } from "@/lib/format";
import { bookPageTitle, bookPath, SITE_TITLE, SITE_URL } from "@/lib/site";
import { isRead } from "@/lib/normalize";
import { Book } from "@/lib/types";

function downloadLibrary(books: Book[], edges: AnalyzerEdge[]) {
  const blob = new Blob([JSON.stringify({ books, edges }, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "alice-library.json";
  a.click();
  // Revoking synchronously can cancel the download in some browsers
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const HUD_BUTTON =
  "px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/8 text-xs text-white/40 hover:text-white/70 hover:border-white/20 transition-colors";

/** Pixels kept for the poster view's title and key. The fit's padding clears the last caption line; a taller top lets a stray pair into the frame at 1080x1350. */
const POSTER_INSETS = { top: 90, bottom: POSTER_KEY_HEIGHT };

const INTRO_SEEN_KEY = "bookgraph-intro-seen";

function wasIntroSeen(): boolean {
  try { return localStorage.getItem(INTRO_SEEN_KEY) === "1"; } catch { return false; }
}

interface Props {
  /** Whether opening a book moves the live site to that book's page */
  syncUrl?: boolean;
}

export default function GraphView({ syncUrl = true }: Props) {
  const router = useRouter();
  const { books, precomputedEdges, clearLibrary, hydrated, readOnly, loadError, retry } = useBooks();
  const urlFollowsBook = readOnly && syncUrl; // edit mode shows a library the book pages do not know

  // The live site's URL decides which read book is open, so Back, reloads and shared links need no copy
  // of it here. This holds a book the URL cannot name, and the path it was opened on: leaving that path drops it.
  const { path: pathname, push: pushPath } = useGalaxyPath(urlFollowsBook);
  const [unlinked, setUnlinked] = useState<{ book: Book; pathname: string } | null>(null);
  // Read during server rendering too, but shown only once the library has loaded in the browser
  const [introSeen, setIntroSeen] = useState(() => typeof window !== "undefined" && wasIntroSeen());
  // `/?poster` swaps the controls for a title and key, for screenshots
  const [isPoster] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("poster"));
  const [showLabels, setShowLabels] = useState(false);

  const { graphData, analyzing, edges, error: analysisError, retry: retryAnalysis } = useGraph(books, precomputedEdges);

  // De-duplicated books actually on the graph (search shouldn't list duplicates)
  const graphBooks = useMemo(() => graphData.nodes.map((n) => n.book), [graphData.nodes]);

  const { frame, play: playTimeline, stop: stopTimeline } = useTimeline(graphBooks);

  const slugs = useMemo(() => bookSlugs(graphBooks), [graphBooks]);
  const linkedBook = useMemo(() => {
    const slug = urlFollowsBook ? pathname.match(/^\/book\/([^/]+)/)?.[1] : undefined;
    return graphBooks.find((b) => slug !== undefined && slugs.get(b.id) === slug) ?? null;
  }, [urlFollowsBook, pathname, graphBooks, slugs]);
  const selectedBook = unlinked?.pathname === pathname ? unlinked.book : linkedBook;
  const focusedNodeId = selectedBook?.id ?? null;
  const timelineFrame = selectedBook ? null : frame; // Back can open a book while the timeline plays
  const selectedSlug = selectedBook ? slugs.get(selectedBook.id) : undefined;

  const connections = useMemo((): SimilarBook[] => {
    if (!selectedBook) return [];
    const bookMap = new Map(graphData.nodes.map((n) => [n.id, n.book]));
    return graphData.links
      .flatMap((l) => {
        const src = linkEndId(l.source);
        const tgt = linkEndId(l.target);
        if (src === selectedBook.id) return [{ id: tgt, l }];
        if (tgt === selectedBook.id) return [{ id: src, l }];
        return [];
      })
      .map(({ id, l }) => {
        const other = bookMap.get(id);
        return other ? { book: other, strength: l.strength, weight: l.weight, themes: l.sharedSubjects } : null;
      })
      .filter((x) => x !== null)
      .sort((a, b) => b.weight - a.weight || b.themes.length - a.themes.length);
  }, [selectedBook, graphData]);

  useEffect(() => {
    if (!urlFollowsBook || graphBooks.length === 0) return; // until the library loads, the page's own title stands
    document.title = linkedBook ? bookPageTitle(shortTitle(linkedBook.title)) : SITE_TITLE;
  }, [urlFollowsBook, graphBooks, linkedBook]);

  /** Every selection goes through here */
  const select = useCallback((book: Book | null) => {
    stopTimeline(); // the book may not be on show yet
    if (book && readOnly) {
      setIntroSeen(true);
      try { localStorage.setItem(INTRO_SEEN_KEY, "1"); } catch {}
    }

    const slug = book ? slugs.get(book.id) : undefined;
    if (book && !(urlFollowsBook && slug)) return setUnlinked({ book, pathname });
    const path = slug ? bookPath(slug) : "/";
    if (urlFollowsBook && path !== pathname) pushPath(path);
    else setUnlinked(null);
  }, [readOnly, urlFollowsBook, pathname, pushPath, slugs, stopTimeline]);

  const handleBookClick = useCallback(
    (book: Book) => select(book.id === focusedNodeId ? null : book),
    [select, focusedNodeId]
  );
  const clearSelection = useCallback(() => select(null), [select]);

  const handlePlay = () => {
    clearSelection();
    playTimeline();
  };

  const surprises = useMemo(() => graphBooks.filter((b) => isRead(b) && b.review), [graphBooks]);
  const surprise = () => {
    const others = surprises.filter((b) => b.id !== focusedNodeId);
    if (others.length > 0) select(others[Math.floor(Math.random() * others.length)]);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target instanceof HTMLInputElement)) clearSelection();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [clearSelection]);

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-[#070714] flex items-center justify-center">
        <div className="text-white/30 text-sm">Loading…</div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-[#070714] flex items-center justify-center">
        <div role="alert" className="text-center space-y-4">
          <p className="text-white/40 text-sm">Couldn&apos;t load the library</p>
          <button onClick={retry} className={HUD_BUTTON}>Retry</button>
        </div>
      </div>
    );
  }

  if (books.length === 0) {
    return (
      <div className="min-h-screen bg-[#070714] flex items-center justify-center">
        <div className="text-center space-y-4">
          <p className="text-white/40 text-sm">No books in your library yet.</p>
          {!readOnly && (
            <button
              onClick={() => router.push("/")}
              className="text-violet-400 hover:text-violet-300 text-sm underline underline-offset-2"
            >
              Import some books
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative w-full h-dvh overflow-hidden"
      style={{ background: "radial-gradient(ellipse 150% 150% at 50% 50%, #141428 0%, #0d0d1e 45%, #0a0a14 100%)" }}
    >
      {/* Milky way — diagonal band of very faint nebular haze */}
      <div
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background: "linear-gradient(125deg, transparent 18%, rgba(180,180,240,0.000) 28%, rgba(190,190,255,0.032) 42%, rgba(200,200,255,0.044) 50%, rgba(190,190,255,0.032) 58%, rgba(180,180,240,0.000) 72%, transparent 82%)",
        }}
      />
      {/* Ambient violet glow */}
      <div
        className="pointer-events-none absolute inset-0 z-0"
        style={{
          background:
            "radial-gradient(ellipse 80% 60% at 50% 50%, rgba(109,40,217,0.04) 0%, transparent 70%)",
        }}
      />

      {/* Graph canvas */}
      <div className="absolute inset-0 z-10">
        <BookGraph
          data={graphData}
          focusedNodeId={focusedNodeId}
          showLabels={showLabels}
          poster={isPoster ? POSTER_INSETS : undefined}
          timelineFrame={timelineFrame}
          onBookClick={handleBookClick}
          onBackgroundClick={clearSelection}
        />
      </div>

      {/* Analyzing overlay */}
      {analyzing && (
        <div className="absolute inset-0 z-25 flex items-center justify-center pointer-events-none">
          <div className="rounded-xl bg-[#0d0d22]/90 backdrop-blur border border-white/8 px-5 py-3 flex items-center gap-3 shadow-xl">
            <div className="w-3 h-3 rounded-full bg-violet-500 animate-pulse" />
            <span className="text-xs text-white/50">Computing connections…</span>
          </div>
        </div>
      )}

      {analysisError && (
        <div className="absolute inset-0 z-25 flex items-center justify-center pointer-events-none">
          <div role="alert" className="pointer-events-auto rounded-xl bg-[#0d0d22]/90 backdrop-blur border border-white/8 px-5 py-3 flex items-center gap-3 shadow-xl">
            <span className="text-xs text-white/50">Couldn&apos;t compute connections: {analysisError}</span>
            <button onClick={retryAnalysis} className={HUD_BUTTON}>Retry</button>
          </div>
        </div>
      )}

      {isPoster && (
        <>
          <div className="absolute top-7 inset-x-0 z-20 text-center">
            <h1 className="text-2xl font-semibold text-white/90">Every book I&apos;ve read as a galaxy</h1>
            <p className="mt-1.5 text-sm text-white/60">
              {graphBooks.filter(isRead).length} books read · {graphData.links.length} links · lines represent shared themes
            </p>
            <p className="mt-1 text-sm text-white/60">data from my personal Goodreads &amp; Google Books</p>
          </div>
          <PosterKey />
        </>
      )}

      {/* Top-left HUD */}
      {!isPoster && (
        <div className="absolute top-[calc(1rem+env(safe-area-inset-top))] left-[calc(1rem+env(safe-area-inset-left))] right-4 z-20 flex items-center gap-3 flex-wrap pointer-events-none *:pointer-events-auto">
          {readOnly ? (
            <>
              <h1 className="flex items-center gap-1.5 text-white/70 text-sm">
                <span aria-hidden>🌌</span> {SITE_TITLE}
              </h1>
              <a href="https://www.alicehli.com" className="text-xs text-white/40 hover:text-white/70 underline underline-offset-2 transition-colors">
                alicehli.com
              </a>
            </>
          ) : (
            <>
              <button
                onClick={() => router.push("/")}
                className="flex items-center gap-1.5 text-white/30 hover:text-white/70 transition-colors text-sm"
              >
                <span>🌌</span> Book Constellation
              </button>
              <button onClick={() => router.push("/")} className={HUD_BUTTON}>
                + Add books
              </button>
              <button
                onClick={() => {
                  if (confirm("Clear your entire library? This cannot be undone.")) {
                    clearLibrary();
                    router.push("/");
                  }
                }}
                className={`${HUD_BUTTON} hover:text-red-400! hover:border-red-400/20!`}
              >
                Clear
              </button>
              <button
                disabled={analyzing || edges.length === 0}
                onClick={() => downloadLibrary(books, edges)}
                className={`${HUD_BUTTON} disabled:opacity-30 disabled:cursor-not-allowed`}
              >
                Export JSON
              </button>
            </>
          )}
          <SearchBar books={graphBooks} onSelect={select} />
          <button
            onClick={() => setShowLabels((v) => !v)}
            aria-pressed={showLabels}
            className={showLabels
              ? "px-3 py-1.5 rounded-lg border text-xs transition-colors bg-violet-900/40 border-violet-500/40 text-violet-300"
              : HUD_BUTTON}
          >
            Labels
          </button>
          {readOnly && !introSeen && (
            <p className="basis-full pointer-events-none! text-sm text-white/55">
              Every book I&apos;ve read, as stars. Lines join books that share themes. Tap a star.
            </p>
          )}
        </div>
      )}

      {/* Sidebar */}
      <BookSidebar
        book={selectedBook}
        connections={connections}
        shareUrl={readOnly && selectedSlug ? `${SITE_URL}${bookPath(selectedSlug)}` : undefined}
        onClose={clearSelection}
        onBookClick={handleBookClick}
      />

      {!isPoster && (
        <>
          <div className="absolute bottom-[calc(1.25rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-20 flex gap-2">
            <Timeline frame={timelineFrame} onPlay={handlePlay} onStop={stopTimeline} className={HUD_BUTTON} />
            {surprises.length > 0 && <button onClick={surprise} className={HUD_BUTTON}>Surprise me</button>}
          </div>
          <GraphLegend />
        </>
      )}

      {/* No connections hint */}
      {graphData.links.length === 0 && graphData.nodes.length > 0 && !analyzing && !analysisError && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 z-20 text-xs text-white/25 text-center">
          No connections yet — books need shared genres to link.
        </div>
      )}
    </div>
  );
}
