// Motorway toll rates, with the petrol each motorway takes. Same data as the calculator (refdata.ts).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdSlot } from "@/components/AdSlot";
import { dateLabel, named } from "@/components/format";
import { PageShell, Paragraph, PlanButton, Table, TextSection } from "@/components/PageShell";
import { DICTS } from "@/i18n/index.ts";
import { isLocale, type Locale } from "@/i18n/locales.ts";
import { PAGE_WORDS } from "@/i18n/pages.ts";
import { NO_RATE_ROADS, SEDAN, mainMotorway, motorwayCost, priceOf } from "@/lib/motorways.ts";
import { getRefData } from "@/lib/refdata.ts";
import { pageGraph, pageMetadata } from "@/lib/site.ts";

const PATH = "/motorway-tolls";

async function info(lang: Locale) {
  const t = DICTS[lang], w = PAGE_WORDS[lang].tolls, ref = await getRefData();
  const car = mainMotorway(ref).fares.car;
  return { ref, page: { title: w.metaTitle, description: w.metaDescription(car == null ? w.unknown : t.rs(car)), siteName: t.appName } };
}

export async function generateMetadata({ params }: PageProps<"/[lang]/motorway-tolls">): Promise<Metadata> {
  const { lang } = await params;
  return isLocale(lang) ? pageMetadata(lang, PATH, (await info(lang)).page) : {};
}

export default async function MotorwayTolls({ params }: PageProps<"/[lang]/motorway-tolls">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = DICTS[lang], w = PAGE_WORDS[lang].tolls, { ref, page } = await info(lang);
  const main = mainMotorway(ref), petrol = priceOf(ref, "petrol");
  const money = (n: number | null | undefined) => (n == null ? w.unknown : t.rs(n));
  const gt = ref.plazas.find((p) => p.road === "N-5" && !p.verifiedOn)?.fares.car;

  return (
    <PageShell lang={lang} path={PATH} title={w.title} graph={pageGraph(lang, PATH, page, petrol.effectiveFrom)}
      intro={w.answer({ road: named(t, main.name), km: t.km(main.lengthKm), car: money(main.fares.car), wagon: main.fares.wagon == null ? null : t.rs(main.fares.wagon) })}>
      <Table title={w.tableTitle} note={w.tableNote(t.vehicles[SEDAN.id].name, t.kmPerL(SEDAN.mileage), t.perLitre(t.rs(petrol.price)))}
        cols={[w.cols.road, w.cols.car, w.cols.wagon, w.cols.petrol, w.cols.total]}
        rows={ref.roads.map((r) => {
          const cost = motorwayCost(r, ref);
          return [`${named(t, r.name)} (${t.km(r.lengthKm)})`, money(r.fares.car), money(r.fares.wagon), t.rs(cost.fuel), money(cost.total)];
        })} />
      <AdSlot at="tolls" />
      <TextSection title={t.sources.link}>
        <Paragraph>{t.sources.motorwayBody}</Paragraph>
        <ul className="m-0 list-none p-0">
          {ref.roads.map((r) => (
            <li key={r.ref} className="flex min-h-11 flex-wrap items-center gap-x-3">
              <strong>{r.ref}</strong><span className="text-sm text-muted">{r.verifiedOn ? t.cost.verifiedOn(dateLabel(t, r.verifiedOn)) : t.cost.unverified}</span>
              {r.sourceUrl && <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-brand underline">{t.sources.open}<span className="sr-only"> {r.ref}</span></a>}
            </li>
          ))}
        </ul>
      </TextSection>
      {w.questions({ gtFare: gt == null ? null : t.rs(gt), missing: NO_RATE_ROADS.join(t.listSep) }).map(([q, a]) => <TextSection key={q} title={q}><Paragraph>{a}</Paragraph></TextSection>)}
      <PlanButton lang={lang} />
    </PageShell>
  );
}
