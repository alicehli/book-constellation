"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { ForceGraphMethods } from "react-force-graph-2d";
import { forceCollide, forceRadial, forceX, forceY, type ForceRadial } from "d3-force";
import { Book, GraphData, GraphLink, GraphNode, NodeShape } from "@/lib/types";
import { drawnRadius, linkEndId, nodeRadius } from "@/lib/buildGraph";
import { createStarfieldPainter } from "@/lib/starfield";
import type { TimelineFrame } from "@/hooks/useTimeline";
import { useMotionAllowed } from "@/hooks/useMotionAllowed";
import { useWindowSize } from "@/hooks/useWindowSize";
import EdgeTooltip from "./EdgeTooltip";

const ForceGraph2D = dynamic(() => import("react-force-graph-2d"), { ssr: false });

interface Props {
  data: GraphData;
  focusedNodeId?: string | null;
  showLabels: boolean;
  /** Poster view: the pixels its title and key cover, which the fit keeps clear */
  poster?: { top: number; bottom: number };
  /** While the timeline plays, the books on show */
  timelineFrame: TimelineFrame | null;
  onBookClick: (book: Book) => void;
  onBackgroundClick: () => void;
}

const DIM_OPACITY = 0.08;
const FOCUS_ZOOM = 4;
const MIN_ZOOM = 0.01;
const MAX_ZOOM = 12;
/** Radius in screen pixels that a fingertip can hit */
const TOUCH_RADIUS_PX = 10;

// Live: `.matches` follows the primary pointer, so a touch laptop keeps its mouse hover
const mousePointer = typeof window === "undefined" ? null : window.matchMedia("(hover: hover) and (pointer: fine)");
const hasMouse = () => mousePointer?.matches ?? true;

function getFitPadding(): number {
  if (typeof window === "undefined") return 100;
  return Math.round(Math.min(window.innerWidth, window.innerHeight) * 0.06);
}

function traceStar(ctx: CanvasRenderingContext2D, x: number, y: number, outerR: number) {
  const innerR = outerR * 0.42;
  const points = 5;
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    if (i === 0) ctx.moveTo(x + r * Math.cos(angle), y + r * Math.sin(angle));
    else ctx.lineTo(x + r * Math.cos(angle), y + r * Math.sin(angle));
  }
  ctx.closePath();
}

/** Linked books and drifters draw as stars; the rest are background sky */
const isStar = (node: GraphNode) => node.val > 0 || node.drifter;

// Deterministic background star appearance — size and opacity vary per node
function starProps(id: string): { r: number; opacity: number } {
  let h1 = 0, h2 = 0;
  for (let i = 0; i < id.length; i++) {
    h1 = (Math.imul(31, h1) + id.charCodeAt(i)) | 0;
    h2 = (Math.imul(37, h2) + id.charCodeAt(i)) | 0;
  }
  const t1 = (h1 >>> 0) / 4294967295;
  const t2 = (h2 >>> 0) / 4294967295;
  if (t1 < 0.067) return { r: 7, opacity: 0.6 };           // bright star (~1 in 15)
  return { r: 2 + t1 * 4, opacity: 0.18 + t2 * 0.38 };   // 2–6px, 0.18–0.56 opacity
}

function traceDiamond(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  // Control point at center pulls all four edges inward → 4-pointed star (✦ shape)
  ctx.beginPath();
  ctx.moveTo(x,     y - r);
  ctx.quadraticCurveTo(x, y, x + r, y    );
  ctx.quadraticCurveTo(x, y, x,     y + r);
  ctx.quadraticCurveTo(x, y, x - r, y    );
  ctx.quadraticCurveTo(x, y, x,     y - r);
  ctx.closePath();
}

function traceCircle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
}

const TRACE_SHAPE: Record<NodeShape, typeof traceCircle> = {
  star: traceStar,
  diamond: traceDiamond,
  circle: traceCircle,
};

/** Shadow blur of each fill; the top tier is filled twice for a stronger glow */
const GLOW_PASSES: Record<NodeShape, (active: boolean, focused: boolean) => number[]> = {
  star:    (active) => (active ? [32, 14] : [22, 8]),
  diamond: (active, focused) => [active ? 20 : focused ? 14 : 8],
  circle:  (active, focused) => [active ? 22 : focused ? 16 : 3],
};

