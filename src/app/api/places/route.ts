// Delivery: place search (?q=) and place details (?id=). Validates input, rate-limits, maps errors to HTTP.
// Errors are keys (ErrorKey); the browser shows them in the visitor's language.
import type { NextRequest } from "next/server";
import { placeDetails, searchPlaces, PlacesError } from "@/lib/places.ts";
import { rateLimiter } from "@/lib/ratelimit.ts";
import type { ErrorKey } from "@/lib/input.ts";

const limited = rateLimiter("places", 90); // typing sends a request per pause, so allow more than /api/trip
const SESSION = /^[A-Za-z0-9-]{8,64}$/;
const PLACE_ID = /^[A-Za-z0-9_:-]{1,300}$/;

const fail = (status: number, error: ErrorKey) => Response.json({ error }, { status });

export async function GET(request: NextRequest) {
  if (await limited(request)) return fail(429, "tooMany");
  const params = request.nextUrl.searchParams;
  const session = params.get("session") ?? "";
  if (!SESSION.test(session)) return fail(400, "badRequest");

  try {
    const id = params.get("id");
    if (id != null) {
      if (!PLACE_ID.test(id)) return fail(400, "badRequest");
      const place = await placeDetails(id, session);
      return place ? Response.json({ place }) : fail(404, "placeNotFound");
    }
    const q = (params.get("q") ?? "").trim();
    if (q.length < 2 || q.length > 100) return Response.json({ suggestions: [] });
    return Response.json({ suggestions: await searchPlaces(q, session) });
  } catch (e) {
    console.error("places failed", e);
    if (e instanceof PlacesError) return fail(502, "placesDown");
    return fail(500, "unknown");
  }
}
