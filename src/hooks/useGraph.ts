"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Book, GraphData } from "@/lib/types";
import { analyzeBooks, buildEdges, AnalyzerEdge } from "@/lib/analyzer";
import { deduplicateBooks } from "@/lib/dedupe";
import { buildGraph } from "@/lib/buildGraph";

interface GraphState {
  graphData: GraphData;
  edges: AnalyzerEdge[];
  /** The books array these results were computed from */
  source: Book[] | null;
  /** Why the last analysis failed; graphData and edges are then the ones before it */
  error: string | null;
}

const EMPTY: GraphState = { graphData: { nodes: [], links: [] }, edges: [], source: null, error: null };

export function useGraph(
  books: Book[],
  precomputedEdges?: AnalyzerEdge[]
): { graphData: GraphData; analyzing: boolean; edges: AnalyzerEdge[]; error: string | null; retry: () => void } {
  const [state, setState] = useState<GraphState>(EMPTY);
  const [attempt, setAttempt] = useState(0);
  const hasPrecomputed = !!precomputedEdges && precomputedEdges.length > 0;

  useEffect(() => {
    // Read-only mode ships pre-baked edges, and an empty library needs no analysis
    if (books.length === 0 || hasPrecomputed) return;

    let cancelled = false;
    analyzeBooks(books).then(async (themes) => {
      const computed = await buildEdges(themes);
      if (cancelled) return;
      setState({ graphData: buildGraph(deduplicateBooks(books), computed), edges: computed, source: books, error: null });
    }).catch((err) => {
      console.warn("Analysis failed:", err);
      const error = err instanceof Error ? err.message : String(err);
      if (!cancelled) setState((prev) => ({ ...prev, source: books, error }));
    });
    return () => { cancelled = true; };
  }, [books, hasPrecomputed, attempt]);

  const retry = useCallback(() => {
    setState((prev) => ({ ...prev, source: null, error: null }));
    setAttempt((n) => n + 1);
  }, []);

  const precomputedGraph = useMemo(
    () => (hasPrecomputed ? buildGraph(deduplicateBooks(books), precomputedEdges!) : null),
    [books, precomputedEdges, hasPrecomputed]
  );

  if (books.length === 0) return { graphData: EMPTY.graphData, analyzing: false, edges: [], error: null, retry };
  if (precomputedGraph) return { graphData: precomputedGraph, analyzing: false, edges: precomputedEdges!, error: null, retry };
  // Keep showing the previous graph while a re-analysis is in flight
  return { graphData: state.graphData, analyzing: state.source !== books, edges: state.edges, error: state.source === books ? state.error : null, retry };
}
