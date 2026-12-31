"use client";
// The real roads for the planner map and the background scene. Once From and To are picked, asks /api/route a
// moment after the last change (the same cached routes /api/trip prices later, in the same order). pending until it
// answers; if it fails, one road runs straight through the places. Answers are kept for the visit by where the places
// are, not what they are called, so another language or a step back asks nothing again.
import { useEffect, useMemo, useState } from "react";
import { hasPlace, kmBetween, type Place } from "@/lib/data.ts";
import { samePlace, type ErrorKey, type TripInput } from "@/lib/input.ts";
import type { LatLng } from "@/lib/tolls.ts";
import type { Land } from "@/lib/trip.ts";

const WAIT_MS = 400;
// km, minutes, road, by, land: from the server; null on the straight stand-in.
export type RoadOption = { line: LatLng[]; at: number[]; km: number | null; minutes: number | null; road: string | null; by?: string; land: Land | null };
// problem: why no trip can be made between these places, said before the questions are asked.
export type RouteShape = { options: RoadOption[]; places: Place[]; problem?: ErrorKey; pending?: boolean };
type Answer = Pick<RouteShape, "options" | "problem">;
const known = new Map<string, Answer>();

// Straight between the places: each is at its share of the summed distances.
function straight(places: Place[]): RouteShape {
  const cum = places.map((_, i) => places.slice(1, i + 1).reduce((km, p, j) => km + kmBetween(places[j], p), 0));
  const total = cum.at(-1) || 1;
  const problem = samePlace(places[0], places[places.length - 1]) ? "samePlace" : undefined;
  return { problem, options: [{ line: places.map((p) => [p.lat, p.lng]), at: cum.map((c) => c / total), km: null, minutes: null, road: null, land: null }], places };
}

const keyOf = (places: Place[], country: TripInput["country"]) => JSON.stringify([places.map((p) => [p.lat, p.lng]), country]);
// The land along a road the planner has already asked for; null (nothing is asked) when the trip was opened by a link.
export const landOf = (trip: TripInput, pick: number) =>
  known.get(keyOf([trip.from, ...trip.stops.filter(hasPlace), trip.to], trip.country))?.options[pick]?.land ?? null;

// on: false where nothing shows the road, so nothing is asked.
export function useRouteShape(trip: TripInput, on: boolean): RouteShape | null {
  const ready = on && hasPlace(trip.from) && hasPlace(trip.to);
  const names = ready ? JSON.stringify([trip.from, ...trip.stops.filter(hasPlace), trip.to].map(({ name, lat, lng }) => ({ name, lat, lng }))) : "";
  const places = useMemo<Place[]>(() => (names ? JSON.parse(names) : []), [names]);
  const key = ready ? keyOf(places, trip.country) : "";
  const [failed, setFailed] = useState(""); // the trip whose roads could not be asked for
  const [, answered] = useState(0);
  const same = ready && samePlace(places[0], places[places.length - 1]);

  useEffect(() => {
    if (!key || same || known.has(key)) return;
    const ac = new AbortController(), country = trip.country;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/route", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ places, country }), signal: ac.signal });
        if (res.status === 422) known.set(key, { ...straight(places), problem: "noRoute" });
        else if (!res.ok) throw new Error(`route ${res.status}`);
        else known.set(key, (await res.json()) as Answer);
        answered((n) => n + 1);
      } catch { if (!ac.signal.aborted) setFailed(key); } // offline or down: the straight road stands in
    }, WAIT_MS);
    return () => { clearTimeout(timer); ac.abort(); };
    // places and country are in the key; a new name alone asks nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, same]);

  // Stable between renders (the map redraws its pins when this changes).
  const answer = known.get(key), lost = failed === key;
  return useMemo(() => {
    if (!places.length) return null;
    return { ...(answer ?? straight(places)), places, pending: !answer && !lost && !same };
  }, [places, answer, lost, same]);
}
