import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import TripApp from "@/components/TripApp";
import { DICTS } from "@/i18n/index.ts";
import { isLocale } from "@/i18n/locales.ts";

// A share link (/en?from=…&to=…) gets its own preview image with the trip's total, so the WhatsApp message shows the
// answer. Link-preview bots get this in the first HTML; the page itself stays a prerendered shell.
export async function generateMetadata({ params, searchParams }: PageProps<"/[lang]">): Promise<Metadata> {
  const [{ lang }, q] = await Promise.all([params, searchParams]);
  if (!isLocale(lang) || typeof q.from !== "string") return {};
  const query = new URLSearchParams(Object.entries(q).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : []))).toString();
  const { meta, appName } = DICTS[lang];
  return {
    openGraph: { title: meta.title, description: meta.description, siteName: appName, locale: lang, type: "website", images: [{ url: `/api/og?${query}`, width: 1200, height: 630 }] },
  };
}

// Tells Next the request-time metadata above is intended (see generateMetadata "With Cache Components" in the docs).
async function Connection() { await connection(); return null; }

export default function Home() {
  return (
    <>
      <TripApp />
      <Suspense fallback={null}><Connection /></Suspense>
    </>
  );
}
