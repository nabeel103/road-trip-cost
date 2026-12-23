"use client";
// Composes the journey: landing → questions → calculating → result (or error). State lives in useTrip.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import RoadScene from "./RoadScene";
import { useRouteShape } from "./useRouteShape";
import { LiveMap } from "./LiveMap";
import { MAPS_KEY, useMapsBroken } from "./maps";
import { Button, Icon, Notice } from "./ui";
import { LandingExtras, LandingForm } from "./Landing";
import { Questions, allAnswered } from "./Questions";
import { Result } from "./Result";
import { routeLabel } from "./format";
import { useTrip, type Screen } from "./useTrip";
import type { ErrorKey, TripInput } from "@/lib/input.ts";
import { CurrencyProvider, useLocale, useT } from "@/i18n/I18n.tsx";
import { LIMITS, currencyOf, hasPlace, sceneryOf } from "@/lib/data.ts";
import { LANGUAGE_NAMES, LOCALES } from "@/i18n/locales.ts";

// How far through the journey the toy car is on each screen (0 = start, 1 = destination). null = not started.
// Calculating stops just short of the destination sign, so it is in view.
function sceneTarget(screen: Screen, step: number): number | null {
  if (screen === "questions") return 0.22 + step * 0.2;
  return ({ landing: null, calc: 0.95, result: 1, error: 0.5 } as const)[screen];
}

const CALC_STEP_MS = 450;

