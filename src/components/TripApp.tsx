"use client";
// Composes the journey: landing → questions → calculating → result (or error). State lives in useTrip.
import { Rich } from "./Rich";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import RoadScene from "./RoadScene";
import { useRouteShape } from "./useRouteShape";
import { LiveMap } from "./LiveMap";
import { MAPS_KEY, useMapsBroken } from "./maps";
import type { Shot } from "./scene";
import { PILL, PLATE } from "./styles";
import { Button, Icon, Notice } from "./ui";
import { About, LandingExtras, LandingForm } from "./Landing";
import { Questions, allAnswered, useFuelPrices } from "./Questions";
import { Result } from "./Result";
import { AdSlot } from "./AdSlot";
import { routeLabel } from "./format";
import { useTrip, type Screen } from "./useTrip";
import type { ErrorKey, TripInput } from "@/lib/input.ts";
import { CurrencyProvider, useLocale, useT } from "@/i18n/I18n.tsx";
import { LIMITS, currencyOf, hasPlace, sceneryOf } from "@/lib/data.ts";
import { LANGUAGE_NAMES, LOCALES, type Locale } from "@/i18n/locales.ts";

// How far through the journey the car is on each screen (0 = start, 1 = destination). null = not started.
// Calculating stops just short of the destination sign, so it is in view.
function sceneTarget(screen: Screen, step: number): number | null {
  if (screen === "questions") return 0.22 + step * 0.16;
  return ({ landing: null, opening: null, calc: 0.95, result: 1, error: 0.5 } as const)[screen];
}

// Each screen has its own camera: low at sunrise, beside the car, its showroom side for the vehicle question, high over
// the land for the stay, and a chase into the evening while the estimate is worked out.
const sceneShot = (screen: Screen, step: number): Shot =>
  screen === "questions" ? (["ride", "show", "ride", "high", "ride"] as const)[step] : ({ landing: "open", opening: "open", calc: "chase", result: "chase", error: "ride" } as const)[screen];

const CALC_STEP_MS = 650;

