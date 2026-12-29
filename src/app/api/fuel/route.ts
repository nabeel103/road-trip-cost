// Current fuel prices in a country (?country=DE, else the home country) for the questions screen, read at request time: OGRA revises them often.
import { getRefData } from "@/lib/refdata.ts";
import { rateLimiter } from "@/lib/ratelimit.ts";

const limited = rateLimiter("fuel", 60);

export async function GET(request: Request) {
  if (await limited(request)) return Response.json({ fuel: [] }, { status: 429 });
  const country = new URL(request.url).searchParams.get("country") ?? undefined;
  if (country != null && !/^[A-Z]{2}$/.test(country)) return Response.json({ fuel: [] }, { status: 400 });
  try {
    // ponytail: loads toll data too; add a fuel-only query if this endpoint gets busy.
    const { fuel } = await getRefData(country);
    return Response.json({ fuel });
  } catch (e) {
    console.error("fuel prices failed", e);
    return Response.json({ fuel: [] }, { status: 503 });
  }
}
