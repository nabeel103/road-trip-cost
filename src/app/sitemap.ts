import type { MetadataRoute } from "next";
import { LOCALES } from "@/i18n/locales.ts";
import { SITE_URL, languages } from "@/lib/site.ts";

// Every page in every language, with links between the language versions.
export default function sitemap(): MetadataRoute.Sitemap {
  return ["", "/sources", "/privacy"].flatMap((path) => LOCALES.map((lang) => ({
    url: `${SITE_URL}/${lang}${path}`,
    alternates: { languages: languages(path) },
  })));
}
