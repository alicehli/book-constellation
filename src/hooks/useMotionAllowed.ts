"use client";

import { useSyncExternalStore } from "react";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** False while the visitor asks for reduced motion, when nothing may move unless they press a control. */
export function useMotionAllowed(): boolean {
  return useSyncExternalStore(subscribe, () => !window.matchMedia(REDUCED_MOTION).matches, () => true);
}