// Each step shows a spinner, then a tick: the wait reads as progress (Hooked: anticipation before the reward).
function Calculating({ trip }: { trip: TripInput }) {
  const t = useT();
  const steps = [t.calc.road(routeLabel(t, trip)), t.calc.tolls, t.calc.stay(trip.travellers)];
  const [done, setDone] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setTimeout(() => setDone(steps.length), 0); return; }
    const id = setInterval(() => setDone((n) => Math.min(n + 1, steps.length)), CALC_STEP_MS);
    return () => clearInterval(id);
  }, [steps.length]);
  return (
    <div>
      <div className="w-full flex flex-col gap-3">
        <h2 className="font-display text-2xl font-semibold m-0">{t.calc.title}</h2>
        <ol className="m-0 p-0 list-none flex flex-col gap-3" aria-live="polite">
          {steps.map((c, i) => (
            <li key={c} className={`flex items-center gap-3 rounded-xl border bg-raised px-4 py-3 transition ${i < done ? "border-brand" : "border-line"}`}>
              <span className="grid size-6 place-items-center text-brand" aria-hidden="true">
                {i < done ? <Icon name="check" /> : <span className={`size-4 rounded-full border-2 border-brand border-t-transparent ${i === done ? "animate-spin" : "opacity-30"}`} />}
              </span>
              <span className={i <= done ? "" : "text-muted"}>{c}</span>
              <span className="sr-only">{i < done ? t.calc.done : ""}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function TripError({ errors, retry, home }: { errors: ErrorKey[]; retry: () => void; home: () => void }) {
  const t = useT();
  // A broken share link has nothing to retry, and which parts are broken is no help: only a new trip is.
  if (errors.includes("badLink")) {
    return (
      <div className="flex flex-col items-start gap-4">
        <Notice tone="danger" title={t.error.badLinkTitle}>{t.errors.badLink}</Notice>
        <Button onClick={home}>{t.error.newTrip}</Button>
      </div>
    );
  }
  return (
    <div>
      <div className="w-full flex flex-col gap-4">
        <Notice tone="danger" title={t.error.title}>
          <ul className="m-0 ps-4">{errors.map((e) => <li key={e}>{t.errors[e] ?? t.errors.unknown}</li>)}</ul>
        </Notice>
        <div className="flex gap-2">
          {!errors.includes("noRoute") && <Button onClick={retry}>{t.error.retry}</Button>}
          <Button variant="secondary" onClick={home}>{t.error.change}</Button>
        </div>
      </div>
    </div>
  );
}

// Links to the same trip in each other language (the query carries the trip, so it comes along).
function LanguageSwitch() {
  const t = useT(), locale = useLocale(), router = useRouter();
  return (
    <nav aria-label={t.languageLabel} className="ms-auto flex gap-1">
      {LOCALES.filter((l) => l !== locale).map((l) => (
        <a key={l} href={`/${l}`} lang={l} className="min-h-11 inline-flex items-center rounded-xl px-3 text-sm font-semibold text-brand hover:bg-brand-soft no-underline"
          onClick={(e) => { e.preventDefault(); router.push(`/${l}${location.search}`); }}>
          {LANGUAGE_NAMES[l]}
        </a>
      ))}
    </nav>
  );
}

// A new screen starts at its top, with its heading focused, so nobody lands halfway down the next question and
// screen readers read it out. Not on the first load.
function useTopOfScreen(screen: Screen, step: number) {
  const key = `${screen}:${step}`, last = useRef(key);
  useEffect(() => {
    if (last.current === key) return;
    last.current = key;
    window.scrollTo(0, 0);
    const heading = document.querySelector<HTMLElement>("main :is(h1, h2)");
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
  }, [key]);
}

export default function TripApp() {
  const t = useTrip();
  useTopOfScreen(t.screen, t.step);
  const d = useT(), locale = useLocale();
  const landing = t.screen === "landing";
  // Every screen but the result: the road drives behind, the screen's content sits on the right.
  // The result has its own route map; the toy road would be a second picture of the same thing.
  const stage = t.screen !== "result";
  // The scene follows the real route, and looks like where it ends (mountains when Google's elevation says so).
  const shape = useRouteShape(t.trip);
  const end = shape?.places.at(-1) ?? [t.trip.from].find(hasPlace);
  const scenery = end ? sceneryOf(end, shape?.hills.at(-1) ?? false) : "temperate";
  const road = shape?.options[t.pick] ?? shape?.options[0];
  const sceneRoute = useMemo(() => (shape && road ? { line: road.line, at: road.at, names: shape.places.map((p) => p.name) } : null), [shape, road]);
  const routes = useMemo(() => shape?.options.map((o) => o.line) ?? [], [shape]);
  // The planner shows the real map once there is a trip to show (and a browser key for Google Maps); the toy
  // road drives behind every other screen.
  const mapsBroken = useMapsBroken();
  const mapped = landing && !!MAPS_KEY && !mapsBroken && !!shape;
  const edit = { add: t.addStop, move: t.movePlace, canAdd: t.trip.stops.filter(hasPlace).length < LIMITS.stops.max };

  return (
    // Money on every screen is in the currency of the trip's country.
    <CurrencyProvider currency={currencyOf(t.trip.country)}>
    <div className="min-h-screen flex flex-col">
      <header className="relative z-10 h-16 flex items-center px-4 sm:px-8 border-b border-line bg-raised">
        <Link href={`/${locale}`} onClick={t.top} className="font-display text-xl font-bold text-ink no-underline">{d.appName}</Link>
        <LanguageSwitch />
      </header>

      {stage && (
        <section className="relative isolate flex flex-1 min-h-[640px] overflow-hidden">
          {/* Pinned to the window, not the page: adding a stop or changing screen changes the page's height,
              and resizing the 3D picture would blank it for a frame and zoom it (a flicker). */}
          {mapped && shape ? (
            // Beside the form on wide screens (up to the form's edge), above it on phones.
            <div className="fixed inset-x-0 top-16 -z-10 h-44 sm:h-52 lg:bottom-0 lg:h-auto lg:end-[max(588px,calc(50%-10px))]">
              <LiveMap places={shape.places} routes={routes} pick={t.pick} onPick={t.setPick} edit={edit} label={routeLabel(d, t.trip)} />
            </div>
          ) : (
            <>
              <div className="fixed inset-0 -z-10">
                <RoadScene target={sceneTarget(t.screen, t.step)} wide vehicle={t.trip.vehicle} scenery={scenery} route={sceneRoute} />
              </div>
              {/* Keeps the content readable over the moving road: from the right on wide screens, from the bottom on phones. */}
              <div className="fixed inset-0 -z-10 bg-gradient-to-t from-surface from-45% via-surface/90 via-72% to-surface/0 lg:bg-gradient-to-l lg:rtl:bg-gradient-to-r lg:from-surface/95 lg:from-40% lg:via-surface/70 lg:via-50% lg:to-surface/0 lg:to-62%" />
            </>
          )}
          {/* Clicks pass through the empty part of the page to the map behind; only the content takes them. */}
          <main className="pointer-events-none mx-auto flex w-full max-w-[1180px] flex-1 justify-end p-4 pt-48 sm:p-8 sm:pt-56 lg:pt-8">
            <div key={t.screen} className="flex w-full max-w-[540px] flex-col justify-end gap-8 lg:justify-center [&>*]:pointer-events-auto">
              {landing && <LandingForm trip={t.trip} update={t.update} start={() => t.start(t.editing && allAnswered(t.trip))} editing={t.editing && allAnswered(t.trip)} roads={shape?.options ?? []} pick={t.pick} setPick={t.setPick} />}
              {t.screen === "questions" && <Questions step={t.step} trip={t.trip} update={t.update} next={t.next} back={t.back} skip={t.calculate} editing={t.editing} />}
              {t.screen === "calc" && <Calculating trip={t.trip} />}
              {t.screen === "error" && <TripError errors={t.errors} retry={t.calculate} home={t.home} />}
              {landing && <LandingExtras />}
            </div>
          </main>
        </section>
      )}

      {t.screen === "result" && t.plan && t.option && (
        <main className="w-full max-w-[1180px] mx-auto p-4 sm:p-8 flex flex-1">
          <Result plan={t.plan} option={t.option} pick={t.pick} setPick={t.setPick} trip={t.trip} edit={t.edit} editRoute={t.editRoute} editAnswer={t.editAnswer} />
        </main>
      )}

      <footer className="relative bg-surface border-t border-line px-4 sm:px-8 py-4 text-xs text-muted">
        {d.footer.before}<a href="https://www.openstreetmap.org/copyright" className="underline" target="_blank" rel="noopener">{d.footer.osm}</a>{d.footer.after}{" "}
        <a href={`/${locale}/sources`} target="_blank" className="inline-flex min-h-11 items-center font-semibold text-brand underline">{d.sources.link}</a>
      </footer>
    </div>
    </CurrencyProvider>
  );
}
