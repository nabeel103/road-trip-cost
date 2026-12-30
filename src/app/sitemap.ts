import type { MetadataRoute } from "next";
import { LOCALES } from "@/i18n/locales.ts";
import { getRefData } from "@/lib/refdata.ts";
import { SITE_URL, languages } from "@/lib/site.ts";

// Every page in every language, with links between the language versions. lastModified only where we know it: the
// day the fuel price on the page changed.
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const fuelDay = (await getRefData()).fuel.map((f) => f.effectiveFrom).sort().at(-1);
  const pages: [string, string?][] = [["", fuelDay], ["/motorway-tolls", fuelDay], ["/petrol-price", fuelDay], ["/sources", fuelDay], ["/about"], ["/privacy"]];
  return pages.flatMap(([path, lastModified]) => LOCALES.map((lang) => ({
    url: `${SITE_URL}/${lang}${path}`,
    ...(lastModified && { lastModified }),
    alternates: { languages: languages(path) },
  })));
}
