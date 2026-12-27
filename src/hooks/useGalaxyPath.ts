"use client";

import { useCallback, useEffect, useState } from "react";

const isGalaxyPath = (path: string) => path === "/" || path.startsWith("/book/");

/**
 * The URL's path, and a way to move to another one without loading a page. The home page and
 * every book page show the same galaxy, so moving between them only changes which book is open.
 */
export function useGalaxyPath(enabled: boolean) {
  const [path, setPath] = useState(() => (typeof window === "undefined" ? "/" : window.location.pathname));

  useEffect(() => {
    if (!enabled) return;
    const onPopState = (e: PopStateEvent) => {
      if (!isGalaxyPath(window.location.pathname)) return;
      // Next would swap in the entry's own route, and after a reload its second Back freezes the page
      e.stopImmediatePropagation();
      setPath(window.location.pathname);
    };
    window.addEventListener("popstate", onPopState, { capture: true }); // ahead of Next's own listener
    return () => window.removeEventListener("popstate", onPopState, { capture: true });
  }, [enabled]);

  const push = useCallback((next: string) => {
    // Reusing the entry's state marks it as Next's own, so Next skips the route change that can freeze
    window.history.pushState(window.history.state, "", next);
    setPath(next);
  }, []);

  return { path, push };
}
