import type { MetadataRoute } from "next";
import { POPULAR_TRIPS, routeSlug } from "@/lib/data.ts";
import { LOCALES } from "@/i18n/locales.ts";
import { SITE_URL } from "@/lib/site.ts";

// The home page and each popular route page, in every language, with links between the language versions.
export default function sitemap(): MetadataRoute.Sitemap {
  const paths = ["", ...POPULAR_TRIPS.map((p) => `/trip/${routeSlug(p.from, p.to)}`)];
  return paths.flatMap((path) =>
    LOCALES.map((lang) => ({
      url: `${SITE_URL}/${lang}${path}`,
      alternates: { languages: Object.fromEntries(LOCALES.map((l) => [l, `${SITE_URL}/${l}${path}`])) },
    })),
  );
}
