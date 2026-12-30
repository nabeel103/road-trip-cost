// What the site is and how far to trust it. The contact line shows once NEXT_PUBLIC_CONTACT_EMAIL is set.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageShell, Paragraph, PlanButton, TextSection } from "@/components/PageShell";
import { DICTS } from "@/i18n/index.ts";
import { isLocale, type Locale } from "@/i18n/locales.ts";
import { PAGE_WORDS } from "@/i18n/pages.ts";
import { pageGraph, pageMetadata } from "@/lib/site.ts";

const PATH = "/about", EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
const info = (lang: Locale) => ({ title: PAGE_WORDS[lang].about.metaTitle, description: PAGE_WORDS[lang].about.metaDescription, siteName: DICTS[lang].appName });

export async function generateMetadata({ params }: PageProps<"/[lang]/about">): Promise<Metadata> {
  const { lang } = await params;
  return isLocale(lang) ? pageMetadata(lang, PATH, info(lang)) : {};
}

export default async function About({ params }: PageProps<"/[lang]/about">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const w = PAGE_WORDS[lang].about;
  return (
    <PageShell lang={lang} path={PATH} title={w.title} intro={w.intro} graph={pageGraph(lang, PATH, info(lang))}>
      {w.sections.map(([title, body]) => <TextSection key={title} title={title}><Paragraph>{body}</Paragraph></TextSection>)}
      {EMAIL && <TextSection title={w.contact}><p className="m-0 text-muted">{w.contactBody} <a href={`mailto:${EMAIL}`} className="text-brand underline" dir="ltr">{EMAIL}</a></p></TextSection>}
      <PlanButton lang={lang} />
    </PageShell>
  );
}
