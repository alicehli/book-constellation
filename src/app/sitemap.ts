import type { MetadataRoute } from "next";
import { readBooksBySlug } from "@/lib/libraryFile";
import { bookPath, SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ["/", ...[...readBooksBySlug().keys()].map(bookPath)];
  return paths.map((path) => ({ url: `${SITE_URL}${path}` }));
}
