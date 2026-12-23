// Adapter: driving routes from Google Routes, OpenRouteService or OSRM, converted to the use case's RouteData.
import { roadRefs, type LatLng, type RouteToll } from "./tolls.ts";
import { decodePolyline } from "./polyline.ts";
import { MOTORWAY_VIAS, MOTORWAY_DETOUR, kmBetween } from "./data.ts";
import { getJSON, setJSON } from "./store.ts";
import { hillShare } from "./elevation.ts";
import type { RouteData as Route } from "./trip.ts";

const CACHE_TTL_SEC = 7 * 24 * 3600; // roads rarely change; a week keeps routing bills down
const MAX_OPTIONS = 3; // Google gives at most 3 (and none with stops); the motorway option may take the last place

export class RoutingError extends Error {}
// The service answered: there is no road between these places (a sea in between, say). Trying again will not help.
export class NoRouteError extends RoutingError {}

// Points in order, [lat, lng]. Returns up to MAX_OPTIONS route options (alternatives exist only for a plain A-to-B trip).
// Provider: Google Routes when GOOGLE_MAPS_API_KEY is set, else OpenRouteService (ORS_API_KEY),
// else the public OSRM demo server: development only, refused in production unless ALLOW_DEMO_ROUTING is set.
// Cached in the shared store (src/lib/store.ts) by the exact points.
// tolls: also ask for the provider's toll estimate (Google only; it bills that at a higher tier, so only where we
// hold no toll data). The motorway option is for the home country's motorways, so it is skipped then.
export async function getRoutes(points: LatLng[], tolls = false): Promise<Route[]> {
  const key = `routes3:${tolls ? "tolls2:" : ""}${points.map((p) => p.join(",")).join(";")}`;
  const hit = await getJSON<Route[]>(key);
  if (hit) return hit;
  const { GOOGLE_MAPS_API_KEY: google, ORS_API_KEY: ors, NODE_ENV, ALLOW_DEMO_ROUTING } = process.env;
  if (!google && !ors && NODE_ENV === "production" && !ALLOW_DEMO_ROUTING) {
    console.error("No routing key: set GOOGLE_MAPS_API_KEY or ORS_API_KEY (the OSRM demo server is not for production)");
    throw new RoutingError("no routing key");
  }
  const fetchRoutes = (p: LatLng[]) => (google ? viaGoogle(p, google, tolls) : ors ? viaOrs(p, ors) : viaOsrm(p));
  let routes: Route[];
  try {
    routes = tolls ? await fetchRoutes(points) : await withMotorwayOption(points, await fetchRoutes(points), fetchRoutes);
  } catch (e) {
    throw e instanceof RoutingError ? e : new RoutingError(e instanceof Error ? e.message : String(e));
  }
  // How much of each road climbs, for the hill fuel extra (never fails: 0 without elevation data).
  routes = await Promise.all(routes.map(async (r) => ({ ...r, hillShare: await hillShare(r.line, r.km) })));
  await setJSON(key, routes, CACHE_TTL_SEC);
  return routes;
}

// Routing services often offer only the shortest road (GT Road, say) for trips most people drive on a motorway.
// For a plain A-to-B trip with no motorway option, ask once more through the nearest motorway point.
export async function withMotorwayOption(points: LatLng[], routes: Route[], fetchRoutes: (p: LatLng[]) => Promise<Route[]>): Promise<Route[]> {
  const usesMotorway = (r: Route) => r.steps.some((s) => roadRefs(s.ref).some((ref) => ref.startsWith("M-")));
  if (points.length !== 2 || routes.some(usesMotorway)) return routes;
  const via = bestMotorwayVia(points[0], points[1]);
  if (!via) return routes;
  try {
    const [forced] = await fetchRoutes([points[0], [via.lat, via.lng], points[1]]);
    return forced && usesMotorway(forced) ? [...routes.slice(0, MAX_OPTIONS - 1), forced] : routes;
  } catch (e) {
    console.error("motorway option failed", e); // the direct routes still answer the trip
    return routes;
  }
}

