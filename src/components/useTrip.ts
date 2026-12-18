"use client";
// Trip state machine: screens, answers, the API call and URL sync. Readable without the UI.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_TRIP, fromQuery, parseTripInput, toQuery, type ErrorKey, type TripInput } from "@/lib/input.ts";
import { repriceTrip } from "@/lib/cost.ts";
import { hasLocalData } from "@/lib/data.ts";
import { LOCAL_FIELDS, type TripPlan } from "@/lib/trip.ts";
import { useT } from "@/i18n/I18n.tsx";
import { cityPlace, localizeTrip, routeLabel } from "./format";
import { saveRecent } from "./recent";
import { track } from "./track";

export type Screen = "intro" | "landing" | "questions" | "calc" | "result" | "error";
export const QUESTIONS = 3;
const CALC_MIN_MS = 1600; // long enough to read the "working it out" checklist

const isLocal = (patch: Partial<TripInput>) => Object.keys(patch).every((k) => (LOCAL_FIELDS as readonly string[]).includes(k));
// Safari throws if history is replaced more than 100 times in 10 s, so sliders save only on release.
const saveToUrl = (t: TripInput) => history.replaceState(null, "", `?${toQuery(t)}`);

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// The start sets the trip's country (currency, and whether we hold prices there). Prices typed for another
// country are in the wrong currency, so they are cleared, and hire is kept only where we know its rates.
function withPatch(x: TripInput, patch: Partial<TripInput>): TripInput {
  const next = { ...x, ...patch };
  const cc = patch.from?.cc;
  if (!cc || cc === x.country) return next;
  return { ...next, country: cc, fuelPrice: null, roomRate: null, food: null, hire: next.hire && hasLocalData(cc) };
}

// initial: a route page opens on the planner with its route filled in.
export function useTrip(initial?: Partial<TripInput>) {
  const t = useT();
  const [screen, setScreen] = useState<Screen>(initial ? "landing" : "intro");
  const [step, setStep] = useState(0);
  // The default start and destination, named in the visitor's language.
  const [trip, setTrip] = useState<TripInput>(() => ({ ...DEFAULT_TRIP, from: cityPlace(t, "lahore")!, to: cityPlace(t, "murree")!, ...initial }));
  const [plan, setPlan] = useState<TripPlan | null>(null);
  const [pick, setPick] = useState(0);
  const [errors, setErrors] = useState<ErrorKey[]>([]);
  const request = useRef(0); // only the latest request may update the screen

  const update = useCallback((patch: Partial<TripInput>) => setTrip((x) => withPatch(x, patch)), []);

  const calculate = useCallback(async (input: TripInput, quiet = false) => {
    const id = ++request.current;
    if (!quiet) setScreen("calc");
    const minWait = quiet || reducedMotion() ? 0 : CALC_MIN_MS;
    const started = Date.now();
    const show = (fn: () => void) => { if (id === request.current) fn(); };
    try {
      const res = await fetch("/api/trip", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
      const data = await res.json();
      await new Promise((r) => setTimeout(r, Math.max(0, minWait - (Date.now() - started))));
      show(() => {
        if (!res.ok) { setErrors(data.errors ?? ["unknown"]); setScreen("error"); track("Trip failed", { error: (data.errors ?? ["unknown"])[0] }); return; }
        setPlan(data);
        if (!quiet) setPick(0);
        setScreen("result");
        if (!quiet) track("Trip worked out", { vehicle: data.input.vehicle, trip: data.input.trip, travellers: data.input.travellers });
        saveToUrl(data.input);
        saveRecent({ q: toQuery(data.input), label: routeLabel(t, data.input), perPerson: data.options[0].result.perPerson });
      });
    } catch {
      show(() => { setErrors(["network"]); setScreen("error"); });
    }
  }, [t]);

  // A share link opens straight on the result.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (!q.has("from")) return;
    const parsed = parseTripInput(fromQuery(q));
    /* eslint-disable react-hooks/set-state-in-effect -- reading the URL once on first load */
    if (!parsed.ok) {
      // Say so, with what was wrong, instead of quietly showing the intro.
      setErrors(["badLink", ...parsed.errors]);
      setScreen("error");
      return;
    }
    const trip = localizeTrip(t, parsed.input); // city names in this page's language
    setTrip(trip);
    /* eslint-enable react-hooks/set-state-in-effect */
    calculate(trip);
  }, [calculate, t]);

  // City names in the current language: switching language keeps this state, so names typed or loaded in the
  // other language would otherwise stay (Urdu "لاہور" on the English planner).
  const shown = useMemo(() => localizeTrip(t, trip), [t, trip]);

  return {
    screen, step, trip: shown, plan, pick, errors,
    option: plan?.options[pick] ?? plan?.options[0],
    update,
    setPick,
    calculate: () => calculate(shown),
    // Edits on the result screen. Price-only changes (fuel average, hotel price…) re-price instantly
    // in the browser with the same pure maths as the server; anything else asks the server quietly.
    edit: (patch: Partial<TripInput>, { save = true } = {}) => {
      const next = withPatch(shown, patch);
      setTrip(next);
      if (!isLocal(patch) || !plan) { calculate(next, true); return; }
      setPlan({ ...plan, input: next, options: plan.options.map((o) => ({ ...o, result: repriceTrip(next, o.result, o.tolls) })) });
      if (save) saveToUrl(next);
    },
    start: (patch: Partial<TripInput> = {}) => { update(patch); setStep(0); setScreen("questions"); },
    next: () => (step < QUESTIONS - 1 ? setStep(step + 1) : calculate(shown)),
    back: () => (step === 0 ? setScreen("landing") : setStep(step - 1)),
    editAnswers: () => { setStep(0); setScreen("questions"); },
    home: () => setScreen("landing"),
    intro: () => setScreen("intro"),
    // From the intro: plan a trip to the destination the headline was showing (changeable on the planner).
    begin: (destinationId: string) => { const to = cityPlace(t, destinationId); if (to) update({ to, stops: [] }); setScreen("landing"); },
  };
}
