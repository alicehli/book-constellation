import { NextRequest, NextResponse } from "next/server";
import { extractJson } from "@/lib/extractJson";

interface BookInput {
  title: string;
  author: string;
}

export interface ClaudeEdge {
  a: string;
  b: string;
  themes: string[];
}

const bookList = (books: BookInput[]) => books.map((b) => `${b.title} by ${b.author}`).join("\n");

/** Pairs across the whole library, or only pairs with a new book when `newBooks` is non-empty. Throws when Claude fails. */
async function callClaude(
  books: BookInput[], newBooks: BookInput[], apiKey: string, retries = 3
): Promise<ClaudeEdge[]> {
  const scope = newBooks.length > 0
    ? "Every pair must contain at least one book from the New books list; the other can be any book in the library. Aim for 1–2 pairs per new book."
    : "Not all books need to connect. Aim for 1–2 connections per book; only go to 3 for books with exceptionally strong thematic ties. Return at most 400 pairs total.";
  const prompt = `Here is a personal book library. Identify pairs of books that share meaningful thematic connections — similar ideas, emotional territory, moral questions, settings, or character dynamics.

Return ONLY pairs where you are confident the connection is real and specific. ${scope} Avoid connecting books just because they share a broad genre.

For each pair, include 2–4 short theme labels describing the shared territory (e.g. "grief-and-loss", "colonial-violence", "coming-of-age", "systemic-oppression", "motherhood", "war-trauma", "scientific-ethics", "moral-complicity"). Be specific — not "family" but "estrangement", not "history" but "post-colonial-legacy".

Respond with JSON only — no preamble, no explanation, no markdown fences:
{ "edges": [{ "a": "Title A", "b": "Title B", "themes": ["tag1", "tag2"] }, ...] }

Books:
${bookList(books)}${newBooks.length > 0 ? `\n\nNew books:\n${bookList(newBooks)}` : ""}`;

  let delay = 10_000;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-6",
        // model: "claude-haiku-4-5-20251001", // cheaper for public deployment; shallower connections
        max_tokens: 32768,
        messages: [{ role: "user", content: prompt }],
      }),
    });

    if (res.status === 429) {
      if (attempt === retries) {
        throw new Error("exhausted retries on rate limit");
      }
      console.warn(`analyze-library: rate limited — waiting ${delay / 1000}s`);
      await new Promise((r) => setTimeout(r, delay));
      delay *= 2;
      continue;
    }

    if (!res.ok) {
      throw new Error(`API error ${res.status}: ${await res.text()}`);
    }

    const data = await res.json();
    if (data.stop_reason === "max_tokens") {
      console.warn("analyze-library: response truncated at max_tokens — output may be incomplete");
    }
    const text: string = data.content?.[0]?.text ?? "";
    const raw = extractJson(text);

    const edges: ClaudeEdge[] = [];
    const rawEdges = raw["edges"];
    if (!Array.isArray(rawEdges)) throw new Error("the answer held no list of pairs");
    for (const e of rawEdges) {
      if (e && typeof e.a === "string" && typeof e.b === "string" && Array.isArray(e.themes)) {
        edges.push({
          a: e.a,
          b: e.b,
          themes: (e.themes as unknown[])
            .filter((t): t is string => typeof t === "string")
            .map((t) => t.toLowerCase().trim().replace(/\s+/g, "-"))
            .filter((t) => t.length > 0 && t.length <= 50),
        });
      }
    }
    return edges;
  }
  throw new Error("no attempt was made");
}

function parseBooks(raw: unknown): BookInput[] {
  return (Array.isArray(raw) ? raw : [])
    .filter((b: unknown): b is BookInput =>
      !!b && typeof (b as BookInput).title === "string" && typeof (b as BookInput).author === "string")
    .map((b) => ({ title: b.title.slice(0, 200), author: b.author.slice(0, 100) }));
}

const MAX_BOOKS = 1000;

export async function POST(req: NextRequest) {
  // The public read-only deployment ships precomputed edges; don't expose a paid endpoint
  if (process.env.NEXT_PUBLIC_READ_ONLY === "true") return new NextResponse(null, { status: 404 });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return NextResponse.json({ edges: [], error: "ANTHROPIC_API_KEY is not set" }, { status: 503 });

  const body = await req.json().catch(() => null);
  const books = parseBooks(body?.books);
  const newBooks = parseBooks(body?.newBooks);
  if (books.length === 0) return NextResponse.json({ edges: [] });
  if (books.length > MAX_BOOKS || newBooks.length > MAX_BOOKS) {
    return NextResponse.json({ error: `At most ${MAX_BOOKS} books` }, { status: 413 });
  }

  try {
    const edges = await callClaude(books, newBooks, apiKey);
    return NextResponse.json({ edges });
  } catch (err) {
    console.error("analyze-library error:", err);
    return NextResponse.json({ edges: [], error: "Claude could not find connections" }, { status: 502 });
  }
}
