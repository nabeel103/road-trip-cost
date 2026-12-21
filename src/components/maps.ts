"use client";
// Google Maps JavaScript API in the browser. NEXT_PUBLIC_GOOGLE_MAPS_KEY is a browser key: enable "Maps JavaScript
// API" only on it and restrict it to this site's domain (HTTP referrers). Without it, the app keeps its drawn
// previews (the 3D road on the planner, the sketch map on the result).
// NEXT_PUBLIC_GOOGLE_MAP_ID: a map ID from the Google Cloud console (needed for the pins); DEMO_MAP_ID for testing.
import { useSyncExternalStore } from "react";
import type { Place } from "@/lib/data.ts";

export const MAPS_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY;
export const MAP_ID = process.env.NEXT_PUBLIC_GOOGLE_MAP_ID || "DEMO_MAP_ID";

// Once Google refuses the key (wrong key, billing off, quota) or the map throws, the page goes back to its drawn
// pictures for the rest of the visit, instead of showing Google's error box or breaking the page.
let broken = false;
const watchers = new Set<() => void>();
export function markMapsBroken() {
  if (broken) return;
  broken = true;
  for (const w of watchers) w();
}
const subscribe = (w: () => void) => { watchers.add(w); return () => { watchers.delete(w); }; };
export const useMapsBroken = () => useSyncExternalStore(subscribe, () => broken, () => false);

// Loaded once per page, in the language of the page that first needs it.
// ponytail: switching language keeps the first language's map labels until a reload; reload on switch if it matters.
let loading: Promise<void> | null = null;
export function loadMaps(language: string): Promise<void> {
  if (!MAPS_KEY) return Promise.reject(new Error("NEXT_PUBLIC_GOOGLE_MAPS_KEY is not set"));
  loading ??= new Promise<void>((resolve, reject) => {
    const ready = "__roadTripMapsReady";
    const w = window as unknown as Record<string, () => void>;
    w[ready] = () => resolve();
    w.gm_authFailure = markMapsBroken; // Google calls this when it refuses the key
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({ key: MAPS_KEY, v: "weekly", language, libraries: "marker", loading: "async", callback: ready })}`;
    s.async = true;
    s.onerror = () => { markMapsBroken(); reject(new Error("Google Maps failed to load")); };
    document.head.append(s);
  });
  return loading;
}

// A point picked on the map, named by the server (Google Geocoding). Throws with an error key on failure.
export async function placeAtPoint(lat: number, lng: number, lang: string): Promise<Place> {
  const q = new URLSearchParams({ at: `${lat},${lng}`, lang, session: crypto.randomUUID() });
  const res = await fetch(`/api/places?${q}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.place) throw new Error(data.error ?? "placeNotFound");
  return data.place;
}
