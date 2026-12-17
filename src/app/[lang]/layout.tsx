import type { Metadata } from "next";
import { Bricolage_Grotesque, Figtree, Noto_Nastaliq_Urdu } from "next/font/google";
import { notFound } from "next/navigation";
import Script from "next/script";
import { DICTS } from "@/i18n/index.ts";
import { I18nProvider } from "@/i18n/I18n.tsx";
import { LOCALES, dirOf, isLocale } from "@/i18n/locales.ts";
import { SITE_URL } from "@/lib/site.ts";
import "../globals.css";

// Latin text uses these; Arabic letters fall through to the Urdu font (globals.css stacks).
// Two sets: English pages keep the size-matched Arial fallback (no layout jump while fonts load). Urdu pages turn it
// off, because that Arial fallback has its own Arabic letters and Urdu text would never reach Nastaliq.
// (next/font needs each loader call assigned to its own module-level const.)
const bricolageEn = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"] });
const figtreeEn = Figtree({ variable: "--font-figtree", subsets: ["latin"] });
const bricolageUr = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"], adjustFontFallback: false });
const figtreeUr = Figtree({ variable: "--font-figtree", subsets: ["latin"], adjustFontFallback: false });
const latin = { en: [bricolageEn, figtreeEn], ur: [bricolageUr, figtreeUr] };
// Nastaliq: the style Urdu readers expect. It needs tall lines; globals.css gives Urdu pages the room.
const urdu = Noto_Nastaliq_Urdu({ variable: "--font-urdu", subsets: ["arabic"] });

const PLAUSIBLE_DOMAIN = process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN;

// /en and /ur are prerendered; any other first segment hits notFound() below.
export const generateStaticParams = () => LOCALES.map((lang) => ({ lang }));

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const { meta, appName } = DICTS[lang];
  return {
    metadataBase: new URL(SITE_URL),
    title: meta.title,
    description: meta.description,
    alternates: { canonical: `/${lang}`, languages: Object.fromEntries(LOCALES.map((l) => [l, `/${l}`])) },
    openGraph: { title: meta.title, description: meta.description, siteName: appName, locale: lang, type: "website", images: [{ url: "/api/og", width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image" },
  };
}

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return (
    <html lang={lang} dir={dirOf(lang)} className={`${latin[lang].map((f) => f.variable).join(" ")} ${urdu.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <I18nProvider locale={lang}>{children}</I18nProvider>
        {/* Cookieless analytics, only when configured (components/track.ts sends the events). */}
        {PLAUSIBLE_DOMAIN && <Script defer data-domain={PLAUSIBLE_DOMAIN} src="https://plausible.io/js/script.js" strategy="afterInteractive" />}
      </body>
    </html>
  );
}
