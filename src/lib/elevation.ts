// Adapter: real elevation from the Google Elevation API (same server key as Routes and Places; enable "Elevation API"
// on it). Feeds the hill rules in data.ts: which places are in the hills (hotel season, the scene's look) and how
// much of a road climbs (hill fuel). Cached in the shared store: the ground doesn't move.
// Without a key, or if Google fails, nothing is hilly: the trip is still priced, just without the hill extras.
import { HILL, hillShareOf, isHillAt, type Point } from "./data.ts";
import { encodePolyline, resampleLine } from "./polyline.ts";
import { getJSON, setJSON } from "./store.ts";
import type { LatLng } from "./tolls.ts";

const CACHE_TTL_SEC = 90 * 24 * 3600;
const PATH_POINTS = 200; // the road line sent to Google, thinned: keeps the URL short
const MAX_SAMPLES = 256;

async function google(params: Record<string, string>): Promise<number[]> {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return [];
  const res = await fetch(`https://maps.googleapis.com/maps/api/elevation/json?${new URLSearchParams({ ...params, key })}`, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Google Elevation ${res.status}`);
  const data = (await res.json()) as { status: string; results?: { elevation: number }[]; error_message?: string };
  if (data.status !== "OK") throw new Error(`Google Elevation ${data.status}: ${data.error_message ?? ""}`);
  return (data.results ?? []).map((r) => r.elevation);
}

async function cached<T>(key: string, fallback: T, fetch: () => Promise<T | null>): Promise<T> {
  const hit = await getJSON<T>(key);
  if (hit != null) return hit;
  try {
    const v = await fetch();
    if (v == null) return fallback; // no key: don't cache, so adding one takes effect at once
    await setJSON(key, v, CACHE_TTL_SEC);
    return v;
  } catch (e) {
    console.error("elevation failed", e);
    return fallback;
  }
}

// A point HILL.ringKm north, east, south and west of p.
const ring = (p: Point): LatLng[] => {
  const dLat = HILL.ringKm / 111.32, dLng = dLat / Math.max(0.1, Math.cos((p.lat * Math.PI) / 180));
  return [[p.lat, p.lng], [p.lat + dLat, p.lng], [p.lat, p.lng + dLng], [p.lat - dLat, p.lng], [p.lat, p.lng - dLng]];
};

// For each place: is it in the hills? One request for all of them (each place and its ring of four).
export const placeHills = (places: Point[]): Promise<boolean[]> =>
  cached(`hills:${places.map((p) => `${p.lat},${p.lng}`).join(";")}`, places.map(() => false), async () => {
    const e = await google({ locations: `enc:${encodePolyline(places.flatMap(ring))}` });
    if (!e.length) return null;
    return places.map((_, i) => {
      const five = e.slice(i * 5, i * 5 + 5);
      return isHillAt(five[0], Math.max(...five) - Math.min(...five));
    });
  });

// The share of a road (0–1) that climbs or drops through hills, sampled about every kilometre (at most MAX_SAMPLES).
export const hillShare = (line: LatLng[], km: number): Promise<number> => {
  const path = encodePolyline(resampleLine(line, PATH_POINTS));
  return cached(`hillshare:${path}`, 0, async () => {
    if (line.length < 2) return 0;
    const e = await google({ path: `enc:${path}`, samples: String(Math.min(MAX_SAMPLES, Math.max(2, Math.round(km)))) });
    return e.length ? hillShareOf(e, km) : null;
  });
};
