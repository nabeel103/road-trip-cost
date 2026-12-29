// Every figure the estimates use, with where it comes from. Built from the data the calculator itself reads
// (refdata.ts, data.ts), so this page cannot say something else than the prices do. Words: t.sources.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { DICTS } from "@/i18n/index.ts";
import { LANGUAGE_NAMES, LOCALES, isLocale } from "@/i18n/locales.ts";
import { DRIVER_PER_NIGHT, HILL_FUEL_FACTOR, HILL_PEAK_FACTOR, HIRE_PER_DAY, HOME_FOOD_PER_DAY, PARKING_PER_DAY, SEASONAL_PASSES, STYLES, VEHICLES, type StyleId } from "@/lib/data.ts";
import { FUEL_API_HOME } from "@/lib/fuel.ts";
import { WORLD_FUEL_HOME } from "@/lib/worldFuel.ts";
import { MOTORWAY_LENGTHS_URL, PLAZA_FARE_URL, getRefData } from "@/lib/refdata.ts";
import { alternates } from "@/lib/site.ts";
import { AdSlot } from "@/components/AdSlot";
import { dateLabel, named } from "@/components/format";
import { PILL, PLATE } from "@/components/styles";

export async function generateMetadata({ params }: PageProps<"/[lang]/sources">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const { sources: s, appName } = DICTS[lang];
  return {
    title: `${s.title} | ${appName}`,
    description: s.intro,
    alternates: alternates(lang, "/sources"),
  };
}

const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-brand underline">{children}</a>
);

const Section = ({ title, body, children }: { title: string; body: string; children?: ReactNode }) => (
  <section className="flex flex-col gap-3">
    <h2 className="font-display text-2xl font-extrabold tracking-tight m-0">{title}</h2>
    <p className="m-0 text-muted">{body}</p>
    {children && <ul className="m-0 list-none rounded-2xl border border-line bg-raised px-4 py-0 divide-y divide-line">{children}</ul>}
  </section>
);

function Row({ name, value, detail, href, link }: { name: string; value?: string; detail?: string; href?: string | null; link?: string }) {
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 py-3">
      <span className="font-semibold">{name}</span>
      {value && <span className="tabular font-medium">{value}</span>}
      {(detail || href) && (
        <span className="basis-full text-sm text-muted">{detail}{detail && href && " "}{href && <Out href={href}>{link}</Out>}</span>
      )}
    </li>
  );
}

