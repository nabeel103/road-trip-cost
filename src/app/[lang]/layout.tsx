import type { Metadata } from "next";
import { Bricolage_Grotesque, Figtree, Noto_Nastaliq_Urdu } from "next/font/google";
import { notFound } from "next/navigation";
import { DICTS } from "@/i18n/index.ts";
import { I18nProvider } from "@/i18n/I18n.tsx";
import { LOCALES, dirOf, isLocale } from "@/i18n/locales.ts";
import "../globals.css";

// Latin text uses these; Arabic letters fall through to the Urdu font (globals.css stacks).
// adjustFontFallback off: its Arial-based fallback has its own Arabic letters, so Urdu would never reach Nastaliq.
const bricolage = Bricolage_Grotesque({ variable: "--font-bricolage", subsets: ["latin"], adjustFontFallback: false });
const figtree = Figtree({ variable: "--font-figtree", subsets: ["latin"], adjustFontFallback: false });
// Nastaliq: the style Urdu readers expect. It needs tall lines; globals.css gives Urdu pages the room.
const urdu = Noto_Nastaliq_Urdu({ variable: "--font-urdu", subsets: ["arabic"] });

// /en and /ur are prerendered; any other first segment hits notFound() below.
export const generateStaticParams = () => LOCALES.map((lang) => ({ lang }));

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const { meta } = DICTS[lang];
  return { title: meta.title, description: meta.description, alternates: { languages: Object.fromEntries(LOCALES.map((l) => [l, `/${l}`])) } };
}

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return (
    <html lang={lang} dir={dirOf(lang)} className={`${bricolage.variable} ${figtree.variable} ${urdu.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <I18nProvider locale={lang}>{children}</I18nProvider>
      </body>
    </html>
  );
}
