import type { MetadataRoute } from "next";
import { SITE } from "@/lib/about";

export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: ["/api/auth/", "/api/cron/", "/decide", "/r/"] }, sitemap: SITE + "/sitemap.xml" };
}
