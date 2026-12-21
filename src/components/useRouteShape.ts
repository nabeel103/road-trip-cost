"use client";
// The real roads for the planner map and the background scene. Once From and To are picked, asks /api/route a
// moment after the last change (the same cached routes /api/trip prices later, in the same order). Until it
// answers, or if it fails, one road runs straight through the places, so the signs and pins are up at once.
import { useEffect, useMemo, useState } from "react";
import { hasPlace, kmBetween, type Place } from "@/lib/data.ts";
import type { TripInput } from "@/lib/input.ts";
import type { LatLng } from "@/lib/tolls.ts";

const WAIT_MS = 400;
// km, minutes, road: from the routing provider; null on the straight stand-in.
export type RoadOption = { line: LatLng[]; at: number[]; km: number | null; minutes: number | null; road: string | null };
export type RouteShape = { options: RoadOption[]; hills: boolean[]; places: Place[] };

// Straight between the places: each is at its share of the summed distances.
function straight(places: Place[]): RouteShape {
  const cum = places.map((_, i) => places.slice(1, i + 1).reduce((km, p, j) => km + kmBetween(places[j], p), 0));
  const total = cum.at(-1) || 1;
  return { options: [{ line: places.map((p) => [p.lat, p.lng]), at: cum.map((c) => c / total), km: null, minutes: null, road: null }], hills: [], places };
}

export function useRouteShape(trip: TripInput): RouteShape | null {
  const ready = hasPlace(trip.from) && hasPlace(trip.to);
  const places = ready ? [trip.from, ...trip.stops.filter(hasPlace), trip.to] : [];
  const key = ready ? JSON.stringify({ places: places.map(({ name, lat, lng }) => ({ name, lat, lng })), country: trip.country }) : "";
  const [answer, setAnswer] = useState<{ key: string; shape: RouteShape } | null>(null);

  useEffect(() => {
    if (!key) return;
    const ac = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/route", { method: "POST", headers: { "Content-Type": "application/json" }, body: key, signal: ac.signal });
        if (!res.ok) return;
        const data = (await res.json()) as Omit<RouteShape, "places">;
        if (data.options?.length) setAnswer({ key, shape: { ...data, places: JSON.parse(key).places } });
      } catch { /* aborted or offline: the straight road stays */ }
    }, WAIT_MS);
    return () => { clearTimeout(timer); ac.abort(); };
  }, [key]);

  // Stable between renders (the map redraws its pins when this changes).
  const guess = useMemo(() => (key ? straight(JSON.parse(key).places) : null), [key]);
  return answer?.key === key ? answer.shape : guess;
}
