// Delivery: the roads for the planner map and the background scene, as soon as the traveller has picked From and To.
// Body: { places: Place[] in driving order, country }. Answers { options: [{ line, at, km, minutes, road, by, land }] }
// (see routeShape, roadLand). The planner map draws every option; the 3D scene drives the one picked.
// The routes are the same cached ones /api/trip asks for (same points, same toll flag), so working out the trip
// afterwards costs no second routing call.
import { parsePlace, type ErrorKey } from "@/lib/input.ts";
import { LIMITS, hasLocalData } from "@/lib/data.ts";
import { LAND_POINTS, roadLand, roadOf, roadsApart, routeShape } from "@/lib/trip.ts";
import { getRoutes, NoRouteError, RoutingError } from "@/lib/routing.ts";
import { roadRelief } from "@/lib/elevation.ts";
import { rateLimiter } from "@/lib/ratelimit.ts";
import type { LatLng } from "@/lib/tolls.ts";

const limited = rateLimiter("route", 30); // routing calls cost money, as for /api/trip

const fail = (status: number, error: ErrorKey) => Response.json({ error }, { status });

export async function POST(request: Request) {
  if (await limited(request)) return fail(429, "tooMany");

  let body: { places?: unknown; country?: unknown };
  try { body = await request.json(); } catch { return fail(400, "badRequest"); }
  const raw = Array.isArray(body?.places) ? body.places : [];
  const places = raw.map(parsePlace);
  if (places.length < 2 || places.length > LIMITS.stops.max + 2 || places.some((p) => !p)) return fail(400, "badRequest");
  if (typeof body.country !== "string" || !/^[A-Z]{2}$/.test(body.country)) return fail(400, "badRequest");

  try {
    const valid = places.map((p) => p!);
    const points: LatLng[] = valid.map((p) => [p.lat, p.lng]);
    const routes = await getRoutes(points, !hasLocalData(body.country));
    // Every option, in the order /api/trip prices them, so a road picked on the planner map is the one priced.
    const relief = await roadRelief(routes, LAND_POINTS);
    const by = roadsApart(routes);
    const options = routes.map((r, i) => {
      const shape = routeShape(r.line, valid);
      return { ...shape, km: Math.round(r.km), minutes: Math.round(r.minutes), road: roadOf(r), by: by[i], land: roadLand(r.steps, relief[i], shape.at) };
    });
    return Response.json({ options });
  } catch (e) {
    if (e instanceof NoRouteError) return fail(422, "noRoute");
    console.error("route shape failed", e);
    return fail(e instanceof RoutingError ? 502 : 500, e instanceof RoutingError ? "routing" : "unknown");
  }
}
