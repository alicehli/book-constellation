"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { isRead } from "@/lib/normalize";
import type { Book } from "@/lib/types";

const PLAY_MS = 12_000;
const LAST_FRAME_MS = 1500;

export interface TimelineFrame {
  /** Books read by this moment; everything else is hidden */
  visibleIds: Set<string>;
  /** The year on show, or "undated" once the books without a date join */
  label: string;
}

/** Milliseconds, or NaN when the book has no usable date */
const readAt = (book: Book) => Date.parse(book.dateRead?.replaceAll("/", "-") ?? "");

/** Replays the galaxy in the order the books were read. `frame` is null while nothing plays. */
export function useTimeline(books: Book[]) {
  const [frame, setFrame] = useState<TimelineFrame | null>(null);
  const cancelRef = useRef(() => {});

  const stop = useCallback(() => {
    cancelRef.current();
    setFrame(null);
  }, []);
  useEffect(() => () => cancelRef.current(), []);

  const play = useCallback(() => {
    cancelRef.current();
    const read = books.filter(isRead);
    const dated = read.filter((b) => !Number.isNaN(readAt(b))).sort((a, b) => readAt(a) - readAt(b));
    if (dated.length === 0) return;

    const from = readAt(dated[0]);
    const to = Math.max(Date.now(), readAt(dated.at(-1)!));
    const startedAt = performance.now();
    let shown = -1;
    let label = "";

    const step = (now: number) => {
      const progress = Math.max(0, now - startedAt) / PLAY_MS;
      if (progress >= 1) {
        const allDated = dated.length === read.length;
        setFrame({ visibleIds: new Set(read.map((b) => b.id)), label: allDated ? label : "undated" });
        const timer = setTimeout(stop, LAST_FRAME_MS);
        cancelRef.current = () => clearTimeout(timer);
        return;
      }

      const cursor = from + (to - from) * progress;
      const count = progress === 0 ? 0 : dated.filter((b) => readAt(b) <= cursor).length;
      const year = String(new Date(cursor).getUTCFullYear());
      if (count !== shown || year !== label) {
        shown = count;
        label = year;
        setFrame({ visibleIds: new Set(dated.slice(0, count).map((b) => b.id)), label });
      }
      const request = requestAnimationFrame(step);
      cancelRef.current = () => cancelAnimationFrame(request);
    };
    step(startedAt);
  }, [books, stop]);

  return { frame, play, stop };
}
