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

// Heights along a road (metres), about every kilometre (at most MAX_SAMPLES). Empty without elevation data.
const roadHeights = (line: LatLng[], km: number): Promise<number[]> => {
  const path = encodePolyline(resampleLine(line, PATH_POINTS));
  return cached(`heights:${path}`, [], async () => {
    if (line.length < 2) return [];
    const e = await google({ path: `enc:${path}`, samples: String(Math.min(MAX_SAMPLES, Math.max(2, Math.round(km)))) });
    return e.length ? e.map(Math.round) : null;
  });
};

// The share of a road (0–1) that climbs or drops through hills.
export const hillShare = async (line: LatLng[], km: number) => hillShareOf(await roadHeights(line, km), km);

// How much the ground rises and falls around each road (metres), at n points evenly spaced along it. Measured to the
// sides too: a valley road is level, the mountains stand beside it. One request for every road together (Google takes
// 512 spots: 3 roads × 41 points × 4 sides); the heights on the road itself are the ones hillShare already asked for.
export async function roadRelief(roads: { line: LatLng[]; km: number }[], n: number): Promise<number[][]> {
  const points = roads.map((r) => resampleLine(r.line, n));
  const [heights, sides] = await Promise.all([
    Promise.all(roads.map((r) => roadHeights(r.line, r.km))),
    cached<number[]>(`sides:${points.map(encodePolyline).join(";")}`, [], async () => {
      const e = await google({ locations: `enc:${encodePolyline(points.flat().flatMap(([lat, lng]) => ring({ lat, lng }).slice(1)))}` });
      return e.length ? e.map(Math.round) : null;
    }),
  ]);
  let at = 0;
  return points.map((road, r) => road.map((_, i) => {
    const spots = sides.slice(at, (at += 4)), on = heights[r][Math.round((i / Math.max(1, road.length - 1)) * (heights[r].length - 1))];
    if (!spots.length) return 0;
    if (on != null) spots.push(on);
    return Math.max(...spots) - Math.min(...spots);
  }));
}
