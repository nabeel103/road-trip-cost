"use client";
// Composes the journey: landing → questions → calculating → result (or error). State lives in useTrip.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import RoadScene from "./RoadScene";
import { Button, Icon, Notice } from "./ui";
import { LandingExtras, LandingForm } from "./Landing";
import { Intro } from "./Intro";
import { Questions } from "./Questions";
import { Result } from "./Result";
import { routeLabel } from "./format";
import { useTrip, type Screen } from "./useTrip";
import type { ErrorKey, TripInput } from "@/lib/input.ts";
import { CurrencyProvider, useLocale, useT } from "@/i18n/I18n.tsx";
import { currencyOf, sceneryOf } from "@/lib/data.ts";
import { LANGUAGE_NAMES, LOCALES } from "@/i18n/locales.ts";

// How far through the journey the toy car is on each screen (0 = start, 1 = destination). null = drive freely.
function sceneTarget(screen: Screen, step: number): number | null {
  if (screen === "questions") return 0.22 + step * 0.2;
  return ({ intro: null, landing: null, calc: 0.88, result: 0.985, error: 0.5 } as const)[screen];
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
  return (
    <div>
      <div className="w-full flex flex-col gap-4">
        <Notice tone="danger" title={t.error.title}>
          <ul className="m-0 ps-4">{errors.map((e) => <li key={e}>{t.errors[e] ?? t.errors.unknown}</li>)}</ul>
        </Notice>
        <div className="flex gap-2">
          {/* A broken share link has nothing to retry: only planning again helps. */}
          {!errors.includes("badLink") && <Button onClick={retry}>{t.error.retry}</Button>}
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

// initial/title/children: a route page (app/[lang]/trip) opens on the planner with its route, names it in the
// heading, and adds its own text above the footer.
export default function TripApp({ initial, title, children }: { initial?: Partial<TripInput>; title?: string; children?: ReactNode }) {
  const t = useTrip(initial);
  const d = useT(), locale = useLocale();
  const landing = t.screen === "landing";
  // Every screen but the result: the road drives behind, the screen's content sits on the right.
  // The result has its own route map; the toy road would be a second picture of the same thing.
  const stage = t.screen !== "result";

  return (
    // Money on every screen is in the currency of the trip's country.
    <CurrencyProvider currency={currencyOf(t.trip.country)}>
    <div className="min-h-screen flex flex-col">
      <header className="relative z-10 h-16 flex items-center px-4 sm:px-8 border-b border-line bg-raised">
        <Link href={`/${locale}`} onClick={t.intro} className="font-display text-xl font-bold text-ink no-underline">{d.appName}</Link>
        <LanguageSwitch />
      </header>

      {stage && (
        <section className="relative isolate flex flex-1 min-h-[640px] overflow-hidden">
          {/* Pinned to the window, not the page: adding a stop or changing screen changes the page's height,
              and resizing the 3D picture would blank it for a frame and zoom it (a flicker). */}
          <div className="fixed inset-0 -z-10">
            <RoadScene target={sceneTarget(t.screen, t.step)} wide vehicle={t.trip.vehicle} scenery={sceneryOf(t.trip.to)}
              places={[t.trip.from, ...t.trip.stops, t.trip.to].map((p) => p.name)} />
          </div>
          {/* Keeps the content readable over the moving road: from the right on wide screens, from the bottom on phones. */}
          <div className="fixed inset-0 -z-10 bg-gradient-to-t from-surface from-45% via-surface/85 to-surface/0 lg:bg-gradient-to-l lg:rtl:bg-gradient-to-r lg:from-surface/95 lg:from-40% lg:via-surface/70 lg:via-50% lg:to-surface/0 lg:to-62%" />
          <main className="mx-auto flex w-full max-w-[1180px] flex-1 justify-end p-4 pt-48 sm:p-8 sm:pt-56 lg:pt-8">
            <div key={t.screen} className="flex w-full max-w-[540px] flex-col justify-end gap-8 lg:justify-center">
              {t.screen === "intro" && <Intro begin={t.begin} />}
              {landing && <LandingForm trip={t.trip} update={t.update} start={() => t.start()} startPopular={t.start} title={title} />}
              {t.screen === "questions" && <Questions step={t.step} trip={t.trip} update={t.update} next={t.next} back={t.back} skip={t.calculate} />}
              {t.screen === "calc" && <Calculating trip={t.trip} />}
              {t.screen === "error" && <TripError errors={t.errors} retry={t.calculate} home={t.home} />}
              {landing && <LandingExtras />}
            </div>
          </main>
        </section>
      )}

      {t.screen === "result" && t.plan && t.option && (
        <main className="w-full max-w-[1180px] mx-auto p-4 sm:p-8 flex flex-1">
          <Result plan={t.plan} option={t.option} pick={t.pick} setPick={t.setPick} trip={t.trip} edit={t.edit} editAnswers={t.editAnswers} />
        </main>
      )}

      {children}
      <footer className="relative bg-surface border-t border-line px-4 sm:px-8 py-4 text-xs text-muted">
        {d.footer.before}<a href="https://www.openstreetmap.org/copyright" className="underline" target="_blank" rel="noopener">{d.footer.osm}</a>{d.footer.after}
      </footer>
    </div>
    </CurrencyProvider>
  );
}
