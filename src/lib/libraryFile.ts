/** The committed library, read from disk. Used only while building the book pages, cards and sitemap. */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { deduplicateBooks } from "./dedupe";
import { bookSlugs } from "./format";
import type { Book } from "./types";

let bySlug: Map<string, Book> | undefined;

/** Every read book by the slug of its page */
export function readBooksBySlug(): Map<string, Book> {
  if (!bySlug) {
    const file = readFileSync(join(process.cwd(), "public/alice-library.json"), "utf8");
    // Deduplicated like the graph, so the browser computes the same slugs
    const books = deduplicateBooks((JSON.parse(file) as { books: Book[] }).books);
    const slugs = bookSlugs(books);
    bySlug = new Map(books.flatMap((b) => (slugs.has(b.id) ? [[slugs.get(b.id)!, b]] : [])));
  }
  return bySlug;
}

/** For generateStaticParams of the routes under /book/[slug] */
export const bookPageParams = () => [...readBooksBySlug().keys()].map((slug) => ({ slug }));
