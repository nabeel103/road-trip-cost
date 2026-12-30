import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site.ts";

// Pages are open to search engines; the API is not (each call can cost a routing request), except the share preview
// image: sites that obey this file must be able to load it.
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", allow: ["/", "/api/og"], disallow: "/api/" }, sitemap: `${SITE_URL}/sitemap.xml` };
}
