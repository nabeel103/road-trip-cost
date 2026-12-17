// Use case: turns validated input + fetched routes + reference data into priced route options. Pure.
import { VEHICLES, HILL_FUEL_FACTOR, isHill, type Place, type RefData } from "./data.ts";
import type { TripInput } from "./input.ts";
import { computeTolls, mainRoad, mergeTolls, type LatLng, type RouteStep, type TollResult } from "./tolls.ts";
import { computeTrip, type TripResult } from "./cost.ts";

export type RouteData = { km: number; minutes: number; line: LatLng[]; steps: RouteStep[] };
export type RouteOption = { road: string | null; roadName: string | null; minutes: number; tolls: TollResult; result: TripResult };
export type TripPlan = { input: TripInput; places: string[]; options: RouteOption[] };

// The places in driving order for the outward leg. Routing is asked only for this leg.
export function tripStops(input: TripInput): Place[] {
  return [input.from, ...input.stops, input.to];
}

// Hills (Murree, Naran…) use more fuel; applies when any place on the trip is in the hills.
export function fuelFactorFor(places: Place[]): number {
  return places.some(isHill) ? HILL_FUEL_FACTOR : 1;
}

// Price changes that don't alter the road can be re-priced without routing again.
export const LOCAL_FIELDS = ["mileage", "roomRate", "extra", "nights", "rooms", "travellers", "style"] as const;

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
  const fuel = ref.fuel.find((f) => f.fuel === input.fuel);
  if (!fuel) throw new MissingFuelPriceError(input.fuel);
  const fuelFactor = fuelFactorFor(places);
  const isReturn = input.trip === "return";

  const options = routes.map((r) => {
    const toll = (line: LatLng[], steps: RouteStep[]) => computeTolls(line, steps, ref.roads, ref.plazas, vehicle.tollClass);
    // The way back is the same road reversed; tolls are recomputed so one-direction plazas count correctly.
    const out = toll(r.line, r.steps);
    const back = reverseRoute(r);
    const tolls = isReturn ? mergeTolls(out, toll(back.line, back.steps)) : out;
    const road = mainRoad(r.steps);
    return {
      road,
      roadName: ref.roads.find((x) => x.ref === road)?.name ?? null,
      minutes: Math.round(r.minutes),
      tolls,
      result: computeTrip(input, { km: r.km * (isReturn ? 2 : 1), fuel, fuelFactor, tolls }),
    };
  });

  return { input, places: places.map((c) => c.name), options };
}
