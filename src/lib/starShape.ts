/** SVG polygon points of a five-pointed star centred at (cx, cy) */
export function starPoints(cx: number, cy: number, outerR: number): string {
  const innerR = outerR * 0.42;
  return Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    return `${(cx + r * Math.cos(angle)).toFixed(2)},${(cy + r * Math.sin(angle)).toFixed(2)}`;
  }).join(" ");
}
