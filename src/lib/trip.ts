// Use case: turns validated input + fetched routes + reference data into priced route options. Pure.
import { VEHICLES, HILL_FUEL_FACTOR, SEASONAL_PASSES, PASS_RADIUS_KM, currencyOf, hasLocalData, kmBetween, type Place, type RefData } from "./data.ts";
import { toQuery, type TripInput } from "./input.ts";
import { computeTolls, mainRoad, mergeTolls, routeTolls, type LatLng, type RouteStep, type RouteToll, type TollResult } from "./tolls.ts";
import { computeTrip, type TripResult } from "./cost.ts";
import type { Town } from "./places.ts";
import { resampleLine } from "./polyline.ts";

// toll: the provider's toll estimate, asked for only where we hold no toll data of our own (see needsRouteTolls).
// hillShare: 0–1, how much of the road climbs or drops through hills (src/lib/elevation.ts); missing = none.
// name: the provider's own name for the road ("A9"), given only outside the home country, whose road numbers we read.
// towns: for each place in driving order, the town the road was measured to because the place itself has none.
export type RouteData = { km: number; minutes: number; line: LatLng[]; steps: RouteStep[]; toll?: RouteToll; hillShare?: number; name?: string; towns?: (Town["names"] | null)[] };
export const roadOf = (r: Pick<RouteData, "steps" | "name">) => r.name || mainRoad(r.steps);
export const needsRouteTolls = (input: TripInput) => !hasLocalData(input.country);
// passes: seasonal mountain passes on the road (SEASONAL_PASSES ids); the result warns for the month chosen.
// line: the outward road, thinned to MAP_POINTS, so the map draws exactly the road that was priced.
export type RouteOption = { road: string | null; roadName: string | null; minutes: number; line: LatLng[]; tolls: TollResult; passes: string[]; result: TripResult };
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
export const LOCAL_FIELDS = ["mileage", "roomRate", "extra", "nights", "rooms", "travellers", "style", "hire", "month", "food", "fuelPrice"] as const;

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
  // Our fuel prices are for the home country only; elsewhere the traveller's price (required there) is used.
  const fuel = local ? ref.fuel.find((f) => f.fuel === input.fuel) ?? null : null;
  if (!fuel && input.fuelPrice == null) throw new MissingFuelPriceError(input.fuel);
  const isReturn = input.trip === "return";

  const options = routes.map((r) => {
    const toll = (line: LatLng[], steps: RouteStep[]) => computeTolls(line, steps, ref.roads, ref.plazas, vehicle.tollClass);
    // The way back is the same road reversed; tolls are recomputed so one-direction plazas count correctly.
    // Outside the home country our toll data does not apply: the routing provider's estimate is used instead.
    const back = reverseRoute(r);
    const tolls = !local ? routeTolls(r.toll, isReturn ? 2 : 1, currencyOf(input.country))
      : isReturn ? mergeTolls(toll(r.line, r.steps), toll(back.line, back.steps)) : toll(r.line, r.steps);
    const road = roadOf(r);
    return {
      road,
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

// Seasonal passes the route line goes over (within PASS_RADIUS_KM of a point).
export const passesOn = (line: LatLng[]) =>
  SEASONAL_PASSES.filter((p) => line.some(([lat, lng]) => kmBetween(p, { lat, lng }) <= PASS_RADIUS_KM)).map((p) => p.id);

// Passes on the route that are usually shut in the month chosen.
export const closedPasses = (passes: string[], month: number | null) =>
  month == null ? [] : passes.filter((id) => !SEASONAL_PASSES.find((p) => p.id === id)!.openMonths.includes(month));
