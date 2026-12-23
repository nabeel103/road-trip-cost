"use client";
import { LIMITS, NO_PLACE, hasLocalData, hasPlace, type Place } from "@/lib/data.ts";
import { fromQuery, parseTripInput, type TripInput } from "@/lib/input.ts";
import { useLocale, useT } from "@/i18n/I18n.tsx";
import { Button, Icon, radioKeys } from "./ui";
import { PlaceInput } from "./PlaceInput";
import { roadLabel, routeLabel, tForQuery } from "./format";
import type { RoadOption } from "./useRouteShape";
import { useRecentTrips } from "./recent";

// The first screen: the question the site answers, and the two places it needs, with no screen before them.
// The roads between the places picked, with the distance and time the routing provider measured.
// The one picked here is the one the result opens on (same roads, same order).
function Roads({ options, pick, setPick }: { options: RoadOption[]; pick: number; setPick: (i: number) => void }) {
  const t = useT();
  const measured = options.filter((o) => o.km != null);
  if (!measured.length) return null;
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-semibold">{t.landing.roads}</span>
      <div className="flex flex-col gap-2" role="radiogroup" aria-label={t.landing.roads} onKeyDown={radioKeys}>
        {measured.map((o, i) => (
          <button key={i} type="button" role="radio" aria-checked={i === pick} tabIndex={i === pick ? 0 : -1} onClick={() => setPick(i)}
            className={`text-start rounded-xl border-[1.5px] px-4 py-2.5 flex flex-wrap justify-between gap-x-3 transition ${i === pick ? "border-brand bg-brand-soft" : "border-line-strong bg-raised hover:border-brand"}`}>
            <span className="font-semibold">{roadLabel(t, o.road, null)}</span>
            <span className="text-sm text-muted tabular">{t.landing.roadLine(t.km(o.km!), t.duration(o.minutes!))}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

type FormProps = { trip: TripInput; update: (p: Partial<TripInput>) => void; start: () => void; roads: RoadOption[]; pick: number; setPick: (i: number) => void; editing: boolean };

export function LandingForm({ trip, update, start, roads, pick, setPick, editing }: FormProps) {
  const t = useT();
  const setStop = (i: number, p: Place) => update({ stops: trip.stops.map((x, j) => (j === i ? p : x)) });
  const ready = hasPlace(trip.from) && hasPlace(trip.to);

  return (
    <div className="enter min-w-0 flex flex-col gap-4 sm:gap-6">
      <h1 className="font-display text-[38px] leading-[42px] sm:text-[54px] sm:leading-[56px] font-bold tracking-tight max-w-[14ch] m-0">{t.landing.title}</h1>
      <p className="text-[17px] text-muted max-w-[44ch] m-0">{t.landing.sub}</p>
      <form className="rounded-3xl bg-raised border border-line p-5 shadow-card flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); if (ready) start(); }}>
        <div className="flex flex-wrap gap-3">
          <PlaceInput label={t.landing.from} value={trip.from} onChange={(p) => update({ from: p })} />
          <PlaceInput label={t.landing.to} value={trip.to} onChange={(p) => update({ to: p })} />
        </div>
        {trip.stops.map((s, i) => (
          <div key={`${i}/${trip.stops.length}`} className="flex items-end gap-2">
            <PlaceInput label={t.landing.stop(i + 1)} value={s} onChange={(p) => setStop(i, p)} />
            <button type="button" className="size-13 rounded-xl grid place-items-center text-muted hover:bg-sunken" aria-label={t.landing.removeStop(i + 1)}
              onClick={() => update({ stops: trip.stops.filter((_, j) => j !== i) })}>
              <Icon name="close" />
            </button>
          </div>
        ))}
        {trip.stops.length < LIMITS.stops.max && (
          <button type="button" className="self-start text-sm font-semibold text-brand inline-flex items-center gap-1 min-h-11"
            onClick={() => update({ stops: [...trip.stops, NO_PLACE] })}>
            <Icon name="plus" size={16} /> {t.landing.addStop}
          </button>
        )}
        {ready && <Roads options={roads} pick={pick} setPick={setPick} />}
        <Button type="submit" size="lg" block disabled={!ready}>{editing ? t.questions.update : t.landing.continue}</Button>
        <span className="text-xs text-muted">{!ready ? t.landing.pickBoth : editing ? t.landing.editHint : hasLocalData(trip.country) ? t.landing.nextHint : t.landing.nextHintOwn}</span>
      </form>
    </div>
  );
}

// Trips worked out before on this device: one tap reopens the estimate.
export function LandingExtras() {
  const t = useT();
  const recent = useRecentTrips(useLocale());
  // Rebuilt from the saved link, so the joining words ("to", "سے") are in this page's language.
  const recentLabel = (q: string) => { const p = parseTripInput(fromQuery(new URLSearchParams(q))); return p.ok ? routeLabel(t, p.input) : null; };
  if (!recent.length) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-display text-2xl font-semibold m-0">{t.landing.recent}</h2>
      <div className="grid gap-3 grid-cols-[repeat(auto-fit,minmax(200px,1fr))]">
        {recent.map((r) => (
          <a key={r.q} href={`?${r.q}`} className="rounded-2xl border border-line bg-raised p-4 flex flex-col gap-1 no-underline text-ink hover:border-brand transition">
            <span className="font-semibold">{recentLabel(r.q) ?? r.label}</span>
            {r.perPerson != null && <span className="text-sm text-muted tabular">{t.each(tForQuery(t, r.q).rs(r.perPerson))}</span>}
          </a>
        ))}
      </div>
    </section>
  );
}