// The motorway point with the smallest detour, if any is within MOTORWAY_DETOUR of the direct distance.
export function bestMotorwayVia([aLat, aLng]: LatLng, [bLat, bLng]: LatLng) {
  const a = { lat: aLat, lng: aLng }, b = { lat: bLat, lng: bLng };
  const direct = kmBetween(a, b);
  return MOTORWAY_VIAS
    .map((v) => ({ ...v, ratio: (kmBetween(a, v) + kmBetween(v, b)) / direct }))
    .filter((v) => v.ratio <= MOTORWAY_DETOUR)
    .sort((x, y) => x.ratio - y.ratio)[0] ?? null;
}

async function viaOsrm(points: LatLng[]): Promise<Route[]> {
  const coords = points.map(([lat, lng]) => `${lng},${lat}`).join(";");
  const alt = points.length === 2 ? "&alternatives=true" : "";
  const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=true${alt}`, { signal: AbortSignal.timeout(15000) });
  const data = await res.json().catch(() => ({}));
  if (data.code === "NoRoute") throw new NoRouteError("OSRM: no route"); // sent with HTTP 400
  if (!res.ok) throw new Error(`OSRM ${res.status}`);
  if (data.code !== "Ok" || !data.routes?.length) throw new Error(`OSRM: ${data.code}`);
  type Step = { ref?: string; name?: string; distance: number; geometry: { coordinates: unknown[] } };
  return data.routes.slice(0, MAX_OPTIONS).map((r: { distance: number; duration: number; geometry: { coordinates: [number, number][] }; legs: { steps: Step[] }[] }) => {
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
  if (points.length === 2) body.alternative_routes = { target_count: MAX_OPTIONS, share_factor: 0.6, weight_factor: 1.6 };
  const res = await fetch("https://api.openrouteservice.org/v2/directions/driving-car/geojson", {
    method: "POST",
    headers: { Authorization: key, "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  if (res.status === 404) throw new NoRouteError("ORS: no route"); // also a place too far from any road
  if (!res.ok) throw new Error(`ORS ${res.status}`);
  const features = (await res.json()).features ?? [];
  if (!features.length) throw new NoRouteError("ORS: no route");
  return features.slice(0, MAX_OPTIONS).map((f: { geometry: { coordinates: [number, number][] }; properties: { summary: { distance: number; duration: number }; segments: { steps: { name?: string; distance: number; way_points: [number, number] }[] }[] } }) => ({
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
  travelAdvisory?: { tollInfo?: { estimatedPrice?: { currencyCode: string; units?: string; nanos?: number }[] } };
  warnings?: string[]; // in languageCode (en)
  description?: string; // the main road or roads: "A9"
};
const waypoint = ([latitude, longitude]: LatLng) => ({ location: { latLng: { latitude, longitude } } });

// Google's toll answer. A price = the toll. No price = tolls, price unknown, if there is a tollInfo or only the
// warning "This route has tolls." (all Google sends for France and Italy, say). Neither = no tolls.
export function googleToll(r: Pick<GoogleRoute, "travelAdvisory" | "warnings">): RouteToll {
  const info = r.travelAdvisory?.tollInfo;
  if (!info && !r.warnings?.some((w) => /\btolls?\b/i.test(w))) return null;
  const [p] = info?.estimatedPrice ?? [];
  return p ? { amount: Number(p.units ?? 0) + (p.nanos ?? 0) / 1e9, currency: p.currencyCode } : { amount: null, currency: "" };
}

const FIELDS = "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.legs.steps.distanceMeters,routes.legs.steps.navigationInstruction.instructions";

async function viaGoogle(points: LatLng[], key: string, tolls: boolean): Promise<Route[]> {
  const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": tolls ? `${FIELDS},routes.travelAdvisory.tollInfo,routes.warnings,routes.description` : FIELDS,
    },
    body: JSON.stringify({
      ...(tolls && { extraComputations: ["TOLLS"] }),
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
  if (!routes.length) throw new NoRouteError("Google Routes: no route");
  return routes.slice(0, MAX_OPTIONS).map((r) => ({
    km: r.distanceMeters / 1000,
    minutes: parseInt(r.duration, 10) / 60,
    line: decodePolyline(r.polyline.encodedPolyline),
    steps: r.legs.flatMap((l) => l.steps.map((s) => ({ ref: s.navigationInstruction?.instructions ?? null, km: (s.distanceMeters ?? 0) / 1000 }))),
    ...(tolls && { toll: googleToll(r), name: r.description?.replaceAll(" and ", " / ") }), // no English word on the Urdu page
  }));
}
