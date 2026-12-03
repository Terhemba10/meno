import type { MetadataRoute } from "next";
import { PAGES, SITE } from "@/lib/about";

export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", ...PAGES].map((p) => ({ url: SITE + p }));
}
