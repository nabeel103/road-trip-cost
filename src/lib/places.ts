// Adapter: place search, worldwide, with Google Places API (New). Needs GOOGLE_MAPS_API_KEY; the key stays on the
// server. A session token groups one search + one details call into a single billed session. Details carry the
// place's country code, which sets the trip's currency and prices. Names come in the visitor's language (lang).
import type { Place } from "./data.ts";
import { inScriptOf } from "../i18n/locales.ts";
import { samplePlace, samplesOn, searchSamples } from "./samplePlaces.ts";

export type Suggestion = { id: string; main: string; secondary: string };
export class PlacesError extends Error {}

const MAX_RESULTS = 6;

async function google(path: string, init: RequestInit & { fieldMask?: string } = {}) {
  try {
    const key = process.env.GOOGLE_MAPS_API_KEY;
    if (!key) throw new Error("GOOGLE_MAPS_API_KEY is not set");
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

export async function searchPlaces(q: string, session: string, lang: string): Promise<Suggestion[]> {
  if (samplesOn()) return searchSamples(q, lang); // development without a key
  const data = await google("places:autocomplete", {
    method: "POST",
    body: JSON.stringify({ input: q, sessionToken: session, languageCode: lang }),
  });
  type Prediction = { placeId: string; text?: { text: string }; structuredFormat?: { mainText?: { text: string }; secondaryText?: { text: string } } };
  const found = ((data.suggestions ?? []) as { placePrediction?: Prediction }[])
    .flatMap((s) => (s.placePrediction ? [s.placePrediction] : []))
    .slice(0, MAX_RESULTS)
    .map((p) => ({ id: p.placeId, main: p.structuredFormat?.mainText?.text ?? p.text?.text ?? "", secondary: p.structuredFormat?.secondaryText?.text ?? "" }));
  return exactFirst(found, q);
}

// A place named exactly as typed comes first: Google may put a longer name before it ("مریوان" in Iran before "مری").
export const exactFirst = (found: Suggestion[], q: string): Suggestion[] => {
  const same = (s: Suggestion) => Number(s.main.trim().toLowerCase() === q.trim().toLowerCase());
  return [...found].sort((a, b) => same(b) - same(a)); // stable: Google's order otherwise
};

// A point picked on the map, named after the town or area it is in (Google Geocoding API, same server key).
// The place keeps the exact point picked; only its name and country come from Google.
const AREA_TYPES = ["locality", "sublocality", "postal_town", "administrative_area_level_3", "administrative_area_level_2", "administrative_area_level_1"];
export async function placeAt(lat: number, lng: number, lang: string): Promise<Place | null> {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) throw new PlacesError("Google Geocoding: GOOGLE_MAPS_API_KEY is not set");
  type Part = { long_name: string; short_name: string; types: string[] };
  let data: { status: string; results?: { address_components: Part[] }[]; error_message?: string };
  try {
    const res = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?${new URLSearchParams({ latlng: `${lat},${lng}`, language: lang, key })}`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = await res.json();
  } catch (e) {
    throw new PlacesError(`Google Geocoding: ${e instanceof Error ? e.message : e}`);
  }
  if (data.status === "ZERO_RESULTS") return null; // the sea, say
  if (data.status !== "OK") throw new PlacesError(`Google Geocoding ${data.status}: ${data.error_message ?? ""}`);
  const parts = (data.results ?? []).flatMap((r) => r.address_components);
  // One answer can name the same town in both languages: the page's own is preferred.
  const area = AREA_TYPES.map((t) => parts.filter((p) => p.types.includes(t))).map((a) => a.find((p) => inScriptOf(p.long_name, lang)) ?? a[0]).find(Boolean);
  const cc = parts.find((p) => p.types.includes("country"))?.short_name;
  if (!area) return null;
  return { name: area.long_name, lat, lng, ...(cc && /^[A-Z]{2}$/.test(cc) && { cc }) };
}

export async function placeDetails(id: string, session: string, lang: string): Promise<Place | null> {
  if (samplesOn()) return samplePlace(id, lang);
  const q = new URLSearchParams({ sessionToken: session, languageCode: lang });
  const data = await google(`places/${encodeURIComponent(id)}?${q}`, { fieldMask: "displayName,location,addressComponents" });
  if (!data.location) return null;
  type Part = { shortText?: string; types?: string[] };
  const cc = ((data.addressComponents ?? []) as Part[]).find((p) => p.types?.includes("country"))?.shortText;
  return { name: data.displayName?.text ?? "Selected place", lat: data.location.latitude, lng: data.location.longitude, id, ...(cc && /^[A-Z]{2}$/.test(cc) && { cc }) };
}
