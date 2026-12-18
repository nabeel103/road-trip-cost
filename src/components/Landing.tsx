"use client";
import { CITIES, LIMITS, POPULAR_TRIPS, kmBetween, type Place } from "@/lib/data.ts";
import { fromQuery, parseTripInput, type TripInput } from "@/lib/input.ts";
import { useT } from "@/i18n/I18n.tsx";
import { Button, Icon } from "./ui";
import { PlaceInput } from "./PlaceInput";
import { cityPlace, localizeTrip, routeLabel, shortName, tForQuery } from "./format";
import { useRecentTrips } from "./recent";

// Re-mount a search box when its place changes from outside (popular trip, share link).
const placeKey = (p: Place) => `${p.lat},${p.lng},${p.name}`; // name too: it changes with the language

export function LandingForm({ trip, update, start, startPopular, title }: {
  trip: TripInput; update: (p: Partial<TripInput>) => void; start: () => void; startPopular: (p: Partial<TripInput>) => void;
  title?: string; // a route page names its route here
}) {
  const t = useT();
  // A new stop starts as the first listed city away from the trip's ends; the user then searches.
  const suggestStop = () => CITIES.find((c) => [trip.from, trip.to, ...trip.stops].every((p) => kmBetween(c, p) > 5))!;
  const setStop = (i: number, p: Place) => update({ stops: trip.stops.map((x, j) => (j === i ? p : x)) });

  return (
    <div className="enter min-w-0 flex flex-col gap-6">
      <h1 className="font-display text-[40px] leading-[44px] sm:text-[58px] sm:leading-[60px] font-bold tracking-tight max-w-[12ch] m-0">{title ?? t.landing.title}</h1>
      <p className="text-[17px] text-muted max-w-[44ch] m-0">{t.landing.sub}</p>
      <form className="rounded-3xl bg-raised border border-line p-5 shadow-card flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); start(); }}>
        <div className="flex flex-wrap gap-3">
          <PlaceInput key={placeKey(trip.from)} label={t.landing.from} value={trip.from} onChange={(p) => update({ from: p })} />
          <PlaceInput key={placeKey(trip.to)} label={t.landing.to} value={trip.to} onChange={(p) => update({ to: p })} />
        </div>
        {trip.stops.map((s, i) => (
          <div key={`${i}-${placeKey(s)}`} className="flex items-end gap-2">
            <PlaceInput label={t.landing.stop(i + 1)} value={s} onChange={(p) => setStop(i, p)} />
            <button type="button" className="size-13 rounded-xl grid place-items-center text-muted hover:bg-sunken" aria-label={t.landing.removeStop(i + 1)}
              onClick={() => update({ stops: trip.stops.filter((_, j) => j !== i) })}>
              <Icon name="close" />
            </button>
          </div>
        ))}
        {trip.stops.length < LIMITS.stops.max && (
          <button type="button" className="self-start text-sm font-semibold text-brand inline-flex items-center gap-1 min-h-11"
            onClick={() => update({ stops: [...trip.stops, cityPlace(t, suggestStop().id)!] })}>
            <Icon name="plus" size={16} /> {t.landing.addStop}
          </button>
        )}
        <Button type="submit" size="lg" block>{t.landing.continue}</Button>
        <span className="text-xs text-muted">{t.landing.nextHint}</span>
      </form>
      {/* One tap from here to the questions: the easiest possible start. */}
      <div className="flex flex-col gap-2">
        <span className="text-sm font-semibold">{t.landing.popular}</span>
        <div className="flex flex-wrap gap-2">
          {POPULAR_TRIPS.map((p) => {
            const from = cityPlace(t, p.from)!, to = cityPlace(t, p.to)!;
            return (
              <button key={p.from + p.to} onClick={() => startPopular({ from, to, nights: p.nights, stops: [] })}
                className="min-h-11 rounded-full border-[1.5px] border-line-strong bg-raised px-4 text-sm font-semibold hover:border-brand transition"
                title={t.landing.popularTitle(t.nightsLabel(p.nights))}>
                {[from, to].map((c) => shortName(c.name)).join(t.routeJoin)}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// Trips worked out before on this device: one tap reopens the estimate.
export function LandingExtras() {
  const t = useT();
  const recent = useRecentTrips();
  // Rebuilt from the saved link, so a trip saved on the English page reads in Urdu here too.
  const recentLabel = (q: string) => { const p = parseTripInput(fromQuery(new URLSearchParams(q))); return p.ok ? routeLabel(t, localizeTrip(t, p.input)) : null; };
  if (!recent.length) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-display text-2xl font-semibold m-0">{t.landing.recent}</h2>
      <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(200px,1fr))]">
        {recent.map((r) => (
          <a key={r.q} href={`?${r.q}`} className="rounded-2xl border border-line bg-raised p-4 flex flex-col gap-1 no-underline text-ink hover:border-brand transition">
            <span className="font-semibold">{recentLabel(r.q) ?? r.label}</span>
            <span className="text-sm text-muted tabular">{t.each(tForQuery(t, r.q).rs(r.perPerson))}</span>
          </a>
        ))}
      </div>
    </section>
  );
}
