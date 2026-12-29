// Delivery: rate limit, validate, fetch, call the use case, map errors to HTTP. No business rules here.
// Errors are keys (ErrorKey); the browser shows them in the visitor's language.
import { parseTripInput, type ErrorKey } from "@/lib/input.ts";
import { planTrip, tripStops, needsRouteTolls, MissingFuelPriceError } from "@/lib/trip.ts";
import { hasLocalData } from "@/lib/data.ts";
import { getRoutes, NoRouteError, RoutingError } from "@/lib/routing.ts";
import { getRefData } from "@/lib/refdata.ts";
import { placeHills } from "@/lib/elevation.ts";
import { rateLimiter } from "@/lib/ratelimit.ts";
import type { LatLng } from "@/lib/tolls.ts";

const limited = rateLimiter("trip", 30); // routing calls cost money: 30 trips a minute per IP

const fail = (status: number, ...errors: ErrorKey[]) => Response.json({ errors }, { status });

export async function POST(request: Request) {
  if (await limited(request)) return fail(429, "tooMany");

  let body: unknown;
  try { body = await request.json(); } catch { return fail(400, "badRequest"); }
  if (!body || typeof body !== "object") return fail(400, "badRequest");

  const parsed = parseTripInput(body as Record<string, unknown>);
  if (!parsed.ok) return fail(400, ...parsed.errors);

  try {
    const places = tripStops(parsed.input);
    const points: LatLng[] = places.map((c) => [c.lat, c.lng]);
    const [routes, ref, hills] = await Promise.all([getRoutes(points, needsRouteTolls(parsed.input)), getRefData(parsed.input.country), placeHills(places)]);
    return Response.json(planTrip(parsed.input, routes, ref, hills));
  } catch (e) {
    if (e instanceof NoRouteError) return fail(422, "noRoute");
    console.error("trip failed", e);
    if (e instanceof RoutingError) return fail(502, "routing");
    if (e instanceof MissingFuelPriceError) return hasLocalData(parsed.input.country) ? fail(503, "fuelPrice") : fail(400, "fuelPriceIn");
    return fail(500, "unknown");
  }
}
