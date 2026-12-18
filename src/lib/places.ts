// Adapter: place search, worldwide. Google Places API (New) when GOOGLE_MAPS_API_KEY is set, otherwise the built-in
// (Pakistan) city list. The key stays on the server. A session token groups one search + one details call into a
// single billed session. Details carry the place's country code, which sets the trip's currency and prices.
import { CITIES, HOME_COUNTRY, cityPlace, type Place } from "./data.ts";

export type Suggestion = { id: string; main: string; secondary: string };
export class PlacesError extends Error {}

const CITY_PREFIX = "city:";
const MAX_RESULTS = 6;

const cityMatches = (q: string): Suggestion[] => {
  const s = q.trim().toLowerCase();
  return CITIES.filter((c) => c.name.toLowerCase().includes(s))
    .slice(0, MAX_RESULTS)
    .map((c) => ({ id: CITY_PREFIX + c.id, main: c.name, secondary: "Pakistan" }));
};

async function google(path: string, key: string, init: RequestInit & { fieldMask?: string } = {}) {
  try {
    const res = await fetch(`https://places.googleapis.com/v1/${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": key, ...(init.fieldMask && { "X-Goog-FieldMask": init.fieldMask }) },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return await res.json();
  } catch (e) {
    throw new PlacesError(`Google Places ${path.split("?")[0]}: ${e instanceof Error ? e.message : e}`);
  }
}

export async function searchPlaces(q: string, session: string): Promise<Suggestion[]> {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return cityMatches(q);
  const data = await google("places:autocomplete", key, {
    method: "POST",
    body: JSON.stringify({ input: q, sessionToken: session }),
  });
  type Prediction = { placeId: string; text?: { text: string }; structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } } };
  return ((data.suggestions ?? []) as { placePrediction?: Prediction }[])
    .flatMap((s) => (s.placePrediction ? [s.placePrediction] : []))
    .slice(0, MAX_RESULTS)
    .map((p) => ({ id: p.placeId, main: p.structuredFormat?.mainText?.text ?? p.text?.text ?? "", secondary: p.structuredFormat?.secondaryText?.text ?? "" }));
}

export async function placeDetails(id: string, session: string): Promise<Place | null> {
  if (id.startsWith(CITY_PREFIX)) { const c = cityPlace(id.slice(CITY_PREFIX.length)); return c ? { ...c, cc: HOME_COUNTRY } : null; }
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return null;
  const data = await google(`places/${encodeURIComponent(id)}?sessionToken=${encodeURIComponent(session)}`, key, { fieldMask: "displayName,location,addressComponents" });
  if (!data.location) return null;
  type Part = { shortText?: string; types?: string[] };
  const cc = ((data.addressComponents ?? []) as Part[]).find((p) => p.types?.includes("country"))?.shortText;
  return { name: data.displayName?.text ?? "Selected place", lat: data.location.latitude, lng: data.location.longitude, ...(cc && /^[A-Z]{2}$/.test(cc) && { cc }) };
}
