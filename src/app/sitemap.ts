import type { MetadataRoute } from "next";
import { LOCALES } from "@/i18n/locales.ts";
import { SITE_URL } from "@/lib/site.ts";

// The home page and the sources page in every language, with links between the language versions.
export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/sources"].flatMap((path) => LOCALES.map((lang) => ({
    url: `${SITE_URL}/${lang}${path}`,
    alternates: { languages: Object.fromEntries(LOCALES.map((l) => [l, `${SITE_URL}/${l}${path}`])) },
  })));
}
