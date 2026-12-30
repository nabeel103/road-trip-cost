import { plain } from "@/i18n/locales.ts";
import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import TripApp from "@/components/TripApp";
import { DICTS } from "@/i18n/index.ts";
import { isLocale } from "@/i18n/locales.ts";
import { SITE_URL, pageMetadata } from "@/lib/site.ts";
import { DriveExample } from "@/components/DriveExample";
import { JsonLd } from "@/components/JsonLd";

// A share link (/en?from=…&to=…) gets its own preview image with the trip's total, so the WhatsApp message shows the
// answer. Link-preview bots get this in the first HTML; the page itself stays a prerendered shell.
export async function generateMetadata({ params, searchParams }: PageProps<"/[lang]">): Promise<Metadata> {
  const [{ lang }, q] = await Promise.all([params, searchParams]);
  if (!isLocale(lang) || typeof q.from !== "string") return {};
  const query = new URLSearchParams(Object.entries(q).flatMap(([k, v]) => [v ?? []].flat().map((x) => [k, x]))).toString();
  const { meta, appName } = DICTS[lang];
  return pageMetadata(lang, "", { ...meta, siteName: appName, image: `/api/og?${query}` });
}

// Tells Next the request-time metadata above is intended (see generateMetadata "With Cache Components" in the docs).
async function Connection() { await connection(); return null; }

// What the site is and the questions it answers (the same ones the page shows), for search and answer engines.
function graph(lang: keyof typeof DICTS) {
  const { appName, meta, about } = DICTS[lang], url = `${SITE_URL}/${lang}`, publisher = { "@id": `${SITE_URL}/#organization` };
  return [
      { "@type": "Organization", ...publisher, name: DICTS.en.appName, alternateName: DICTS.ur.appName, url: SITE_URL, logo: `${SITE_URL}/icon.svg` },
      { "@type": "WebSite", "@id": `${SITE_URL}/#website`, name: DICTS.en.appName, alternateName: DICTS.ur.appName, url: SITE_URL, inLanguage: Object.keys(DICTS), publisher },
      { "@type": "WebApplication", publisher, name: appName, description: meta.description, url, inLanguage: lang, applicationCategory: "TravelApplication", operatingSystem: "Any", offers: { "@type": "Offer", price: 0, priceCurrency: "PKR" } },
      { "@type": "FAQPage", url, inLanguage: lang, mainEntity: about.questions.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text: plain(text) } })) },
  ];
}

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  return (
    <>
      {isLocale(lang) && <JsonLd graph={graph(lang)} />}
      <TripApp>{isLocale(lang) && <DriveExample lang={lang} />}</TripApp>
      <Suspense fallback={null}><Connection /></Suspense>
    </>
  );
}