// Each step shows a spinner, then a tick: the wait reads as progress (Hooked: anticipation before the reward).
function Calculating({ trip }: { trip: TripInput }) {
  const t = useT();
  const steps = [t.calc.road(routeLabel(t, trip)), t.calc.tolls, t.calc.stay(trip.travellers, trip.stay === "hotel" && trip.nights > 0, trip.meals !== "none" || trip.food != null)];
  const [done, setDone] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setTimeout(() => setDone(steps.length), 0); return; }
    const id = setInterval(() => setDone((n) => Math.min(n + 1, steps.length)), CALC_STEP_MS);
    return () => clearInterval(id);
  }, [steps.length]);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-[32px] leading-9 font-extrabold tracking-tight text-balance m-0">{t.calc.title}</h1>
      <div className="relative">
        {/* A strip of road beside the steps, its middle line running until they are done. */}
        <span className="absolute inset-y-0 start-0 w-12 rounded-2xl bg-brand" aria-hidden="true"><span className="lane absolute inset-y-2 left-1/2 w-1 -translate-x-1/2" /></span>
        <ol className="relative m-0 flex list-none flex-col p-0" aria-live="polite">
          {steps.map((c, i) => (
            <li key={c} className="flex min-h-20 items-center gap-5">
              <span className="grid w-12 flex-none place-items-center" aria-hidden="true">
                <span className={`grid size-8 place-items-center rounded-full transition-all duration-300 ${i < done ? "bg-go text-ink" : i === done ? "scale-110 bg-raised text-brand" : "scale-75 bg-raised/50"}`}>
                  {i < done && <Icon name="check" />}
                </span>
              </span>
              <span className={`text-lg transition-colors ${i <= done ? "font-bold" : "text-muted"}`}>{c}</span>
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
function LanguageSwitch({ carry }: { carry: (to: Locale) => void }) {
  const t = useT(), locale = useLocale(), router = useRouter();
  return (
    <nav aria-label={t.languageLabel} className="ms-auto flex gap-2">
      {LOCALES.filter((l) => l !== locale).map((l) => (
        <a key={l} href={`/${l}`} lang={l} className={PILL}
          onClick={(e) => { e.preventDefault(); carry(l); router.push(`/${l}${location.search}`); }}>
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

// The headline, written stroke by stroke (globals.css). Arabic letters join, so those words are written whole.
function Written({ children }: { children: string }) {
  const words = children.split(" ").map((w) => (/\p{Script=Arabic}/u.test(w) ? [w] : [...w]));
  const total = words.flat().length;
  return words.map((parts, i) => (
    <Fragment key={i}>
      {i > 0 && " "}
      <span className="inline-block">
        {parts.map((c, k) => <span key={k} className="written" style={{ "--n": words.slice(0, i).flat().length + k, "--step": `${1.9 / total}s` } as CSSProperties}>{c}</span>)}
      </span>
    </Fragment>
  ));
}

// children: more of the first screen's page, made on the server (the worked example).
export default function TripApp({ children }: { children?: ReactNode }) {
  const t = useTrip();
  useTopOfScreen(t.screen, t.step);
  const d = useT(), locale = useLocale();
  const landing = t.screen === "landing";
  const prices = useFuelPrices(t.editing ? t.trip.country : null), answered = t.editing && allAnswered(t.trip, prices);
  // The page's HTML is the first screen; for a link it stays hidden until React has the link's own (layout.tsx).
  useEffect(() => { if (t.screen !== "landing" || !new URLSearchParams(location.search).has("from")) delete document.documentElement.dataset.opening; }, [t.screen]);
  // Every screen but the result: the road (or the map) fills the window, the screen's content sits in one panel, at the
  // side on wide screens and rising from the bottom on phones. The result has its own map and starts with the answer.
  const stage = t.screen !== "result" && t.screen !== "opening";
  // The scene follows the real route, with the plains, hills, cities and motorways it really has.
  const shape = useRouteShape(t.trip, stage);
  const end = shape?.places.at(-1) ?? [t.trip.from].find(hasPlace);
  const scenery = end ? sceneryOf(end) : "temperate";
  const road = shape?.options[t.pick] ?? shape?.options[0];
  const sceneRoute = useMemo(() => (shape && !shape.pending && road ? { line: road.line, at: road.at, names: shape.places.map((p) => p.name), land: road.land } : null), [shape, road]);
  const routes = useMemo(() => shape?.options.filter((o) => o.km != null).map((o) => o.line) ?? [], [shape]);
  // The planner shows the real map once there is a trip to show (and a browser key for Google Maps); the toy
  // road drives behind every other screen.
  const mapsBroken = useMapsBroken();
  const mapped = landing && !!MAPS_KEY && !mapsBroken && !!shape;
  const edit = { add: t.addStop, move: t.movePlace, canAdd: t.trip.stops.filter(hasPlace).length < LIMITS.stops.max };

  return (
    // Money on every screen is in the currency of the trip's country.
    <CurrencyProvider currency={currencyOf(t.trip.country)}>
    <div className="group relative min-h-svh flex flex-col">
      <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center gap-3 p-4 sm:px-8 sm:py-5">
        <Link href={`/${locale}`} onClick={t.top} className={PLATE}>{d.appName}</Link>
        <LanguageSwitch carry={t.carry} />
      </header>

      {stage && (
        <section className="relative isolate flex min-h-svh flex-1 overflow-clip">
          {/* Pinned to the window, not the page: a taller question must not resize the picture (it would blank for a
              frame). It reaches a little under the panel's round corners. */}
          <div className={`fixed inset-x-0 top-0 -z-10 ${landing ? "h-[53svh]" : "h-[39svh]"} lg:bottom-0 lg:h-auto lg:end-[calc(var(--panel)-40px)]`}>
            {mapped && shape
              ? <div className="appear h-full w-full"><LiveMap busy={shape.pending} places={shape.places} routes={routes} pick={t.pick} onPick={t.setPick} edit={edit} label={routeLabel(d, t.trip)} /></div>
              : <RoadScene target={sceneTarget(t.screen, t.step)} shot={sceneShot(t.screen, t.step)} vehicle={t.trip.vehicle} scenery={scenery} route={sceneRoute} />}
          </div>
          {/* Clicks pass through the empty part of the page to the map behind; only the panel takes them. */}
          <main className="pointer-events-none flex w-full flex-1 flex-col lg:flex-row">
            <div className={`flex-none px-5 pt-20 sm:px-8 lg:h-auto lg:flex-1 lg:px-12 lg:pt-28 ${landing ? "h-[48svh]" : "h-[34svh]"}`}>
              {landing && (
                <div className={mapped ? "sr-only" : "flex max-w-[620px] flex-col gap-3 lg:gap-5"}>
                  <h1 aria-label={d.landing.title} className="headline m-0 font-hand text-[clamp(2.25rem,9.5vw,3.25rem)] leading-[1.05] font-bold text-balance lg:text-[clamp(3.5rem,5.4vw,5.75rem)]"><Written>{d.landing.title}</Written></h1>
                  <p className="m-0 max-w-[36ch] font-semibold lg:text-xl"><Rich>{d.landing.sub}</Rich></p>
                  <p className="stamp m-0 flex items-center gap-3 self-start rounded-xl bg-go px-4 py-1 text-sm font-bold lg:gap-4 lg:px-5 lg:text-xl"><strong className="font-hand text-3xl leading-tight font-bold lg:text-5xl">{d.landing.free}</strong>{d.landing.freeSub}</p>
                </div>
              )}
            </div>
            <div className="panel-in pointer-events-auto flex w-full flex-1 flex-col rounded-t-[32px] bg-raised px-5 pt-7 shadow-[0_0_60px_rgb(6_43_54/0.25)] sm:px-10 lg:w-(--panel) lg:flex-none lg:rounded-none lg:rounded-s-[40px] lg:pt-24">
              <div className={`mx-auto flex w-full max-w-[600px] flex-1 flex-col ${landing ? "gap-8 pb-10 lg:justify-center" : t.screen === "questions" ? "" : "pb-10 lg:justify-center"}`}>
                {landing && <LandingForm key={t.resets} trip={t.trip} update={t.update} start={() => t.start(answered)} editing={answered} problem={shape?.problem} pending={!!shape?.pending} road={road ?? null} />}
                {t.screen === "questions" && <Questions km={road?.km ?? null} step={t.step} trip={t.trip} update={t.update} next={t.next} back={t.back} skip={t.calculate} editing={t.editing} />}
                {t.screen === "calc" && <Calculating trip={t.trip} />}
                {t.screen === "error" && <h1 className="sr-only">{t.errors.includes("badLink") ? d.error.badLinkTitle : d.error.title}</h1>}
                {t.screen === "error" && <TripError errors={t.errors} retry={t.calculate} home={t.home} />}
                {landing && <LandingExtras open={t.openRecent} opening={t.opening} />}
              </div>
            </div>
          </main>
        </section>
      )}

      {/* Just under the first screen, clear of the form's buttons. */}
      {landing && <div className="relative z-10 bg-surface"><div className="mx-auto w-full max-w-[1280px] px-5 pt-12 empty:hidden sm:px-8"><AdSlot at="home" /></div></div>}
      {landing && <About />}
      {landing && children}

      {/* A shared link on its way to its estimate: the colour the estimate opens on, nothing to look at and lose. */}
      {t.screen === "opening" && (
        <main className="on-petrol flex flex-1 flex-col items-center justify-center gap-5 bg-brand" role="status">
          <span className="lane-x h-1.5 w-40 rounded-full" aria-hidden="true" />
          <h1 className="m-0 text-xl font-bold">{d.landing.loading}</h1>
        </main>
      )}

      {t.screen === "result" && t.plan && t.option && (
        <main className="flex w-full flex-1 flex-col">
          <Result plan={t.plan} option={t.option} pick={t.pick} setPick={t.setPick} trip={t.trip} edit={t.edit} editRoute={t.editRoute} editAnswer={t.editAnswer} />
        </main>
      )}

      {(landing || t.screen === "result") && <footer className="relative z-10 bg-surface border-t border-line px-5 sm:px-8 pt-5 pb-5 group-has-[[data-sticky-total]]:pb-24 text-xs leading-relaxed text-muted">
        {d.footer.before}<a href="https://www.openstreetmap.org/copyright" className="underline" target="_blank" rel="noopener">{d.footer.osm}</a>{d.footer.after}{" "}
        <a href={`/${locale}/sources`} target="_blank" className="inline-flex min-h-11 items-center font-semibold text-brand underline">{d.sources.link}</a>{" "}
        <a href={`/${locale}/privacy`} target="_blank" className="ms-4 inline-flex min-h-11 items-center font-semibold text-brand underline">{d.privacy}</a>
      </footer>}
    </div>
    </CurrencyProvider>
  );
}
