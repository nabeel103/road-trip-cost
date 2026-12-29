import { LOCALES } from "../i18n/locales.ts";

// The site's public address, for absolute links in share previews, the sitemap and canonical URLs.
// NEXT_PUBLIC_SITE_URL, else Vercel's production domain, else local development.
const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? (vercel ? `https://${vercel}` : "http://localhost:3000");

// A page's address in each language, for search engines. "/" sends a visitor to their own language, so it is the default.
export const languages = (path = "") => ({ ...Object.fromEntries(LOCALES.map((l) => [l, `${SITE_URL}/${l}${path}`])), "x-default": path ? `${SITE_URL}/en${path}` : `${SITE_URL}/` });
export const alternates = (lang: string, path = "") => ({ canonical: `${SITE_URL}/${lang}${path}`, languages: languages(path) });
