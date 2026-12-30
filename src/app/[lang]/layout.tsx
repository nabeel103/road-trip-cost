import type { Metadata, Viewport } from "next";
import { Noto_Nastaliq_Urdu, Oleo_Script, Overpass } from "next/font/google";
import { notFound } from "next/navigation";
import Script from "next/script";
import { DICTS } from "@/i18n/index.ts";
import { OpeningScript } from "@/components/OpeningScript";
import { I18nProvider } from "@/i18n/I18n.tsx";
import { LOCALES, dirOf, isLocale } from "@/i18n/locales.ts";
import { ADSENSE_CLIENT } from "@/lib/ads.ts";
import { SITE_URL, pageMetadata } from "@/lib/site.ts";
import "../globals.css";

// Latin text uses these; Arabic letters fall through to the Urdu font (globals.css stacks).
// Two sets: English pages keep the size-matched Arial fallback (no layout jump while fonts load). Urdu pages turn it
// off, because that Arial fallback has its own Arabic letters and Urdu text would never reach Nastaliq.
// (next/font needs each loader call assigned to its own module-level const.)
// Overpass: drawn from the lettering of highway signs.
const overpassEn = Overpass({ variable: "--font-overpass", subsets: ["latin"] });
const overpassUr = Overpass({ variable: "--font-overpass", subsets: ["latin"], adjustFontFallback: false });
// Brush lettering, as a sign painter does it: the first screen's headline and "Free", nowhere else.
// English pages only: Nastaliq is already handwriting.
const brush = Oleo_Script({ variable: "--font-brush", subsets: ["latin"], weight: "700" });
const latin = { en: overpassEn, ur: overpassUr };
// Nastaliq: the style Urdu readers expect. It needs tall lines; globals.css gives Urdu pages the room.
const urdu = Noto_Nastaliq_Urdu({ variable: "--font-urdu", subsets: ["arabic"] });

const PLAUSIBLE_DOMAIN = process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN;

export const viewport: Viewport = { themeColor: "#0c4a5b" };

// /en and /ur are prerendered; any other first segment hits notFound() below.
export const generateStaticParams = () => LOCALES.map((lang) => ({ lang }));

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const { meta, appName } = DICTS[lang];
  return {
    metadataBase: new URL(SITE_URL),
    ...pageMetadata(lang, "", { ...meta, siteName: appName }),
    // Proves to Google and Bing whose site this is, for their webmaster tools.
    verification: { google: process.env.GOOGLE_SITE_VERIFICATION, ...(process.env.BING_SITE_VERIFICATION && { other: { "msvalidate.01": process.env.BING_SITE_VERIFICATION } }) },
    // Shows AdSense whose site this is, without loading its script (AdSlot.tsx does that, late).
    ...(ADSENSE_CLIENT && { other: { "google-adsense-account": ADSENSE_CLIENT } }),
  };
}

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return (
    <html lang={lang} dir={dirOf(lang)} suppressHydrationWarning className={`${latin[lang].variable} ${urdu.variable} ${lang === "en" ? brush.variable : ""} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <OpeningScript />
        <I18nProvider locale={lang}>{children}</I18nProvider>
        {/* Cookieless analytics, only when configured (components/track.ts sends the events). */}
        {PLAUSIBLE_DOMAIN && <Script defer data-domain={PLAUSIBLE_DOMAIN} src="https://plausible.io/js/script.js" strategy="afterInteractive" />}
      </body>
    </html>
  );
}
