// Route page: /en/trip/lahore-to-murree. Opens the planner with the route filled in and says, in words search
// engines read, what the estimate covers, with today's fuel price and its date.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import TripApp from "@/components/TripApp";
import { cityPlace, dateLabel } from "@/components/format.ts";
import { POPULAR_TRIPS, parseRouteSlug, routeSlug } from "@/lib/data.ts";
import { DEFAULT_TRIP, toQuery } from "@/lib/input.ts";
import { getRefData } from "@/lib/refdata.ts";
import { DICTS } from "@/i18n/index.ts";
import { LOCALES, isLocale } from "@/i18n/locales.ts";

export const generateStaticParams = () => POPULAR_TRIPS.map((p) => ({ route: routeSlug(p.from, p.to) }));

const nightsFor = (ids: { from: string; to: string }) =>
  POPULAR_TRIPS.find((p) => p.from === ids.from && p.to === ids.to)?.nights ?? DEFAULT_TRIP.nights;

const resolve = async (params: PageProps<"/[lang]/trip/[route]">["params"]) => {
  const { lang, route } = await params;
  const ids = parseRouteSlug(route);
  if (!isLocale(lang) || !ids) return null;
  const t = DICTS[lang];
  return { lang, route, ids, t, from: cityPlace(t, ids.from)!, to: cityPlace(t, ids.to)! };
};

export async function generateMetadata({ params }: PageProps<"/[lang]/trip/[route]">): Promise<Metadata> {
  const r = await resolve(params);
  if (!r) return {};
  const { t, from, to, route, lang } = r;
  const title = t.seo.title(from.name, to.name), description = t.seo.description(from.name, to.name);
  // The preview shows the estimate with the usual answers (a family sedan, 4 people), as the planner starts.
  const og = toQuery({ ...DEFAULT_TRIP, from, to, stops: [], nights: nightsFor(r.ids) });
  return {
    title, description,
    alternates: { canonical: `/${lang}/trip/${route}`, languages: Object.fromEntries(LOCALES.map((l) => [l, `/${l}/trip/${route}`])) },
    openGraph: { title, description, siteName: t.appName, locale: lang, type: "website", images: [{ url: `/api/og?${og}`, width: 1200, height: 630 }] },
  };
}

export default async function RoutePage({ params }: PageProps<"/[lang]/trip/[route]">) {
  const r = await resolve(params);
  if (!r) notFound();
  const { t, lang, ids, from, to } = r;
  const nights = nightsFor(ids);
  const { fuel } = await getRefData();

  return (
    <TripApp initial={{ from, to, stops: [], nights }} title={t.seo.heading(from.name, to.name)}>
      <section className="relative bg-surface border-t border-line px-4 sm:px-8 py-10">
        <div className="mx-auto max-w-[760px] grid gap-4">
          <p className="m-0 text-[17px]">{t.seo.intro(from.name, to.name)}</p>
          <ul className="m-0 ps-5 text-muted">
            {fuel.map((f) => <li key={f.fuel}>{t.seo.fuelNow(t.fuels[f.fuel], t.rs(f.price), dateLabel(t, f.effectiveFrom))}</li>)}
          </ul>
          <h2 className="font-display text-xl font-semibold m-0">{t.seo.more}</h2>
          <ul className="m-0 p-0 list-none flex flex-wrap gap-2">
            {POPULAR_TRIPS.filter((p) => p.from !== ids.from || p.to !== ids.to).map((p) => (
              <li key={routeSlug(p.from, p.to)}>
                <Link href={`/${lang}/trip/${routeSlug(p.from, p.to)}`} className="inline-flex min-h-11 items-center rounded-xl border border-line bg-raised px-3 text-sm font-semibold text-brand no-underline hover:border-brand">
                  {t.seo.heading(cityPlace(t, p.from)!.name, cityPlace(t, p.to)!.name)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </TripApp>
  );
}
