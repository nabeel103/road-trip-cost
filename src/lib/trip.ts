// Use case: turns validated input + fetched routes + reference data into priced route options. Pure.
import { VEHICLES, HILL_FUEL_FACTOR, SEASONAL_PASSES, PASS_RADIUS_KM, currencyOf, hasLocalData, isHill, kmBetween, type Place, type RefData } from "./data.ts";
import type { TripInput } from "./input.ts";
import { computeTolls, mainRoad, mergeTolls, routeTolls, type LatLng, type RouteStep, type RouteToll, type TollResult } from "./tolls.ts";
import { computeTrip, type TripResult } from "./cost.ts";

// toll: the provider's toll estimate, asked for only where we hold no toll data of our own (see needsRouteTolls).
export type RouteData = { km: number; minutes: number; line: LatLng[]; steps: RouteStep[]; toll?: RouteToll };
export const needsRouteTolls = (input: TripInput) => !hasLocalData(input.country);
// passes: seasonal mountain passes on the road (SEASONAL_PASSES ids); the result warns for the month chosen.
export type RouteOption = { road: string | null; roadName: string | null; minutes: number; tolls: TollResult; passes: string[]; result: TripResult };
export type TripPlan = { input: TripInput; places: string[]; options: RouteOption[] };

// The places in driving order for the outward leg. Routing is asked only for this leg.
export function tripStops(input: TripInput): Place[] {
  return [input.from, ...input.stops, input.to];
}

// Hills (Murree, Naran…) use more fuel, but only on the stretch that climbs: the extra is scaled by the share of
// the route line in the hills (Lahore–Murree: the last ~60 km of 340, not all of it).
// Without a route line (some providers, tests), any hill place on the trip counts the whole drive.
export function fuelFactorFor(places: Place[], line: LatLng[] = []): number {
  if (line.length < 2) return places.some(isHill) ? HILL_FUEL_FACTOR : 1;
  let hillKm = 0, allKm = 0;
  for (let i = 1; i < line.length; i++) {
    const a = { lat: line[i - 1][0], lng: line[i - 1][1] }, b = { lat: line[i][0], lng: line[i][1] };
    const km = kmBetween(a, b);
    allKm += km;
    if (isHill(b)) hillKm += km;
  }
  return allKm ? Math.round((1 + (HILL_FUEL_FACTOR - 1) * (hillKm / allKm)) * 1000) / 1000 : 1;
}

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

export function planTrip(input: TripInput, routes: RouteData[], ref: RefData): TripPlan {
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
    const road = mainRoad(r.steps);
    return {
      road,
      roadName: ref.roads.find((x) => x.ref === road)?.name ?? null,
      minutes: Math.round(r.minutes),
      tolls,
      passes: passesOn(r.line),
      // Hotels are where you stay, so the start does not make it a hill trip.
      result: computeTrip(input, { km: r.km * (isReturn ? 2 : 1), fuel, fuelFactor: fuelFactorFor(places, r.line), hill: places.slice(1).some(isHill), tolls }),
    };
  });

  return { input, places: places.map((c) => c.name), options };
}

// Seasonal passes the route line goes over (within PASS_RADIUS_KM of a point).
export const passesOn = (line: LatLng[]) =>
  SEASONAL_PASSES.filter((p) => line.some(([lat, lng]) => kmBetween(p, { lat, lng }) <= PASS_RADIUS_KM)).map((p) => p.id);

// Passes on the route that are usually shut in the month chosen.
export const closedPasses = (passes: string[], month: number | null) =>
  month == null ? [] : passes.filter((id) => !SEASONAL_PASSES.find((p) => p.id === id)!.openMonths.includes(month));
