import { NextRequest, NextResponse } from "next/server";
import { askClaude } from "@/lib/claude";
import { extractCompleteObjects, extractJson } from "@/lib/extractJson";
import type { AnalyzeResponse, ClaudeEdge } from "@/lib/types";

interface BookInput {
  title: string;
  author: string;
}

const bookList = (books: BookInput[]) => books.map((b) => `${b.title} by ${b.author}`).join("\n");

const instructions = (scope: string) => `Here is a personal book library. Identify pairs of books that share meaningful thematic connections — similar ideas, emotional territory, moral questions, settings, or character dynamics.

Return ONLY pairs where you are confident the connection is real and specific. ${scope} Avoid connecting books just because they share a broad genre.

For each pair, include 2–4 short theme labels describing the shared territory (e.g. "grief-and-loss", "colonial-violence", "coming-of-age", "systemic-oppression", "motherhood", "war-trauma", "scientific-ethics", "moral-complicity"). Be specific — not "family" but "estrangement", not "history" but "post-colonial-legacy".

Respond with JSON only — no preamble, no explanation, no markdown fences:
{ "edges": [{ "a": "Title A", "b": "Title B", "themes": ["tag1", "tag2"] }, ...] }`;

const NEW_BOOKS_SCOPE =
  "Every pair must contain at least one book from the New books list; the other can be any book in the library. Aim for 1–2 pairs per new book.";
const WHOLE_LIBRARY_SCOPE =
  "Not all books need to connect. Aim for 1–2 connections per book; only go to 3 for books with exceptionally strong thematic ties. Return at most 400 pairs total.";

function cleanEdge(raw: unknown): ClaudeEdge[] {
  const edge = raw as ClaudeEdge | null;
  if (typeof edge?.a !== "string" || typeof edge.b !== "string" || !Array.isArray(edge.themes)) return [];
  const themes = (edge.themes as unknown[])
    .filter((t): t is string => typeof t === "string")
    .map((t) => t.toLowerCase().trim().replace(/\s+/g, "-"))
    .filter((t) => t.length > 0 && t.length <= 50);
  return [{ a: edge.a, b: edge.b, themes }];
}

async function findEdges(books: BookInput[], newBooks: BookInput[]): Promise<AnalyzeResponse> {
  const { text, truncated } = await askClaude({
    system: instructions(newBooks.length > 0 ? NEW_BOOKS_SCOPE : WHOLE_LIBRARY_SCOPE),
    prompt: `Books:\n${bookList(books)}${newBooks.length > 0 ? `\n\nNew books:\n${bookList(newBooks)}` : ""}`,
    maxTokens: 32768,
  });
  const rawEdges = truncated ? extractCompleteObjects(text) : extractJson(text)["edges"];
  if (!Array.isArray(rawEdges)) throw new Error("the answer held no list of pairs");
  return { edges: rawEdges.flatMap(cleanEdge), truncated };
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

  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ edges: [], error: "ANTHROPIC_API_KEY is not set" }, { status: 503 });

  const body = await req.json().catch(() => null);
  const books = parseBooks(body?.books);
  const newBooks = parseBooks(body?.newBooks);
  if (books.length === 0) return NextResponse.json({ edges: [], truncated: false } satisfies AnalyzeResponse);
  if (books.length > MAX_BOOKS || newBooks.length > MAX_BOOKS) {
    return NextResponse.json({ error: `At most ${MAX_BOOKS} books` }, { status: 413 });
  }

  try {
    return NextResponse.json(await findEdges(books, newBooks));
  } catch (err) {
    console.error("analyze-library error:", err);
    return NextResponse.json({ edges: [], error: "Claude could not find connections" }, { status: 502 });
  }
}
