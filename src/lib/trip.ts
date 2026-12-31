// Use case: turns validated input + fetched routes + reference data into priced route options. Pure.
import { VEHICLES, HILL_FUEL_FACTOR, SEASONAL_PASSES, PASS_RADIUS_KM, currencyOf, hasLocalData, kmBetween, type Place, type RefData } from "./data.ts";
import { toQuery, type TripInput } from "./input.ts";
import { ASIAN_HIGHWAY, computeTolls, mainRoad, mergeTolls, roadRefs, routeTolls, type LatLng, type RouteStep, type RouteToll, type TollResult } from "./tolls.ts";
import { computeTrip, type TripResult } from "./cost.ts";
import type { Town } from "./places.ts";
import { resampleLine } from "./polyline.ts";

// toll: the provider's toll estimate, asked for only where we hold no toll data of our own (see needsRouteTolls).
// hillShare: 0–1, how much of the road climbs or drops through hills (src/lib/elevation.ts); missing = none.
// name: the provider's own name for the road ("A9"), given only outside the home country, whose road numbers we read.
// towns: for each place in driving order, the town the road was measured to because the place itself has none.
export type RouteData = { km: number; minutes: number; line: LatLng[]; steps: RouteStep[]; toll?: RouteToll; hillShare?: number; name?: string; towns?: (Town["names"] | null)[] };
export const roadOf = (r: Pick<RouteData, "steps" | "name">) => r.name || mainRoad(r.steps);
// Roads that share a main road ("M-2" three times) are told apart by the other road each drives most more of: its
// number, or its name from the turn text. undefined: the main road says enough, or nothing sets this one apart.
const APART_KM = 5; // shorter than this is a side street, not a way to go
export function roadsApart(routes: Pick<RouteData, "steps" | "name">[]): (string | undefined)[] {
  const main = routes.map(roadOf);
  const others = routes.map((r) => {
    const km = new Map<string, number>(), own = mainRoad(r.steps);
    for (const s of r.steps) {
      const refs = roadRefs(s.ref), street = s.ref?.match(/\bonto ([^/\n]+)/)?.[1].trim();
      if (own && refs.includes(own)) continue;
      for (const x of refs.length ? refs : street && !ASIAN_HIGHWAY.test(street) ? [street] : []) km.set(x, (km.get(x) ?? 0) + s.km);
    }
    return km;
  });
  return routes.map((_, i) => {
    const twins = others.filter((_, j) => j !== i && main[j] === main[i]);
    if (!twins.length) return undefined;
    return [...others[i]].map(([x, km]) => ({ x, more: km - Math.max(...twins.map((o) => o.get(x) ?? 0)) }))
      .filter((o) => o.more >= APART_KM).sort((a, b) => b.more - a.more)[0]?.x;
  });
}
export const needsRouteTolls = (input: TripInput) => !hasLocalData(input.country);
// passes: seasonal mountain passes on the road (SEASONAL_PASSES ids); the result warns for the month chosen.
// line: the outward road, thinned to MAP_POINTS, so the map draws exactly the road that was priced.
// by: what sets this road apart from another with the same main road (roadsApart).
export type RouteOption = { road: string | null; by?: string; roadName: string | null; minutes: number; line: LatLng[]; tolls: TollResult; passes: string[]; result: TripResult };
// towns: as in RouteData, the same for every road.
export type TripPlan = { input: TripInput; places: string[]; options: RouteOption[]; towns?: RouteData["towns"] };
const MAP_POINTS = 400;

// The road picked, as the share link carries it: its number, or its place in the list when that is not unique.
// A link without it (older ones), or whose road is no longer offered, opens on the first road.
export function pickedRoad(options: Pick<RouteOption, "road">[], key: string | null): number {
  const byRoad = options.findIndex((o) => o.road != null && o.road === key);
  if (byRoad >= 0) return byRoad;
  return key && /^\d$/.test(key) && Number(key) < options.length ? Number(key) : 0;
}
export function shareQuery(plan: Pick<TripPlan, "input" | "options">, pick: number): string {
  const { road } = plan.options[pick];
  const key = road != null && pickedRoad(plan.options, road) === pick ? road : String(pick);
  return plan.options.length > 1 ? `${toQuery(plan.input)}&road=${encodeURIComponent(key)}` : toQuery(plan.input);
}

// The places in driving order for the outward leg. Routing is asked only for this leg.
export function tripStops(input: TripInput): Place[] {
  return [input.from, ...input.stops, input.to];
}

