import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import TripApp from "@/components/TripApp";
import { DICTS } from "@/i18n/index.ts";
import { isLocale } from "@/i18n/locales.ts";
import { SITE_URL } from "@/lib/site.ts";

// A share link (/en?from=…&to=…) gets its own preview image with the trip's total, so the WhatsApp message shows the
// answer. Link-preview bots get this in the first HTML; the page itself stays a prerendered shell.
export async function generateMetadata({ params, searchParams }: PageProps<"/[lang]">): Promise<Metadata> {
  const [{ lang }, q] = await Promise.all([params, searchParams]);
  if (!isLocale(lang) || typeof q.from !== "string") return {};
  const query = new URLSearchParams(Object.entries(q).flatMap(([k, v]) => [v ?? []].flat().map((x) => [k, x]))).toString();
  const { meta, appName } = DICTS[lang];
  return {
    openGraph: { title: meta.title, description: meta.description, siteName: appName, locale: lang, type: "website", images: [{ url: `/api/og?${query}`, width: 1200, height: 630 }] },
  };
}

// Tells Next the request-time metadata above is intended (see generateMetadata "With Cache Components" in the docs).
async function Connection() { await connection(); return null; }

// What the site is and the questions it answers (the same ones the page shows), for search and answer engines.
function jsonLd(lang: keyof typeof DICTS) {
  const { appName, meta, about } = DICTS[lang], url = `${SITE_URL}/${lang}`;
  return JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebApplication", name: appName, description: meta.description, url, inLanguage: lang, applicationCategory: "TravelApplication", operatingSystem: "Any", offers: { "@type": "Offer", price: 0, priceCurrency: "PKR" } },
      { "@type": "FAQPage", url, inLanguage: lang, mainEntity: about.questions.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })) },
    ],
  }).replace(/</g, "\\u003c");
}

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  return (
    <>
      {isLocale(lang) && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(lang) }} />}
      <TripApp />
      <Suspense fallback={null}><Connection /></Suspense>
    </>
  );
}
