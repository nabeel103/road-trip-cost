// A short guide to the site for AI assistants (llmstxt.org). Search engines do not need it.
import { DICTS } from "@/i18n/index.ts";
import { PAGE_WORDS } from "@/i18n/pages.ts";
import { plain } from "@/i18n/locales.ts";
import { SITE_URL } from "@/lib/site.ts";

export function GET() {
  const t = DICTS.en, w = PAGE_WORDS.en, link = (path: string, name: string, about: string) => `- [${name}](${SITE_URL}/en${path}): ${about}`;
  return new Response(`# ${t.appName}

> ${t.meta.description}

Every result is an estimate, not a quote. Fuel prices and tolls show their date and source. Pages are also in Urdu, under /ur.

## Pages

${[
  link("", "Trip cost calculator", plain(t.landing.sub)),
  link("/motorway-tolls", w.tolls.title, "Toll by car and wagon for each motorway, with petrol cost"),
  link("/petrol-price", w.fuel.title, "Petrol and diesel price, and the cost of 100 km in each car"),
  link("/sources", t.sources.title, plain(t.sources.intro)),
  link("/about", w.about.title, plain(w.about.intro)),
].join("\n")}
`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
