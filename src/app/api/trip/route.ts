// Delivery: rate limit, validate, fetch, call the use case, map errors to HTTP. No business rules here.
// Errors are keys (ErrorKey); the browser shows them in the visitor's language.
import { parseTripInput, type ErrorKey } from "@/lib/input.ts";
import { planTrip, tripStops, MissingFuelPriceError } from "@/lib/trip.ts";
import { getRoutes, RoutingError } from "@/lib/routing.ts";
import { getRefData, RefDataError } from "@/lib/refdata.ts";
import { rateLimiter } from "@/lib/ratelimit.ts";
import type { LatLng } from "@/lib/tolls.ts";

const limited = rateLimiter(30); // routing calls cost money: 30 trips a minute per IP

const fail = (status: number, ...errors: ErrorKey[]) => Response.json({ errors }, { status });

export async function POST(request: Request) {
  if (limited(request)) return fail(429, "tooMany");

  let body: unknown;
  try { body = await request.json(); } catch { return fail(400, "badRequest"); }
  if (!body || typeof body !== "object") return fail(400, "badRequest");

  const parsed = parseTripInput(body as Record<string, unknown>);
  if (!parsed.ok) return fail(400, ...parsed.errors);

  try {
    const points: LatLng[] = tripStops(parsed.input).map((c) => [c.lat, c.lng]);
    const [routes, ref] = await Promise.all([getRoutes(points), getRefData()]);
    return Response.json(planTrip(parsed.input, routes, ref));
  } catch (e) {
    console.error("trip failed", e);
    if (e instanceof RoutingError) return fail(502, "routing");
    if (e instanceof RefDataError) return fail(503, "refData");
    if (e instanceof MissingFuelPriceError) return fail(503, "fuelPrice");
    return fail(500, "unknown");
  }
}
