// Share preview image (WhatsApp, Facebook, X): the trip's route, total and each person's share, from the same query
// string as the share link. Without a valid trip, or if pricing fails, a plain card with the app name.
// ponytail: English text only. The image renderer cannot shape Nastaliq, so a route with an Urdu place name is
// left out of the card. Bundle an Urdu-capable renderer if Urdu previews matter.
import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { currencyOf, type Place } from "@/lib/data.ts";
import { placeHills } from "@/lib/elevation.ts";
import { withCurrency } from "@/i18n/locales.ts";
import { fromQuery, parseTripInput } from "@/lib/input.ts";
import { pickedRoad, planTrip, tripStops, needsRouteTolls } from "@/lib/trip.ts";
import { getRoutes } from "@/lib/routing.ts";
import { getRefData } from "@/lib/refdata.ts";
import { rateLimiter } from "@/lib/ratelimit.ts";
import { DICTS } from "@/i18n/index.ts";
import type { LatLng } from "@/lib/tolls.ts";

const limited = rateLimiter("og", 30);
const t = DICTS.en;
const SIZE = { width: 1200, height: 630 };
const latinName = (p: Place) => (/^[\x20-\x7E]+$/.test(p.name) ? p.name : null);

async function summary(query: URLSearchParams) {
  const parsed = parseTripInput(fromQuery(query));
  if (!parsed.ok) return null;
  const places = tripStops(parsed.input);
  const points: LatLng[] = places.map((c) => [c.lat, c.lng]);
  const [routes, ref, hills] = await Promise.all([getRoutes(points, needsRouteTolls(parsed.input)), getRefData(parsed.input.country), placeHills(places)]);
  const { input, options } = planTrip(parsed.input, routes, ref, hills);
  // The same road the link opens on, so the picture, the message and the page show one total.
  const { total, perPerson, lines } = options[pickedRoad(options, query.get("road"))].result;
  const names = tripStops(input).map(latinName);
  return {
    route: names.every(Boolean) ? names.join(" → ") : null,
    fuel: withCurrency(t, currencyOf(input.country)).rs(lines.find((l) => l.category === "fuel")!.amount),
    total: withCurrency(t, currencyOf(input.country)).rs(total),
    perPerson: withCurrency(t, currencyOf(input.country)).rs(perPerson),
    who: `${t.people(input.travellers)}, ${t.nightsLabel(input.nights).toLowerCase()}`,
  };
}

export async function GET(request: NextRequest) {
  let s: Awaited<ReturnType<typeof summary>> = null;
  if (!(await limited(request))) {
    try { s = await summary(request.nextUrl.searchParams); } catch (e) { console.error("og summary failed", e); }
  }
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#0c4a5b", color: "#ffffff", fontSize: 36 }}>
        <div style={{ display: "flex", fontSize: 34, opacity: 0.85 }}>{t.appName}</div>
        {s ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {s.route && <div style={{ display: "flex", fontSize: 58, fontWeight: 700 }}>{s.route}</div>}
            <div style={{ display: "flex", fontSize: 92, fontWeight: 700, color: "#ffc22e" }}>{s.total}</div>
            <div style={{ display: "flex" }}>{`Fuel ${s.fuel}, ${t.each(s.perPerson)}, ${s.who}`}</div>
          </div>
        ) : (
          <div style={{ display: "flex", fontSize: 64, fontWeight: 700, maxWidth: 900 }}>{t.meta.title}</div>
        )}
        <div style={{ display: "flex", fontSize: 28, opacity: 0.75 }}>{t.og.footer}</div>
      </div>
    ),
    // The trip's price can change with fuel prices, so previews are cached for a day, not forever.
    { ...SIZE, headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
