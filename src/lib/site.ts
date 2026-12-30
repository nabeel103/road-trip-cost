import type { Metadata } from "next";
import { LOCALES, type Locale } from "../i18n/locales.ts";

// The site's public address, for absolute links in share previews, the sitemap and canonical URLs.
// NEXT_PUBLIC_SITE_URL, else Vercel's production domain, else local development.
const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? (vercel ? `https://${vercel}` : "http://localhost:3000");

// A page's address in each language, for search engines. "/" sends a visitor to their own language, so it is the default.
export const languages = (path = "") => ({ ...Object.fromEntries(LOCALES.map((l) => [l, `${SITE_URL}/${l}${path}`])), "x-default": path ? `${SITE_URL}/en${path}` : `${SITE_URL}/` });
export const alternates = (lang: string, path = "") => ({ canonical: `${SITE_URL}/${lang}${path}`, languages: languages(path) });

const OG_LOCALE: Record<Locale, string> = { en: "en_US", ur: "ur_PK" };
type PageInfo = { title: string; description: string; siteName: string; image?: string };

// A page's title, description, addresses and share preview, all saying the same thing.
export function pageMetadata(lang: Locale, path: string, { title, description, siteName, image = "/api/og" }: PageInfo): Metadata {
  return {
    title,
    description,
    alternates: alternates(lang, path),
    openGraph: { title, description, siteName, url: `${SITE_URL}/${lang}${path}`, locale: OG_LOCALE[lang], type: "website", images: [{ url: image, width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

// Structured data for a page under the home page: what it is, when its figures last changed, and where it sits.
export const pageGraph = (lang: Locale, path: string, { title, description, siteName }: PageInfo, dateModified?: string) => [
  { "@type": "WebPage", "@id": `${SITE_URL}/${lang}${path}`, url: `${SITE_URL}/${lang}${path}`, name: title, description, inLanguage: lang, isPartOf: { "@id": `${SITE_URL}/#website` }, publisher: { "@id": `${SITE_URL}/#organization` }, ...(dateModified && { dateModified }) },
  { "@type": "BreadcrumbList", itemListElement: [
    { "@type": "ListItem", position: 1, name: siteName, item: `${SITE_URL}/${lang}` },
    { "@type": "ListItem", position: 2, name: title, item: `${SITE_URL}/${lang}${path}` },
  ] },
];
