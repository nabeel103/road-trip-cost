import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site.ts";

// Pages are open to search engines; the API is not (each call can cost a routing request).
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: "/", disallow: "/api/" }, sitemap: `${SITE_URL}/sitemap.xml` };
}
