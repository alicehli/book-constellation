import { CARD_BACKGROUND, CARD_SIZE, renderCard } from "@/components/og/card";
import { pickNodeColor } from "@/lib/buildGraph";
import { shortTitle, starParts } from "@/lib/format";
import { bookPageParams, readBooksBySlug } from "@/lib/libraryFile";
import { starPoints } from "@/lib/starShape";

export const size = CARD_SIZE;
export const contentType = "image/png";
export const alt = "The book's cover, title, author and Alice's rating";
export const dynamicParams = false;
export const generateStaticParams = bookPageParams;

const COVER_TIMEOUT_MS = 10_000;
const LONG_TITLE_CHARS = 40;
const RATING_COLOR = "#fbbf24";

/** The cover as a data URI; undefined when there is none, so that a failed download never fails the build */
async function loadCover(coverUrl: string | undefined): Promise<string | undefined> {
  if (!coverUrl) return undefined;
  const flatCover = coverUrl.replace("&edge=curl", "");
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch(flatCover, { signal: AbortSignal.timeout(COVER_TIMEOUT_MS) });
      // Google answers an unknown id with 200 and a placeholder PNG; real covers are JPEGs
      if (res.ok && res.headers.get("content-type")?.startsWith("image/jpeg")) {
        return `data:image/jpeg;base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
      }
      if (res.ok) break;
    } catch { /* tried again, then drawn without */ }
  }
  console.warn(`No cover for the card: ${flatCover}`);
  return undefined;
}

function Rating({ rating }: { rating: number }) {
  const { full, half } = starParts(rating);
  const fillOf = (i: number) => (i < full ? RATING_COLOR : i < full + half ? "url(#half)" : "none");
  return (
    <svg width={300} height={56} viewBox="0 0 300 56">
      <defs>
        <linearGradient id="half">
          <stop offset="50%" stopColor={RATING_COLOR} />
          <stop offset="50%" stopColor={RATING_COLOR} stopOpacity={0} />
        </linearGradient>
      </defs>
      {[0, 1, 2, 3, 4].map((i) => (
        <polygon key={i} points={starPoints(28 + i * 60, 29, 24)} fill={fillOf(i)} stroke={RATING_COLOR} strokeWidth={2} />
      ))}
    </svg>
  );
}

export default async function BookCard({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const book = readBooksBySlug().get(slug)!;
  const title = shortTitle(book.title);
  const cover = await loadCover(book.coverUrl);

  return renderCard(
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", padding: 80, gap: 72, background: CARD_BACKGROUND, color: "white", fontFamily: "Inter" }}>
      <div style={{ width: 300, height: 470, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover} alt="" style={{ maxWidth: 300, maxHeight: 470, width: 300, objectFit: "contain", borderRadius: 12 }} />
        ) : (
          <svg width={300} height={300} viewBox="0 0 300 300">
            <polygon points={starPoints(150, 158, 145)} fill={pickNodeColor(book.subjects)} />
          </svg>
        )}
      </div>
      <div style={{ flex: 1, height: "100%", display: "flex", flexDirection: "column", justifyContent: "center" }}>
        <div style={{ fontSize: title.length > LONG_TITLE_CHARS ? 44 : 64, lineHeight: 1.15 }}>{title}</div>
        <div style={{ fontSize: 34, marginTop: 20, color: "rgba(255,255,255,0.6)" }}>{book.author}</div>
        {book.rating ? <div style={{ display: "flex", marginTop: 36 }}><Rating rating={book.rating} /></div> : null}
        <div style={{ fontSize: 26, marginTop: 48, color: "rgba(255,255,255,0.45)" }}>aliceinstories.com</div>
      </div>
    </div>
  );
}
