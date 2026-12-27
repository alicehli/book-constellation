import { NextRequest, NextResponse } from "next/server";
import { askClaude } from "@/lib/claude";
import { extractJson } from "@/lib/extractJson";

const MAX_SHELVES = 200;

const INSTRUCTIONS = `Map each Goodreads shelf name to 1–3 lowercase thematic tags for book similarity analysis.

Rules:
- Output generalized literary/thematic concepts (e.g. "grief", "identity", "war", "spirituality", "family", "technology")
- Do not use proper nouns, author names, or titles
- Return [] for any shelf that describes metadata rather than thematic content:
  - Years, numbers, positional names ("2024", "top-10", "book-1")
  - Language-of-reading trackers ("en-francais", "en-espanol", "in-english", "auf-deutsch")
  - Geographic origin or author nationality ("canadian-authors", "books-around-the-world", "african-literature-by-country")
  - Where or how the book was read ("audiobook", "kindle", "library-book", "borrowed")
  - Vague superlatives with no thematic content ("favorites", "best-ever", "love-it")
  - Ownership/status trackers ("owned", "to-buy", "wishlist", "dnf")
- Output valid JSON only — no preamble, no explanation, no code fences
- Format: {"shelf-name": ["tag1", "tag2"], ...}

Examples:
- "tragedy-and-grief" → ["grief", "loss"]
- "faith-and-christian-books" → ["religion", "spirituality"]
- "tech" → ["technology"]
- "heavy-reads" → ["emotional", "literary"]
- "mind-bending" → ["philosophy", "speculative"]
- "queer-lit" → ["lgbtq", "identity"]
- "canadian-authors" → []
- "books-around-the-world" → []
- "en-francais" → []
- "in-english" → []
- "audiobook" → []
- "2024" → []
- "favorites" → []
- "library" → []`;

export async function POST(req: NextRequest) {
  // The public read-only deployment never analyzes; don't expose a paid endpoint
  if (process.env.NEXT_PUBLIC_READ_ONLY === "true") return new NextResponse(null, { status: 404 });

  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "ANTHROPIC_API_KEY is not set" }, { status: 503 });
  }

  const body = await req.json().catch(() => null);
  const shelves: string[] = (Array.isArray(body?.shelves) ? body.shelves : [])
    .filter((s: unknown): s is string => typeof s === "string" && s.length <= 80)
    .slice(0, MAX_SHELVES);
  if (shelves.length === 0) {
    return NextResponse.json({ mapping: {} });
  }

  try {
    const { text, truncated } = await askClaude({
      system: INSTRUCTIONS,
      prompt: `Shelves to map: ${JSON.stringify(shelves)}`,
      maxTokens: 8192, // ~15 tokens per shelf; 1024 truncated the JSON past ~60 shelves
    });
    const raw = extractJson(text);
    if (truncated || Object.keys(raw).length === 0) throw new Error("the answer held no complete mapping");

    const mapping: Record<string, string[]> = {};
    for (const [shelf, tags] of Object.entries(raw)) {
      if (Array.isArray(tags)) {
        mapping[shelf] = (tags as unknown[])
          .filter((t): t is string => typeof t === "string")
          .map((t) => t.toLowerCase().trim())
          .filter((t) => t.length > 0);
      }
    }
    return NextResponse.json({ mapping });
  } catch (err) {
    console.error("normalize-shelves error:", err);
    return NextResponse.json({ error: "Claude could not map the shelves" }, { status: 502 });
  }
}