// The trip in Google Maps (its app on a phone), start to destination through the stops, ready to drive.
// Documented link format, no key: https://developers.google.com/maps/documentation/urls/get-started#directions-action
export function navigateUrl(places: Place[]): string {
  const from = places[0], to = places[places.length - 1], stops = places.slice(1, -1), known = stops.every((p) => p.id);
  // With Google's id a place goes by its name; a bare point is labelled with whatever shop stands nearest.
  const at = (p: Place, named = !!p.id) => (named ? p.name : `${p.lat},${p.lng}`);
  const q = new URLSearchParams({ api: "1", travelmode: "driving", origin: at(from), destination: at(to) });
  if (from.id) q.set("origin_place_id", from.id);
  if (to.id) q.set("destination_place_id", to.id);
  if (stops.length) q.set("waypoints", stops.map((p) => at(p, known).replaceAll("|", " ")).join("|"));
  if (stops.length && known) q.set("waypoint_place_ids", stops.map((p) => p.id).join("|")); // for all of them or none
  return `https://www.google.com/maps/dir/?${q}`;
}

// The trip with the place at i (in driving order) moved to index to: the first is the start, the last the destination.
export function movedPlace(input: Pick<TripInput, "from" | "to" | "stops">, i: number, to: number): Pick<TripInput, "from" | "to" | "stops"> {
  const seq = tripStops(input as TripInput);
  seq.splice(to, 0, ...seq.splice(i, 1));
  return { from: seq[0], stops: seq.slice(1, -1), to: seq[seq.length - 1] };
}

// Where a stop picked on the map goes in the trip: between the two places it adds the least driving to.
// Returns the index in stops to insert at (0 = right after the start).
export function stopIndexFor(input: Pick<TripInput, "from" | "to" | "stops">, p: Place): number {
  const seq = tripStops(input as TripInput);
  let best = 0, bestExtra = Infinity;
  for (let i = 0; i < seq.length - 1; i++) {
    const extra = kmBetween(seq[i], p) + kmBetween(p, seq[i + 1]) - kmBetween(seq[i], seq[i + 1]);
    if (extra < bestExtra) { bestExtra = extra; best = i; }
  }
  return best;
}

// Hills use more fuel, but only on the stretch that climbs: the extra is scaled by the share of the road in the
// hills (Lahore–Murree: the climb at the end, not all 340 km).
export const fuelFactorFor = (hillShare = 0) => Math.round((1 + (HILL_FUEL_FACTOR - 1) * Math.min(1, Math.max(0, hillShare))) * 1000) / 1000;

// Price changes that don't alter the road can be re-priced without routing again.
export const LOCAL_FIELDS = ["mileage", "roomRate", "extra", "nights", "rooms", "travellers", "stay", "style", "meals", "rental", "rent", "month", "food", "fuelPrice", "octane", "octanePrice"] as const;

export class MissingFuelPriceError extends Error {}

// The way back: line and steps reversed. A step that covered points [from, next.from] starts at last - next.from.
export function reverseRoute(r: Pick<RouteData, "line" | "steps">): Pick<RouteData, "line" | "steps"> {
  const last = r.line.length - 1;
  const steps = r.steps.map((s, k) => {
    if (s.from == null) return { ...s };
    const end = r.steps[k + 1]?.from ?? last;
    return { ...s, from: last - end };
  });
  return { line: [...r.line].reverse(), steps: steps.reverse() };
}

// hills: for each place in driving order, whether it is in the hills (src/lib/elevation.ts placeHills).
export function planTrip(input: TripInput, routes: RouteData[], ref: RefData, hills: boolean[] = []): TripPlan {
  const places = tripStops(input);
  const vehicle = VEHICLES.find((v) => v.id === input.vehicle)!;
  const local = hasLocalData(input.country);
  // ref.fuel is for the trip's country (getRefData). Where it has none, the traveller's own price is required.
  const fuel = ref.fuel.find((f) => f.fuel === input.fuel) ?? null;
  if (!fuel && input.fuelPrice == null) throw new MissingFuelPriceError(input.fuel);
  const isReturn = input.trip === "return";

  const by = roadsApart(routes);
  const options = routes.map((r, i) => {
    const toll = (line: LatLng[], steps: RouteStep[]) => computeTolls(line, steps, ref.roads, ref.plazas, vehicle.tollClass);
    // The way back is the same road reversed; tolls are recomputed so one-direction plazas count correctly.
    // Outside the home country our toll data does not apply: the routing provider's estimate is used instead.
    const back = reverseRoute(r);
    const tolls = !local ? routeTolls(r.toll, isReturn ? 2 : 1, currencyOf(input.country))
      : isReturn ? mergeTolls(toll(r.line, r.steps), toll(back.line, back.steps)) : toll(r.line, r.steps);
    const road = roadOf(r);
    return {
      road,
      by: by[i],
      roadName: ref.roads.find((x) => x.ref === road)?.name ?? null,
      minutes: Math.round(r.minutes),
      line: resampleLine(r.line, MAP_POINTS),
      tolls,
      passes: passesOn(r.line),
      // Hotels are where you stay, so the start does not make it a hill trip.
      result: computeTrip(input, { km: r.km * (isReturn ? 2 : 1), fuel, fuelFactor: fuelFactorFor(r.hillShare), hill: hills.slice(1).some(Boolean), tolls }),
    };
  });

  return { input, places: places.map((c) => c.name), options, towns: routes[0]?.towns };
}

