// Today's fuel prices and what 100 km costs in each car. Same data as the calculator (refdata.ts, data.ts).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdSlot } from "@/components/AdSlot";
import { dateLabel, named } from "@/components/format";
import { PageShell, Paragraph, PlanButton, Table, TextSection } from "@/components/PageShell";
import { DICTS } from "@/i18n/index.ts";
import { isLocale, type Locale } from "@/i18n/locales.ts";
import { PAGE_WORDS } from "@/i18n/pages.ts";
import { MODELS } from "@/lib/data.ts";
import { fuelRupees, priceOf } from "@/lib/motorways.ts";
import { getRefData } from "@/lib/refdata.ts";
import { pageGraph, pageMetadata } from "@/lib/site.ts";

const PATH = "/petrol-price";

async function info(lang: Locale) {
  const t = DICTS[lang], w = PAGE_WORDS[lang].fuel, ref = await getRefData();
  const petrol = priceOf(ref, "petrol"), diesel = priceOf(ref, "diesel");
  // To the paisa: t.rs rounds to whole rupees, and this page is about the exact price.
  const exact = (n: number) => t.perLitre(t.rs(0).replace("0", Number.isInteger(n) ? String(n) : n.toFixed(2)));
  const figures = [exact(petrol.price), exact(diesel.price), dateLabel(t, petrol.effectiveFrom)] as const;
  return { ref, petrol, figures, page: { title: w.metaTitle, description: w.metaDescription(...figures), siteName: t.appName } };
}

export async function generateMetadata({ params }: PageProps<"/[lang]/petrol-price">): Promise<Metadata> {
  const { lang } = await params;
  return isLocale(lang) ? pageMetadata(lang, PATH, (await info(lang)).page) : {};
}

export default async function PetrolPrice({ params }: PageProps<"/[lang]/petrol-price">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = DICTS[lang], w = PAGE_WORDS[lang].fuel, { ref, petrol, figures, page } = await info(lang);
  return (
    <PageShell lang={lang} path={PATH} title={w.title} intro={w.answer(...figures)} graph={pageGraph(lang, PATH, page, petrol.effectiveFrom)}>
      <Table title={w.tableTitle} note={w.tableNote} cols={[w.cols.car, w.cols.fuel, w.cols.average, w.cols.per100]}
        rows={MODELS.map((m) => [t.models[m.id], t.fuels[m.fuel], t.kmPerL(m.mileage), t.rs(fuelRupees(100, m.mileage, priceOf(ref, m.fuel).price))])} />
      <AdSlot at="fuel" />
      {w.questions.map(([q, a]) => <TextSection key={q} title={q}><Paragraph>{a}</Paragraph></TextSection>)}
      <TextSection title={t.sources.link}>
        <p className="m-0 text-muted">{named(t, petrol.source)}{t.listSep}{figures[2]}. <a href={petrol.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-brand underline">{t.sources.open}</a></p>
        <Paragraph>{t.sources.fuelCredit}</Paragraph>
      </TextSection>
      <PlanButton lang={lang} />
    </PageShell>
  );
}
