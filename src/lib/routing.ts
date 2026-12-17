// Adapter: driving routes from Google Routes, OpenRouteService or OSRM, converted to the use case's RouteData.
import type { LatLng } from "./tolls.ts";
import { decodePolyline } from "./polyline.ts";
import type { RouteData as Route } from "./trip.ts";

// ponytail: in-memory cache per server instance; move to Supabase or KV if routing bills climb.
const cache = new Map<string, Route[]>();

export class RoutingError extends Error {}

// Points in order, [lat, lng]. Returns up to 2 route options (alternatives exist only for a plain A-to-B trip).
// Provider: Google Routes when GOOGLE_MAPS_API_KEY is set, else OpenRouteService (ORS_API_KEY),
// else the public OSRM demo server, which is for development only.
export async function getRoutes(points: LatLng[]): Promise<Route[]> {
  const key = points.map((p) => p.join(",")).join(";");
  const hit = cache.get(key);
  if (hit) return hit;
  const { GOOGLE_MAPS_API_KEY: google, ORS_API_KEY: ors } = process.env;
  let routes: Route[];
  try {
    routes = google ? await viaGoogle(points, google) : ors ? await viaOrs(points, ors) : await viaOsrm(points);
  } catch (e) {
    throw new RoutingError(e instanceof Error ? e.message : String(e));
  }
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  cache.set(key, routes);
  return routes;
}

async function viaOsrm(points: LatLng[]): Promise<Route[]> {
  const coords = points.map(([lat, lng]) => `${lng},${lat}`).join(";");
  const alt = points.length === 2 ? "&alternatives=true" : "";
  const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=true${alt}`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`OSRM ${res.status}`);
  const data = await res.json();
  if (data.code !== "Ok" || !data.routes?.length) throw new Error(`OSRM: ${data.code}`);
  type Step = { ref?: string; name?: string; distance: number; geometry: { coordinates: unknown[] } };
  return data.routes.slice(0, 2).map((r: { distance: number; duration: number; geometry: { coordinates: [number, number][] }; legs: { steps: Step[] }[] }) => {
    // Step geometries join end to start, so the overview line repeats no point: each step adds (points - 1).
    let at = 0;
    const steps = r.legs.flatMap((l) => l.steps.map((s) => {
      const step = { ref: [s.ref, s.name].filter(Boolean).join(";") || null, km: s.distance / 1000, from: at };
      at += Math.max(0, s.geometry.coordinates.length - 1);
      return step;
    }));
    return { km: r.distance / 1000, minutes: r.duration / 60, line: r.geometry.coordinates.map(([lng, lat]) => [lat, lng]), steps };
  });
}

async function viaOrs(points: LatLng[], key: string): Promise<Route[]> {
  const body: Record<string, unknown> = { coordinates: points.map(([lat, lng]) => [lng, lat]) };
  if (points.length === 2) body.alternative_routes = { target_count: 2, share_factor: 0.6, weight_factor: 1.6 };
  const res = await fetch("https://api.openrouteservice.org/v2/directions/driving-car/geojson", {
    method: "POST",
    headers: { Authorization: key, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`ORS ${res.status}`);
  const features = (await res.json()).features ?? [];
  if (!features.length) throw new Error("ORS: no route");
  return features.slice(0, 2).map((f: { geometry: { coordinates: [number, number][] }; properties: { summary: { distance: number; duration: number }; segments: { steps: { name?: string; distance: number; way_points: [number, number] }[] }[] } }) => ({
    km: f.properties.summary.distance / 1000,
    minutes: f.properties.summary.duration / 60,
    line: f.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
    steps: f.properties.segments.flatMap((s) => s.steps.map((st) => ({ ref: st.name && st.name !== "-" ? st.name : null, km: st.distance / 1000, from: st.way_points[0] }))),
  }));
}

// Google Routes API (computeRoutes). Road numbers come only inside the turn text ("Merge onto M-2"),
// which roadRefs() reads. TRAFFIC_UNAWARE keeps it on the cheapest billing tier.
// ponytail: no step `from` here: turn text names a road only where you join it, too sparse to rule out a
// plaza; the plaza's road direction still filters crossings. Add step polylines if Google routes misfire.
type GoogleRoute = {
  distanceMeters: number;
  duration: string; // "1234s"
  polyline: { encodedPolyline: string };
  legs: { steps: { distanceMeters?: number; navigationInstruction?: { instructions?: string } }[] }[];
};
const waypoint = ([latitude, longitude]: LatLng) => ({ location: { latLng: { latitude, longitude } } });

async function viaGoogle(points: LatLng[], key: string): Promise<Route[]> {
  const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.legs.steps.distanceMeters,routes.legs.steps.navigationInstruction.instructions",
    },
    body: JSON.stringify({
      origin: waypoint(points[0]),
      destination: waypoint(points.at(-1)!),
      intermediates: points.slice(1, -1).map(waypoint),
      travelMode: "DRIVE",
      routingPreference: "TRAFFIC_UNAWARE",
      computeAlternativeRoutes: points.length === 2, // Google allows alternatives only without stops
      languageCode: "en",
      units: "METRIC",
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Google Routes ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const routes: GoogleRoute[] = (await res.json()).routes ?? [];
  if (!routes.length) throw new Error("Google Routes: no route");
  return routes.slice(0, 2).map((r) => ({
    km: r.distanceMeters / 1000,
    minutes: parseInt(r.duration, 10) / 60,
    line: decodePolyline(r.polyline.encodedPolyline),
    steps: r.legs.flatMap((l) => l.steps.map((s) => ({ ref: s.navigationInstruction?.instructions ?? null, km: (s.distanceMeters ?? 0) / 1000 }))),
  }));
}