// The road for the background scene: thinned to n points evenly spaced along it, and how far along it (0–1) each
// place in driving order is. The ends are the start and destination; a stop is at the road's nearest point.
export function routeShape(line: LatLng[], places: Place[], n = 300): { line: LatLng[]; at: number[] } {
  const thin = resampleLine(line, n);
  const last = Math.max(1, thin.length - 1);
  const nearest = (p: Place) => thin.reduce((best, [lat, lng], i) => (kmBetween(p, { lat, lng }) < kmBetween(p, { lat: thin[best][0], lng: thin[best][1] }) ? i : best), 0);
  return { line: thin, at: places.map((p, i) => (i === 0 ? 0 : i === places.length - 1 ? 1 : nearest(p) / last)) };
}

// What the land is like along a road, for the 3D scene: LAND_POINTS values (0–1) evenly spaced from start to end.
// rise: plains, hills (about 0.5), mountains. town: open country to city. fast: motorway.
export type Land = { rise: number[]; town: number[]; fast: number[] };
export const LAND_POINTS = 41;
const RISE_M = [60, 800]; // relief around the road: level below the first, mountains above the second
const TURNS = { km: 10, few: 2, many: 8 }; // directions this near: this few in the country, this many in a city
const WIDEN = 2; // points a town spreads each way: at true scale a city on a long trip is gone in a second
const PLACE_TOWN = 0.5; // a place on the trip is at least a town
const FAST = { road: /\b(M-?\d+|A-?\d+|I-\d+|Mtwy|Motorway|Expy|Expressway|Fwy|Freeway|Autobahn|Autopista|Autostrada)\b/i, km: 5 };

export function roadLand(steps: RouteStep[], relief: number[], at: number[]): Land {
  const share = (x: number, a: number, b: number) => Math.round(Math.min(1, Math.max(0, (x - a) / (b - a))) * 100) / 100;
  const km = steps.reduce((sum, s) => sum + s.km, 0) || 1, points = Array.from({ length: LAND_POINTS }, (_, i) => i / (LAND_POINTS - 1));
  let from = 0;
  const legs = steps.map((s) => ({ from, to: (from += s.km), fast: s.km >= FAST.km && FAST.road.test(s.ref ?? "") }));
  const turns = points.map((p) => share(legs.filter((l) => Math.abs(l.from - p * km) <= TURNS.km).length, TURNS.few, TURNS.many));
  for (const a of at) { const i = Math.round(a * (LAND_POINTS - 1)); turns[i] = Math.max(turns[i], PLACE_TOWN); }
  return {
    rise: points.map((_, i) => share(relief[i] ?? 0, RISE_M[0], RISE_M[1])),
    town: turns.map((_, i) => Math.max(...turns.slice(Math.max(0, i - WIDEN), i + WIDEN + 1))),
    fast: points.map((p) => (legs.some((l) => l.fast && p * km >= l.from && p * km <= l.to) ? 1 : 0)),
  };
}

// Seasonal passes the route line goes over (within PASS_RADIUS_KM of a point).
export const passesOn = (line: LatLng[]) =>
  SEASONAL_PASSES.filter((p) => line.some(([lat, lng]) => kmBetween(p, { lat, lng }) <= PASS_RADIUS_KM)).map((p) => p.id);

// Passes on the route that are usually shut in the month chosen.
export const closedPasses = (passes: string[], month: number | null) =>
  month == null ? [] : passes.filter((id) => !SEASONAL_PASSES.find((p) => p.id === id)!.openMonths.includes(month));
