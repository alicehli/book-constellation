/** Decorative background stars, in graph coordinates so they pan and zoom with the galaxy. */

interface BackgroundStar { x: number; y: number; r: number; opacity: number }

const COLOR = "#c8d8f0";

// Seeded, so every visit draws the same sky
const STARS: BackgroundStar[] = (() => {
  let seed = 42;
  const rand = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return (seed >>> 0) / 0xffffffff;
  };
  return Array.from({ length: 1400 }, () => {
    const bright = rand() < 0.05;
    return {
      x: (rand() - 0.5) * 5000,
      y: (rand() - 0.5) * 5000,
      r: bright ? 1.2 + rand() * 0.8 : 0.3 + rand() * 0.7,
      opacity: bright ? 0.28 + rand() * 0.24 : 0.05 + rand() * 0.11,
    };
  });
})();

/** Returns a painter that redraws the stars only when the view moved, and otherwise reuses the last image. */
export function createStarfieldPainter(): (ctx: CanvasRenderingContext2D) => void {
  let cache: HTMLCanvasElement | null = null;
  let paintedView = "";

  return (ctx) => {
    const { width, height } = ctx.canvas;
    if (width === 0 || height === 0) return;
    // Device pixels per graph unit, and where the graph's origin sits
    const { a: scale, e: originX, f: originY } = ctx.getTransform();

    cache ??= document.createElement("canvas");
    const view = [width, height, scale, originX, originY].join();
    if (view !== paintedView) {
      paintedView = view;
      cache.width = width; // also clears it
      cache.height = height;
      const cacheCtx = cache.getContext("2d")!;
      cacheCtx.fillStyle = COLOR;
      for (const star of STARS) {
        const x = star.x * scale + originX;
        const y = star.y * scale + originY;
        const r = star.r * scale;
        if (x < -r || y < -r || x > width + r || y > height + r) continue;
        cacheCtx.globalAlpha = star.opacity;
        cacheCtx.beginPath();
        cacheCtx.arc(x, y, r, 0, 2 * Math.PI);
        cacheCtx.fill();
      }
    }

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(cache, 0, 0);
    ctx.restore();
  };
}
