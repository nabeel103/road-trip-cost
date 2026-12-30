"use client";
// Trip state machine: screens, answers, the API call and URL sync. Readable without the UI.
import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_TRIP, fromQuery, parseTripInput, toQuery, type ErrorKey, type TripInput } from "@/lib/input.ts";
import { repriceTrip } from "@/lib/cost.ts";
import { hasPlace, type Place } from "@/lib/data.ts";
import { LOCAL_FIELDS, pickedRoad, shareQuery, stopIndexFor, tripStops, type TripPlan } from "@/lib/trip.ts";
import { useLocale, useT } from "@/i18n/I18n.tsx";
import type { Locale } from "@/i18n/locales.ts";
import { routeLabel } from "./format";
import { checkPlaces, withCountry } from "./placeNames";
import { saveRecent } from "./recent";
import { track } from "./track";

export type Screen = "landing" | "opening" | "questions" | "calc" | "result" | "error";
// editing: opened from a result to change it, so the answers are the traveller's own.
type View = { screen: Screen; step: number; editing: boolean };
const START: View = { screen: "landing", step: 0, editing: false };
export const QUESTIONS = 5;
const CALC_MIN_MS = 2300; // long enough for the "working it out" steps to tick off, and the drive into the evening

const isLocal = (patch: Partial<TripInput>) => Object.keys(patch).every((k) => (LOCAL_FIELDS as readonly string[]).includes(k));
// Each screen is a browser history entry, so the phone's Back button goes back one screen, not off the site.
// Next adds its own keys to the state we pass (never copy those in: it would then ignore the new address).
const viewInHistory = () => (history.state as { view?: View } | null)?.view;
function record(view: View, url: string, replace: boolean) {
  carried = null;
  // Leaving an error replaces it: Back should not return to a failed attempt.
  if (replace || viewInHistory()?.screen === "error") history.replaceState({ view }, "", url);
  else history.pushState({ view }, "", url);
}

// Trips priced in this visit, by their link: going back to one, or to the other language, asks nothing again.
const priced = new Map<string, TripPlan>();

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// The start sets the trip's country (currency, and whether we hold prices there). Prices typed for another
// country are in the wrong currency, so they are cleared.
function withPatch(x: TripInput, patch: Partial<TripInput>): TripInput {
  const next = { ...x, ...patch };
  // A price typed for one fuel says nothing about another.
  if (next.fuel !== x.fuel && !("fuelPrice" in patch)) next.fuelPrice = null;
  if (next.fuel !== "petrol") Object.assign(next, { octane: 0, octanePrice: null });
  const cc = patch.from?.cc;
  if (!cc || cc === x.country) return next;
  return { ...next, country: cc, fuelPrice: null, octane: 0, octanePrice: null, roomRate: null, food: null, rent: null };
}

// A trip not worked out yet is in no link: the language switch leaves it here for the page in that language. Kept
// until that page moves on, as an effect may run twice, and Next keeps the page left behind alive, with its old answers.
let carried: { to: Locale; view: View; trip: TripInput } | null = null;

