import type { Metadata } from "next";
import GraphView from "@/components/graph/GraphView";
import { shortTitle } from "@/lib/format";
import { bookPageParams, readBooksBySlug } from "@/lib/libraryFile";
import { parseRichText } from "@/lib/richText";
import { bookPageTitle, bookPath, SITE_TITLE } from "@/lib/site";
import type { Book } from "@/lib/types";

interface Props {
  params: Promise<{ slug: string }>;
}

const DESCRIPTION_CHARS = 155;

export const dynamicParams = false;
export const generateStaticParams = bookPageParams;

function describe(book: Book): string {
  const plain = (html = "") => parseRichText(html).map((block) => block.spans.map((s) => s.text).join("")).join(" ");
  const text = plain(book.review) || plain(book.description);
  if (!text) {
    const rated = book.rating ? `rated ${book.rating}★` : "read";
    return `${shortTitle(book.title)} by ${book.author}, ${rated} by Alice.`;
  }
  return text.length > DESCRIPTION_CHARS ? `${text.slice(0, DESCRIPTION_CHARS).trimEnd()}…` : text;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const book = readBooksBySlug().get(slug)!;
  const title = bookPageTitle(shortTitle(book.title));
  const description = describe(book);
  return {
    title,
    description,
    alternates: { canonical: bookPath(slug) },
    openGraph: { title, description, url: bookPath(slug), siteName: SITE_TITLE, type: "article" },
  };
}

export default async function BookPage({ params }: Props) {
  const { slug } = await params;
  return <GraphView initialSlug={slug} />;
}
