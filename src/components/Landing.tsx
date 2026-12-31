"use client";
import { hasLocalData, hasPlace } from "@/lib/data.ts";
import { fromQuery, parseTripInput, type ErrorKey, type TripInput } from "@/lib/input.ts";
import { useLocale, useT } from "@/i18n/I18n.tsx";
import { Button, Icon, radioKeys } from "./ui";
import { Rich } from "./Rich";
import { PlaceList } from "./PlaceList";
import { roadLabel, routeLabel, tForQuery } from "./format";
import type { RoadOption } from "./useRouteShape";
import { useRecentTrips } from "./recent";

// road: the one picked (null until the server has answered), for the line under the places.
type FormProps = { trip: TripInput; update: (p: Partial<TripInput>) => void; start: () => void; road: RoadOption | null; pending: boolean; editing: boolean; problem?: ErrorKey };

export function LandingForm({ trip, update, start, road, pending, editing, problem }: FormProps) {
  const t = useT(), d = t.questions.drive;
  const ready = hasPlace(trip.from) && hasPlace(trip.to);
  const note = !ready ? t.landing.pickBoth : pending ? t.landing.finding
    : road?.km != null ? [roadLabel(t, road.road, null, road.by), t.landing.roadLine(t.km(road.km), t.duration(road.minutes!))].join(t.listSep)
      : editing ? t.landing.editHint : hasLocalData(trip.country) ? t.landing.nextHint : t.landing.nextHintOwn;

  return (
    <form className="flex flex-col gap-6" onSubmit={(e) => { e.preventDefault(); if (ready && !problem) start(); }}>
      <PlaceList trip={trip} update={update} />
      {ready && (
        <div className="grid grid-cols-2 gap-1 rounded-full bg-sunken p-1" role="radiogroup" aria-label={t.landing.journey} onKeyDown={radioKeys}>
          {(["return", "oneway"] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={trip.trip === k} tabIndex={trip.trip === k ? 0 : -1} onClick={() => update({ trip: k })}
              className="choice min-h-11 rounded-full border-[1.5px] border-transparent px-4 font-bold">{d[k]}</button>
          ))}
        </div>
      )}
      <div className="flex flex-col gap-3">
        <Button type="submit" size="lg" block disabled={!ready || !!problem}>{editing ? t.questions.update : t.landing.continue}</Button>
        {problem ? <span role="alert" className="text-sm font-semibold text-danger">{t.errors[problem]}</span> : <span className="text-sm text-muted" aria-live="polite"><Rich>{note}</Rich></span>}
      </div>
    </form>
  );
}

// Trips worked out before on this device: one tap reopens the estimate.
// open: works it out behind this page, so the estimate is the next thing seen. opening: the one on its way.
export function LandingExtras({ open, opening }: { open: (q: string) => void; opening: string | null }) {
  const t = useT();
  const recent = useRecentTrips(useLocale());
  // Rebuilt from the saved link, so the joining words ("to", "سے") are in this page's language.
  const recentLabel = (q: string) => { const p = parseTripInput(fromQuery(new URLSearchParams(q))); return p.ok ? routeLabel(t, p.input) : null; };
  if (!recent.length) return null;
  return (
    <section className="flex flex-col gap-1 border-t border-line pt-6">
      <h2 className="font-display text-xl font-extrabold tracking-tight m-0">{t.landing.recent}</h2>
      <div className="-mx-3 flex flex-col">
        {recent.map((r) => (
          <a key={r.q} href={`?${r.q}`} aria-busy={opening === r.q} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); open(r.q); }} className="relative flex overflow-hidden min-h-13 items-center justify-between gap-4 rounded-2xl px-3 py-2 text-ink no-underline transition hover:bg-brand-soft">
            <span className="min-w-0 font-semibold">{recentLabel(r.q) ?? r.label}</span>
            {opening === r.q && <span className="lane-x absolute inset-x-3 bottom-0 h-1" aria-hidden="true" />}
            {r.perPerson != null && <span className="flex-none text-sm text-muted tabular">{t.each(tForQuery(t, r.q).rs(r.perPerson))}</span>}
          </a>
        ))}
      </div>
    </section>
  );
}

// Under the first screen: what the site does and the questions people have before they trust a figure.
export function About() {
  const { about } = useT();
  return (
    <div className="relative z-10 bg-surface">
      <div className="mx-auto grid w-full max-w-[1280px] gap-14 px-5 py-16 sm:px-8 lg:grid-cols-2 lg:gap-20 lg:py-24">
        <section className="flex flex-col gap-8">
          <h2 className="font-display text-4xl font-extrabold tracking-tight m-0">{about.how}</h2>
          {/* Stops on one road, in the order they happen. */}
          <ol className="relative m-0 flex list-none flex-col gap-9 p-0 ps-14">
            <span className="absolute inset-y-1 start-0 w-8 rounded-xl bg-brand" aria-hidden="true"><span className="absolute inset-y-2 left-1/2 w-1 -translate-x-1/2 bg-[repeating-linear-gradient(180deg,var(--go)_0_14px,transparent_14px_28px)]" /></span>
            {about.steps.map(([title, body]) => (
              <li key={title} className="flex flex-col gap-1"><h3 className="m-0 text-xl font-bold">{title}</h3><p className="m-0 max-w-[48ch] text-muted"><Rich>{body}</Rich></p></li>
            ))}
          </ol>
        </section>
        <section className="flex flex-col gap-6">
          <h2 className="font-display text-4xl font-extrabold tracking-tight m-0">{about.faq}</h2>
          <div className="divide-y divide-line border-y border-line">
            {about.questions.map(([q, a]) => (
              <details key={q} className="group">
                <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-2 text-lg font-bold [&::-webkit-details-marker]:hidden">{q}<span className="transition group-open:rotate-180"><Icon name="down" /></span></summary>
                <p className="m-0 max-w-[62ch] pb-5 text-muted"><Rich>{a}</Rich></p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