export default async function Sources({ params }: PageProps<"/[lang]/sources">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const t = DICTS[lang], s = t.sources, stay = t.questions.stay;
  const { fuel, roads, plazas } = await getRefData();
  const checked = (on: string | null) => (on ? t.cost.verifiedOn(dateLabel(t, on)) : t.cost.unverified);
  const fares = (f: { car?: number; wagon?: number }) => [f.car != null && s.car(t.rs(f.car)), f.wagon != null ? s.wagon(t.rs(f.wagon)) : s.noWagon].filter(Boolean).join(t.listSep);
  const month = (m: number) => new Date(2026, m - 1, 1).toLocaleDateString(t.dateLocale, { month: "long" });
  const percent = (f: number) => `+${Math.round((f - 1) * 100)}%`;
  // Most plazas share the standard rate; the ones checked on their own are listed.
  const own = plazas.filter((p) => p.verifiedOn), standard = plazas.find((p) => !p.verifiedOn);

  return (
    <div className="min-h-screen flex flex-col">
      <header className="flex items-center gap-3 px-4 py-4 sm:px-8">
        <Link href={`/${lang}`} className={PLATE}>{t.appName}</Link>
        <nav aria-label={t.languageLabel} className="ms-auto flex gap-1">
          {LOCALES.filter((l) => l !== lang).map((l) => (
            <Link key={l} href={`/${l}/sources`} lang={l} className={PILL}>{LANGUAGE_NAMES[l]}</Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto flex w-full max-w-[760px] flex-1 flex-col gap-10 p-4 py-8 sm:p-8">
        <div className="flex flex-col gap-3">
          <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-balance m-0">{s.title}</h1>
          <p className="m-0 text-muted">{s.intro}</p>
        </div>

        <Section title={s.fuelTitle} body={s.fuelBody}>
          {fuel.map((f) => <Row key={f.fuel} name={t.fuels[f.fuel]} value={t.perLitre(t.rs(f.price))} detail={`${named(t, f.source)}${t.listSep}${dateLabel(t, f.effectiveFrom)}`} href={f.sourceUrl} link={s.open} />)}
          <Row name={s.fuelCredit} href={FUEL_API_HOME} link="OilPrices.pk" />
        </Section>

        <Section title={s.worldFuelTitle} body={s.worldFuelBody}>
          <Row name={s.worldFuelCredit} href={WORLD_FUEL_HOME} link="OpenVan.camp" />
        </Section>

        <Section title={s.motorwayTitle} body={s.motorwayBody}>
          {roads.map((r) => <Row key={r.ref} name={named(t, r.name)} value={fares(r.fares)} detail={`${t.km(r.lengthKm)}${t.listSep}${checked(r.verifiedOn)}`} href={r.sourceUrl} link={s.open} />)}
          <Row name={s.lengths} href={MOTORWAY_LENGTHS_URL} link="Wikipedia" />
          <Row name={s.missing} value="M-9, M-10, M-11, N-15" detail={s.missingBody} />
        </Section>

        <Section title={s.plazaTitle} body={s.plazaBody(plazas.length)}>
          {standard && <Row name={s.plazaStandard} value={fares(standard.fares)} detail={t.cost.unverified} href={PLAZA_FARE_URL} link={s.open} />}
          {own.map((p) => <Row key={p.id} name={`${named(t, p.name)} (${p.road})`} value={fares(p.fares)} detail={checked(p.verifiedOn)} href={p.sourceUrl} link={s.open} />)}
          <Row name={s.plazaPlaces} href="https://www.openstreetmap.org/copyright" link="OpenStreetMap" />
        </Section>

        <AdSlot at="sources" />

        <Section title={s.googleTitle} body={s.googleBody}>
          <Row name={s.places} detail="Google Places API, Geocoding API" href="https://developers.google.com/maps/documentation/places/web-service/overview" link={s.open} />
          <Row name={s.routes} detail="Google Routes API" href="https://developers.google.com/maps/documentation/routes" link={s.open} />
          <Row name={s.tollsAbroad} detail="Google Routes API" href="https://developers.google.com/maps/documentation/routes/calculate_toll_fees" link={s.open} />
          <Row name={s.hills} detail="Google Elevation API" href="https://developers.google.com/maps/documentation/elevation/overview" link={s.open} />
        </Section>

        <Section title={s.ownTitle} body={s.ownBody}>
          {(Object.keys(STYLES) as StyleId[]).map((k) => (
            <Row key={k} name={s.style(t.styles[k])} detail={[stay.roomNight(t.rs(STYLES[k].roomPerNight)), s.foodDay(t.rs(STYLES[k].foodPerPersonDay))].join(t.listSep)} />
          ))}
          <Row name={t.questions.eat.ways.home.name} detail={s.foodDay(t.rs(HOME_FOOD_PER_DAY))} />
          <Row name={s.hire} detail={VEHICLES.filter((v) => v.id !== "other").map((v) => `${t.vehicles[v.id].name} ${t.rs(HIRE_PER_DAY[v.id])}`).join(t.listSep)} />
          <Row name={s.driver} value={t.rs(DRIVER_PER_NIGHT)} />
          <Row name={s.parking} value={t.rs(PARKING_PER_DAY)} />
          <Row name={s.hillFuel} value={percent(HILL_FUEL_FACTOR)} />
          <Row name={s.hillHotel} value={percent(HILL_PEAK_FACTOR)} />
          {SEASONAL_PASSES.map((p) => <Row key={p.id} name={t.passes[p.id as keyof typeof t.passes]} value={s.openMonths(month(p.openMonths[0]), month(p.openMonths.at(-1)!))} />)}
        </Section>

        <Section title={s.vehicleTitle} body={s.vehicleBody}>
          {VEHICLES.filter((v) => v.id !== "other").map((v) => <Row key={v.id} name={t.vehicles[v.id].name} value={t.kmPerL(v.mileage)} />)}
          <Row name={s.models} href="https://www.pakwheels.com/" link="PakWheels" />
        </Section>

        <Section title={s.yoursTitle} body={s.yoursBody} />
        <Link href={`/${lang}`} className="self-start inline-flex min-h-11 items-center rounded-full bg-go px-6 font-bold text-ink no-underline transition hover:bg-go-strong">{s.back}</Link>
      </main>
    </div>
  );
}
