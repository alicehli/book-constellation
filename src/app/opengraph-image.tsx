import { CARD_BACKGROUND, CARD_SIZE, renderCard } from "@/components/og/card";
import { GENRES } from "@/lib/buildGraph";
import { SITE_DESCRIPTION, SITE_TITLE } from "@/lib/site";
import { starPoints } from "@/lib/starShape";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = SITE_TITLE;

const STAR_COUNT = 40;
const STAR_AREA_HEIGHT = 340; // the text sits below

// Golden-ratio steps spread the stars evenly without looking like a grid, the same way on every build
const spread = (i: number, step: number) => (0.5 + i * step) % 1;
const STARS = Array.from({ length: STAR_COUNT }, (_, i) => ({
  x: 40 + spread(i, 0.7548777) * (CARD_SIZE.width - 80),
  y: 40 + spread(i, 0.5698403) * (STAR_AREA_HEIGHT - 60),
  r: 6 + spread(i, 0.618034) * 16,
  color: GENRES[i % GENRES.length].color,
}));

export default function SiteCard() {
  return renderCard(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: CARD_BACKGROUND, color: "white", fontFamily: "Inter" }}>
      <svg width={CARD_SIZE.width} height={STAR_AREA_HEIGHT} viewBox={`0 0 ${CARD_SIZE.width} ${STAR_AREA_HEIGHT}`}>
        {STARS.map(({ x, y, r, color }, i) => <polygon key={i} points={starPoints(x, y, r)} fill={color} />)}
      </svg>
      <div style={{ display: "flex", flexDirection: "column", padding: "20px 80px 0" }}>
        <div style={{ fontSize: 76 }}>{SITE_TITLE}</div>
        <div style={{ fontSize: 32, marginTop: 20, lineHeight: 1.35, color: "rgba(255,255,255,0.6)" }}>{SITE_DESCRIPTION}</div>
      </div>
    </div>
  );
}