function drawLabel(
  ctx: CanvasRenderingContext2D, label: string, x: number, bottomY: number,
  globalScale: number, dimmed: boolean,
) {
  const fontSize = Math.max(12 / globalScale, 10);
  ctx.font = `${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(7,7,20,0.9)";
  ctx.shadowBlur = 4;
  ctx.fillStyle = dimmed ? "rgba(255,255,255,0.1)" : "rgba(255,255,255,0.82)";
  ctx.fillText(label, x, bottomY + fontSize * 0.7 + 3);
  ctx.shadowBlur = 0;
}

const BRIGHT_LINK_OPACITY   = 0.90;
const DEFAULT_LINK_COLOR    = "rgba(180,215,255,0.12)";
const DEFAULT_LINK_COLOR_DIM = `rgba(148,163,184,${DIM_OPACITY})`;

export default function BookGraph({ data, focusedNodeId, showLabels, poster, timelineFrame, onBookClick, onBackgroundClick }: Props) {
  const fgRef = useRef<ForceGraphMethods | undefined>(undefined);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [edgeTooltip, setEdgeTooltip] = useState<{ link: GraphLink; x: number; y: number; focusedNodeId: string | null } | null>(null);
  const wasFocusedRef = useRef(false);
  const hasInitialFitRef = useRef(false);
  const [introOpaque, setIntroOpaque] = useState(true);
  const [minZoomLevel, setMinZoomLevel] = useState(MIN_ZOOM);
  const [paintStarfield] = useState(createStarfieldPainter);
  const motionAllowed = useMotionAllowed();
  const { width, height } = useWindowSize();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setEdgeTooltip(null); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Reset the pointer cursor if the graph unmounts mid-hover
  useEffect(() => () => { document.body.style.cursor = "default"; }, []);

  // Nodes that participate in at least one edge — the "constellation"
  const allConnectedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const link of data.links) {
      ids.add(linkEndId(link.source));
      ids.add(linkEndId(link.target));
    }
    return ids;
  }, [data.links]);

  // Connected components (for nebula glows and the fit) via union-find
  const clusterGroups = useMemo(() => {
    const parent = new Map<string, string>();
    const root = (id: string): string => {
      if (!parent.has(id)) parent.set(id, id);
      if (parent.get(id) !== id) parent.set(id, root(parent.get(id)!));
      return parent.get(id)!;
    };
    for (const link of data.links) {
      parent.set(root(linkEndId(link.source)), root(linkEndId(link.target)));
    }
    const groups = new Map<string, string[]>();
    for (const id of allConnectedIds) {
      const r = root(id);
      if (!groups.has(r)) groups.set(r, []);
      groups.get(r)!.push(id);
    }
    return [...groups.values()];
  }, [data.links, allConnectedIds]);

  // The galaxy proper: stray pairs far from it count only when there is nothing bigger
  const mainIds = useMemo(() => {
    const big = clusterGroups.filter((ids) => ids.length >= 3);
    return new Set((big.length > 0 ? big : clusterGroups).flat());
  }, [clusterGroups]);

  const fitAll = useCallback((durationMs: number) => {
    const fg = fgRef.current;
    // To-read books drift far out and would shrink the galaxy, so they count only when nothing is linked
    const box = fg?.getGraphBbox((n) => {
      const node = n as GraphNode;
      return mainIds.size === 0 || mainIds.has(node.id) || node.drifter;
    });
    if (!fg || !box) return;
    // zoomToFit cannot leave room for the poster's title and key
    const { top, bottom } = poster ?? { top: 0, bottom: 0 };
    const padding = 2 * getFitPadding();
    // A short window can leave no room between the title and key, which would make the zoom negative
    const zoom = Math.max(MIN_ZOOM, Math.min(
      (window.innerWidth - padding) / (box.x[1] - box.x[0]),
      (window.innerHeight - top - bottom - padding) / (box.y[1] - box.y[0]),
      MAX_ZOOM,
    ));
    const centerY = (box.y[0] + box.y[1]) / 2 + (bottom - top) / 2 / zoom;
    fg.centerAt((box.x[0] + box.x[1]) / 2, centerY, durationMs);
    fg.zoom(zoom, durationMs);
  }, [mainIds, poster]);

  const visibleIds = timelineFrame?.visibleIds;
  const isPlaying = timelineFrame !== null;
  const nodeVisibility = useCallback(
    (node: object) => !visibleIds || visibleIds.has((node as GraphNode).id),
    [visibleIds]
  );
  const linkVisibility = useCallback((link: object) => {
    const { source, target } = link as GraphLink;
    return !visibleIds || (visibleIds.has(linkEndId(source)) && visibleIds.has(linkEndId(target)));
  }, [visibleIds]);

  useEffect(() => {
    if (isPlaying) fitAll(600); // the view may be zoomed in on a corner that stays empty
  }, [isPlaying, fitAll]);

  const nodeMap = useMemo(() => new Map(data.nodes.map((n) => [n.id, n])), [data.nodes]);

  // Active highlight = hover takes priority over focused
  const activeId = hoveredNodeId ?? focusedNodeId ?? null;

  // Active node + its neighbours (everything else is dimmed while one is active)
  const connectedIds = useMemo(() => {
    const ids = new Set<string>();
    if (!activeId) return ids;
    ids.add(activeId);
    for (const link of data.links) {
      const src = linkEndId(link.source);
      const tgt = linkEndId(link.target);
      if (src === activeId) ids.add(tgt);
      if (tgt === activeId) ids.add(src);
    }
    return ids;
  }, [activeId, data.links]);

  // Configure force simulation for spacing. ForceGraph2D is loaded via next/dynamic, so
  // its ref isn't ready on mount — configure on the first engine tick instead, and again
  // whenever the graph size changes.
  const forcesConfiguredForRef = useRef(-1);
  const handleEngineTick = useCallback(() => {
    const fg = fgRef.current;
    if (!fg) return;
    if (forcesConfiguredForRef.current === data.nodes.length) {
      // Follow the galaxy as it settles. The 90th percentile keeps one long arm from pushing the band out.
      const stars = data.nodes.filter((n) => mainIds.has(n.id));
      if (stars.length === 0) return;
      const cx = stars.reduce((s, n) => s + n.x!, 0) / stars.length;
      const cy = stars.reduce((s, n) => s + n.y!, 0) / stars.length;
      const distances = stars.map((n) => Math.hypot(n.x! - cx, n.y! - cy)).sort((a, b) => a - b);
      const band = fg.d3Force("drifters") as unknown as ForceRadial<GraphNode> | undefined;
      band?.radius(distances[Math.floor(distances.length * 0.9)]).x(cx).y(cy);
      return;
    }
    forcesConfiguredForRef.current = data.nodes.length;
    fg.d3Force("charge")?.strength(-840);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (fg.d3Force("link") as any)?.distance(50)?.strength(0.8);
    fg.d3Force(
      "collision",
      forceCollide((node) => {
        const n = node as GraphNode;
        return nodeRadius(n.val, n.book.rating) + 6;
      })
    );
    // Gentle gravity — keeps background stars from drifting too far from the constellation
    const gravity = (node: object) => ((node as GraphNode).drifter ? 0 : 0.04);
    fg.d3Force("x", forceX(0).strength(gravity));
    fg.d3Force("y", forceY(0).strength(gravity));
    // In place before the first engine stop, which centres the view only once
    fg.d3Force("drifters", forceRadial(0).strength((node) => ((node as GraphNode).drifter ? 0.3 : 0)));
    fg.d3ReheatSimulation();
  }, [data.nodes, mainIds]);

  // Pan + zoom to focused node; zoom back out when deselected (mouse only)
  useEffect(() => {
    if (!fgRef.current) return;
    if (!focusedNodeId) {
      if (wasFocusedRef.current && hasMouse()) fitAll(600);
      wasFocusedRef.current = false;
      return;
    }
    const node = data.nodes.find((n) => n.id === focusedNodeId);
    if (!node || node.x == null || node.y == null) return;
    wasFocusedRef.current = true;
    fgRef.current.centerAt(node.x, node.y, 600);
    fgRef.current.zoom(FOCUS_ZOOM, 600);
  }, [focusedNodeId, data.nodes, fitAll]);

  const handleEngineStop = useCallback(() => {
    // The engine also "stops" on the empty graph shown while analysis runs; wait for real nodes
    if (hasInitialFitRef.current || data.nodes.length === 0) return;
    hasInitialFitRef.current = true;

    // Arriving on a book's page: only now do nodes have settled positions to centre on
    const focused = data.nodes.find((n) => n.id === focusedNodeId);
    if (focused) {
      wasFocusedRef.current = true;
      fgRef.current?.centerAt(focused.x, focused.y, 0);
      fgRef.current?.zoom(FOCUS_ZOOM, 0);
      setIntroOpaque(false);
      setMinZoomLevel(0.08);
      return;
    }

    fitAll(0);
    if (!motionAllowed) {
      setIntroOpaque(false);
      setMinZoomLevel(0.08);
      return;
    }

    // Step back to 80% of the fit, then drift in
    const fitted = fgRef.current?.zoom() ?? 1;
    fgRef.current?.zoom(fitted * 0.8, 0);

    requestAnimationFrame(() => {
      fitAll(1500);
      setIntroOpaque(false);
      setTimeout(() => setMinZoomLevel(0.08), 1700);
    });
  }, [data.nodes, focusedNodeId, fitAll, motionAllowed]);

  // Decorative starfield + nebula glows — drawn before nodes/links
  const onRenderFramePre = useCallback((ctx: CanvasRenderingContext2D) => {
    paintStarfield(ctx);

    // Nebula glows
    ctx.save();
    for (const clusterIds of clusterGroups) {
      if (clusterIds.length < 3) continue; // skip tiny clusters
      const nodes = clusterIds
        .map((id) => nodeMap.get(id))
        .filter((n): n is GraphNode => n != null && n.x != null && n.y != null && nodeVisibility(n));
      if (nodes.length < 3) continue;

      const cx = nodes.reduce((s, n) => s + n.x!, 0) / nodes.length;
      const cy = nodes.reduce((s, n) => s + n.y!, 0) / nodes.length;
      const maxDist = Math.max(...nodes.map((n) => Math.hypot(n.x! - cx, n.y! - cy)));
      if (maxDist < 5) continue;

      const nebulaR = maxDist * 2.0 + 52;
      const dominant = nodes.reduce((a, b) => (b.val > a.val ? b : a));

      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, nebulaR);
      grad.addColorStop(0,   `${dominant.color}1e`); // ~12%
      grad.addColorStop(0.4, `${dominant.color}12`); // ~7%
      grad.addColorStop(1,   `${dominant.color}00`);

      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, nebulaR, 0, 2 * Math.PI);
      ctx.fillStyle = grad;
      ctx.fill();
    }
    ctx.restore();
  }, [clusterGroups, nodeMap, paintStarfield, nodeVisibility]);

  const nodeCanvasObject = useCallback(
    (node: object, ctx: CanvasRenderingContext2D, globalScale: number) => {
      const n = node as GraphNode;
      const x = n.x ?? 0;
      const y = n.y ?? 0;
      const radius = drawnRadius(n);

      const isActive = activeId === n.id;
      const isFocused = focusedNodeId === n.id;
      const isDimmed = activeId !== null && !connectedIds.has(n.id);

      // Background stars: unlinked books other than drifters, drawn as simple varied-brightness dots
      if (!isStar(n)) {
        const { r: starR, opacity: starOpacity } = starProps(n.id);
        ctx.globalAlpha = isActive ? 1 : isDimmed ? DIM_OPACITY : starOpacity;
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.arc(x, y, starR, 0, 2 * Math.PI);
        ctx.fillStyle = "#c8d8f0";
        ctx.fill();
        ctx.globalAlpha = 1;
        if (isActive) drawLabel(ctx, n.label, x, y + starR, globalScale, false);
        return;
      }

      ctx.globalAlpha = isDimmed ? DIM_OPACITY : 1;

      // Twinkle: stars breathe between 0.85–1.0 opacity, each at its own pace
      if (!isDimmed) {
        const t = motionAllowed ? (Math.sin(Date.now() / 3500 + n.phase) + 1) / 2 : 1;
        ctx.globalAlpha = 0.85 + 0.15 * t;
      }

      // Soft radial halo for books with a review
      if (n.book.review) {
        const glowR = radius * 3.5;
        const gradient = ctx.createRadialGradient(x, y, radius * 0.5, x, y, glowR);
        gradient.addColorStop(0, `${n.color}40`);
        gradient.addColorStop(1, `${n.color}00`);
        ctx.beginPath();
        ctx.arc(x, y, glowR, 0, 2 * Math.PI);
        ctx.fillStyle = gradient;
        ctx.fill();
      }

      ctx.shadowColor = n.color;

      const trace = TRACE_SHAPE[n.shape];
      ctx.fillStyle = n.color;
      for (const blur of GLOW_PASSES[n.shape](isActive, isFocused)) {
        ctx.shadowBlur = blur;
        trace(ctx, x, y, radius);
        ctx.fill();
      }

      // Extra ring on focused node
      if (isFocused && !hoveredNodeId) {
        trace(ctx, x, y, radius);
        ctx.strokeStyle = "rgba(255,255,255,0.6)";
        ctx.lineWidth = 1.5 / globalScale;
        ctx.stroke();
      }

      ctx.shadowBlur = 0;

      const showLabel = isActive || showLabels || globalScale > 2;
      if (showLabel) drawLabel(ctx, n.label, x, y + radius, globalScale, isDimmed);

      ctx.globalAlpha = 1;
    },
    [activeId, focusedNodeId, hoveredNodeId, showLabels, connectedIds, motionAllowed]
  );

  const linkColor = useCallback(
    (link: object) => {
      const l = link as GraphLink;
      if (!activeId) return DEFAULT_LINK_COLOR;
      const isConnected = linkEndId(l.source) === activeId || linkEndId(l.target) === activeId;
      return isConnected
        ? `rgba(167,139,250,${BRIGHT_LINK_OPACITY})`
        : DEFAULT_LINK_COLOR_DIM;
    },
    [activeId]
  );

  // The canvas hit-tests single pixels, too fine for a fingertip, so a tap goes to the nearest star in reach
  const tappedNode = useCallback((event: MouseEvent): GraphNode | undefined => {
    const fg = fgRef.current;
    if (!fg || hasMouse()) return undefined;
    const { left, top } = (event.target as Element).getBoundingClientRect();
    const { x, y } = fg.screen2GraphCoords(event.clientX - left, event.clientY - top);
    const reach = TOUCH_RADIUS_PX / fg.zoom();
    let nearest: GraphNode | undefined;
    let nearestDistance = Infinity;
    for (const node of data.nodes) {
      if (!nodeVisibility(node)) continue;
      const distance = Math.hypot((node.x ?? Infinity) - x, (node.y ?? Infinity) - y);
      if (distance < nearestDistance && distance <= Math.max(reach, drawnRadius(node))) {
        nearest = node;
        nearestDistance = distance;
      }
    }
    return nearest;
  }, [data.nodes, nodeVisibility]);

  const handleNodeClick = useCallback((node: object, event: MouseEvent) => {
    onBookClick((tappedNode(event) ?? (node as GraphNode)).book);
    setEdgeTooltip(null);
  }, [onBookClick, tappedNode]);

  const handleNodeHover = useCallback((node: object | null) => {
    // On touch, a tap fires hover with no matching "leave", so the highlight would stick
    // and override the focused node — rely on click/focus alone there
    if (!hasMouse()) return;
    setHoveredNodeId(node ? (node as GraphNode).id : null);
    document.body.style.cursor = node ? "pointer" : "default";
  }, []);

  const handleLinkClick = useCallback((link: object, event: MouseEvent) => {
    const node = tappedNode(event);
    if (node) handleNodeClick(node, event);
    else setEdgeTooltip({ link: link as GraphLink, x: event.clientX, y: event.clientY, focusedNodeId: focusedNodeId ?? null });
  }, [focusedNodeId, tappedNode, handleNodeClick]);

  const handleBgClick = useCallback((event: MouseEvent) => {
    const node = tappedNode(event);
    if (node) return handleNodeClick(node, event);
    setEdgeTooltip(null);
    onBackgroundClick();
  }, [onBackgroundClick, tappedNode, handleNodeClick]);

  const lastAutoFitRef = useRef(0);
  const handleZoomEnd = useCallback(({ k }: { k: number; x: number; y: number }) => {
    // After intro, snap back to fit if user zooms out past the min. d3-zoom also fires
    // "end" after our own fit, so ignore that one or a fit landing at minZoom would loop.
    if (!hasInitialFitRef.current || k > minZoomLevel + 0.01) return;
    if (Date.now() - lastAutoFitRef.current < 1000) return;
    lastAutoFitRef.current = Date.now();
    fitAll(600);
  }, [minZoomLevel, fitAll]);

  // react-force-graph derives the default hit radius from nodeVal, which is 0 for unconnected books
  const nodePointerAreaPaint = useCallback(
    (node: object, color: string, ctx: CanvasRenderingContext2D) => {
      const n = node as GraphNode;
      const x = n.x ?? 0;
      const y = n.y ?? 0;
      const r = Math.max(isStar(n) ? drawnRadius(n) : starProps(n.id).r, 8);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
    },
    []
  );

  // Focusing another book leaves the tooltip pointing at nothing
  const openTooltip = edgeTooltip?.focusedNodeId === (focusedNodeId ?? null) ? edgeTooltip : null;

  return (
    <div className="relative w-full h-full">
      {/* Intro overlay — fades out to reveal the constellation */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          zIndex: 5,
          background: "#0a0a14",
          opacity: introOpaque ? 1 : 0,
          transition: introOpaque || !motionAllowed ? "none" : "opacity 1.5s ease-out",
        }}
      />
      <div role="img" aria-label={`Galaxy of ${data.nodes.length} books`}>
        <ForceGraph2D
          ref={fgRef}
          graphData={data}
          width={width}
          height={height}
          nodeId="id"
          nodeVal="val"
          nodeVisibility={nodeVisibility}
          linkVisibility={linkVisibility}
          nodeCanvasObject={nodeCanvasObject}
          nodeCanvasObjectMode={() => "replace"}
          nodePointerAreaPaint={nodePointerAreaPaint}
          linkColor={linkColor}
          linkWidth={(link) => Math.sqrt((link as GraphLink).weight) * 1.2 + 1.0}
          linkCurvature={(link) => {
            const l = link as GraphLink;
            const src = typeof l.source === "object" ? l.source as GraphNode : null;
            const tgt = typeof l.target === "object" ? l.target as GraphNode : null;
            if (!src || !tgt || src.x == null || src.y == null || tgt.x == null || tgt.y == null) return 0;
            const dist = Math.hypot(tgt.x - src.x, tgt.y - src.y);
            return Math.min(0.12, dist / 1200);
          }}
          backgroundColor="transparent"
          onRenderFramePre={onRenderFramePre}
          onEngineTick={handleEngineTick}
          onEngineStop={handleEngineStop}
          autoPauseRedraw={!motionAllowed && !isPlaying} // twinkling needs a redraw every frame, even once the layout settles
          linkHoverPrecision={1} // extra width of a line's hit area; wider ones swallow taps meant for stars
          onZoom={() => setEdgeTooltip(null)}
          onZoomEnd={handleZoomEnd}
          onNodeClick={handleNodeClick}
          onNodeHover={handleNodeHover}
          onLinkClick={handleLinkClick}
          onBackgroundClick={handleBgClick}
          minZoom={minZoomLevel}
          maxZoom={MAX_ZOOM}
          cooldownTicks={120}
          d3AlphaDecay={0.015}
          d3VelocityDecay={0.3}
        />
      </div>
      <EdgeTooltip
        link={openTooltip?.link ?? null}
        x={openTooltip?.x ?? 0}
        y={openTooltip?.y ?? 0}
      />

      {/* Zoom-to-fit button — bottom-left, touch-friendly */}
      {!poster && (
        <button
          onClick={() => fitAll(600)}
          title="Fit all"
          aria-label="Zoom to fit"
          className="absolute bottom-[calc(1.25rem+env(safe-area-inset-bottom))] left-[calc(1rem+env(safe-area-inset-left))] z-20 w-10 h-10 flex items-center justify-center rounded-xl bg-white/[0.06] border border-white/10 text-white/35 hover:text-white/70 hover:border-white/20 active:bg-white/10 transition-colors touch-manipulation"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 9V3h6M3 3l6 6M21 9V3h-6M21 3l-6 6M3 15v6h6M3 21l6-6M21 15v6h-6M21 21l-6-6" />
          </svg>
        </button>
      )}
    </div>
  );
}