export function useTrip() {
  const t = useT(), locale = useLocale();
  const [view, setView] = useState<View>(START);
  const [trip, setTrip] = useState<TripInput>(DEFAULT_TRIP);
  const [plan, setPlan] = useState<TripPlan | null>(null);
  const [pick, setPickState] = useState(0);
  const [errors, setErrors] = useState<ErrorKey[]>([]);
  const request = useRef(0); // only the latest request may update the screen
  const picked = useRef(0); // pick, for code that runs after a wait
  const [opening, setOpening] = useState<string | null>(null); // the recent trip being opened, its page still the first screen
  const [resets, setResets] = useState(0); // empties the search boxes too
  const savedAs = useRef<string | null>(null); // the link this trip is saved under in recent trips
  const seen = useRef(new Set<string>()); // funnel events are counted once a visit
  const once = useCallback((event: string) => { if (!seen.current.has(event)) { seen.current.add(event); track(event); } }, []);

  const setPick = useCallback((i: number) => { picked.current = i; setPickState(i); }, []);
  const go = useCallback((next: View, { url = "", replace = false } = {}) => {
    request.current++; // a trip still being worked out must not pull the visitor back
    record(next, url || location.href, replace);
    setOpening(null);
    setView(next);
  }, []);
  // The address and the recent trips always hold the trip as shown, road included.
  // Safari throws if history is replaced more than 100 times in 10 s, so sliders save only on release.
  const save = useCallback((p: TripPlan, i: number) => {
    const q = shareQuery(p, i);
    priced.set(toQuery(p.input), p);
    saveRecent({ q, label: routeLabel(t, p.input), perPerson: p.options[i].result.perPerson, lang: locale }, savedAs.current);
    savedAs.current = q;
    return `?${q}`;
  }, [t, locale]);

  // A change of places is a new set of roads: the road picked goes back to the first (the fastest).
  const update = useCallback((patch: Partial<TripInput>) => {
    if ("from" in patch || "to" in patch || "stops" in patch) { setPick(0); savedAs.current = null; }
    setTrip((x) => withPatch(x, patch));
    // The start sets the currency and prices. A stop from a link, moved to the start, has no country yet: look it up.
    const { from } = patch;
    if (from && hasPlace(from) && !from.cc) withCountry(from, locale).then((p) => setTrip((x) => (x.from === from ? withPatch(x, { from: p }) : x)));
  }, [setPick, locale]);

  // replace: this result belongs to the history entry already open (a share link, Back), not a new one.
  const calculate = useCallback(async (input: TripInput, { quiet = false, replace = quiet, road }: { quiet?: boolean; replace?: boolean; road?: string | null } = {}) => {
    const id = ++request.current;
    if (!quiet) setView((v) => ({ ...v, screen: "calc" }));
    const minWait = quiet || reducedMotion() ? 0 : CALC_MIN_MS;
    const started = Date.now();
    const show = (fn: () => void) => { if (id === request.current) fn(); };
    try {
      const res = await fetch("/api/trip", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
      const data = await res.json();
      await new Promise((r) => setTimeout(r, Math.max(0, minWait - (Date.now() - started))));
      show(() => {
        if (!res.ok) { setErrors(data.errors ?? ["unknown"]); go({ ...START, screen: "error" }, { replace }); track("Trip failed", { error: (data.errors ?? ["unknown"])[0] }); return; }
        setPlan(data);
        // The link's road, or the one picked on the planner if it is still there.
        const i = road !== undefined ? pickedRoad(data.options, road) : picked.current < data.options.length ? picked.current : 0;
        setPick(i);
        go({ ...START, screen: "result" }, { url: save(data, i), replace });
        if (!quiet) track("Trip worked out", { vehicle: data.input.vehicle, trip: data.input.trip, travellers: data.input.travellers });
      });
    } catch {
      show(() => { setErrors(["network"]); go({ ...START, screen: "error" }, { replace }); });
    }
  }, [go, save, setPick]);

  // Shows the trip in the address: a share link, a recent trip, or Back to a result.
  // stay: the page shown stays up until the estimate is there.
  const openLink = useCallback(async (stay = false) => {
    const q = new URLSearchParams(location.search);
    const raw = fromQuery(q);
    let parsed = parseTripInput(raw);
    if (!parsed.ok && parsed.errors.join() === "rent") {
      // An older link with a hired car: everything but the rent is there, so ask for that.
      parsed = parseTripInput({ ...raw, hire: "", rental: "" });
      if (parsed.ok) {
        request.current++;
        setTrip({ ...parsed.input, rental: true });
        go({ screen: "questions", step: 1, editing: true }, { replace: true });
        return;
      }
    }
    if (!parsed.ok) { setOpening(null); setErrors(["badLink"]); setView({ ...START, screen: "error" }); return; }
    savedAs.current = q.toString();
    const id = ++request.current, shown = priced.get(toQuery(parsed.input));
    if (shown) {
      const i = pickedRoad(shown.options, q.get("road"));
      setTrip(shown.input);
      setPlan(shown);
      setPick(i);
      setOpening(null);
      setView({ ...START, screen: "result" });
      // The names in this page's language follow when they are known.
      try {
        const { trip: input } = await checkPlaces(shown.input, locale, true);
        if (id !== request.current || toQuery(input) === toQuery(shown.input)) return;
        const named = { ...shown, input, places: tripStops(input).map((p) => p.name) };
        setTrip(input);
        setPlan(named);
        history.replaceState({ view: { ...START, screen: "result" } }, "", save(named, i));
      } catch { /* place search down: the names stay as they were picked */ }
      return;
    }
    if (!stay) { setTrip(parsed.input); setView({ ...START, screen: "opening" }); }
    let input = parsed.input, country: string | null = null;
    // Place search down: the names as they are in the link, and its country as it always was.
    try { ({ trip: input, country } = await checkPlaces(input, locale, q.has("country"))); } catch (e) { console.error("place names failed", e); }
    if (id !== request.current) return;
    if (country && country !== input.country) {
      // An older link without its country, from abroad: we hold no prices there, so ask for them.
      setTrip(withPatch(input, { from: { ...input.from, cc: country } }));
      go({ screen: "questions", step: 0, editing: false }, { replace: true });
      return;
    }
    setTrip(input);
    // Which road "M-2" is, is known only once the roads are back.
    calculate(input, { quiet: true, road: q.get("road") });
  }, [calculate, go, locale, save, setPick]);

  useEffect(() => {
    const kept = carried?.to === locale ? carried : null;
    if (kept) {
      history.replaceState({ view: kept.view }, "");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the trip left by the other language's page
      setView(kept.view);
      setTrip(kept.trip);
      // The places' names in this page's language; as they were if place search is down.
      checkPlaces(kept.trip, locale, true).then(({ trip: { from, to, stops } }) => setTrip((x) => (x.from === kept.trip.from && x.to === kept.trip.to && x.stops === kept.trip.stops ? { ...x, from, to, stops } : x)), () => {});
    }
    // Reading the URL once on first load.
    else if (new URLSearchParams(location.search).has("from")) openLink();
    const onPop = () => {
      request.current++;
      carried = null;
      setOpening(null);
      const v = viewInHistory();
      if (v ? v.screen === "result" : new URLSearchParams(location.search).has("from")) openLink();
      else setView(v ?? START);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [openLink, locale]);

  const ready = hasPlace(trip.from) && hasPlace(trip.to);
  useEffect(() => { if (ready) once("Places chosen"); }, [ready, once]);
  // Forward to a question after a reload: the places are gone, so start with them.
  const screen = view.screen === "questions" && !ready ? "landing" : view.screen;

  return {
    screen, step: view.step, editing: view.editing, trip, plan, pick, errors, opening, resets,
    option: plan?.options[pick] ?? plan?.options[0],
    update: (patch: Partial<TripInput>) => { once("Planner started"); update(patch); },
    setPick: (i: number) => { setPick(i); if (screen === "result" && plan) history.replaceState({ view }, "", save(plan, i)); },
    calculate: () => calculate(trip),
    // Edits on the result screen. Price-only changes (fuel average, hotel price…) re-price instantly
    // in the browser with the same pure maths as the server; anything else asks the server quietly.
    edit: (patch: Partial<TripInput>, { save: keep = true } = {}) => {
      const next = withPatch(trip, patch);
      setTrip(next);
      if (!isLocal(patch) || !plan) { calculate(next, { quiet: true }); return; }
      const priced = { ...plan, input: next, options: plan.options.map((o) => ({ ...o, result: repriceTrip(next, o.result, o.tolls) })) };
      setPlan(priced);
      if (keep) history.replaceState({ view }, "", save(priced, pick));
    },
    // From the map: a stop goes where it adds the least driving; a moved pin replaces its place
    // (i counts the places as the map shows them: start, the stops filled in, destination).
    addStop: (p: Place) => { setPick(0); savedAs.current = null; setTrip((x) => { const stops = x.stops.filter(hasPlace), k = stopIndexFor({ ...x, stops }, p); return { ...x, stops: [...stops.slice(0, k), p, ...stops.slice(k)] }; }); },
    movePlace: (i: number, p: Place) => {
      setPick(0);
      savedAs.current = null;
      setTrip((x) => { const stops = x.stops.filter(hasPlace); return withPatch(x, i === 0 ? { from: p } : i > stops.length ? { to: p } : { stops: stops.map((s, j) => (j === i - 1 ? p : s)) }); });
    },
    // Stop boxes left empty are dropped rather than failing the trip.
    // skip: the questions are answered already (changing a result's route).
    start: (skip: boolean) => {
      const next = { ...trip, stops: trip.stops.filter(hasPlace) };
      setTrip(next);
      if (skip) calculate(next); else go({ screen: "questions", step: 0, editing: view.editing });
    },
    next: () => {
      track("Question answered", { question: view.step + 1 });
      if (view.step < QUESTIONS - 1) go({ ...view, step: view.step + 1 }); else calculate(trip);
    },
    back: () => history.back(),
    // Before the page changes language. A result or a link is in the address already.
    carry: (to: Locale) => { carried = screen === "landing" || screen === "questions" ? { to, view: { ...view, screen }, trip } : null; },
    editRoute: () => go({ screen: "landing", step: 0, editing: true }),
    editAnswer: (step: number) => go({ screen: "questions", step, editing: true }),
    // From an error: the route again, without the address of a link that did not work.
    home: () => go(START, { url: location.pathname }),
    // The site's name in the header: its link changes the address itself.
    // A fresh start: the last trip is under the recent ones.
    top: () => { request.current++; carried = null; savedAs.current = null; setOpening(null); setPick(0); setTrip(DEFAULT_TRIP); setResets((n) => n + 1); setView(START); },
    openRecent: (q: string) => { setOpening(q); request.current++; history.pushState({ view: { ...START, screen: "result" } }, "", `?${q}`); openLink(true); },
  };
}
