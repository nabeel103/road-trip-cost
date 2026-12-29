// Adapter: place search, worldwide, with Google Places API (New). Needs GOOGLE_MAPS_API_KEY; the key stays on the
// server. A session token groups one search + one details call into a single billed session. Details carry the
// place's country code, which sets the trip's currency and prices. Names come in the visitor's language (lang).
import type { Place } from "./data.ts";
import { LOCALES, inScriptOf, type Locale } from "../i18n/locales.ts";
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

// The towns around a point, nearest first, named in every language of the site. For a place whose own point has no
// road (src/lib/routing.ts): Google puts "Hunza" on a mountainside.
export type Town = { lat: number; lng: number; names: Record<Locale, string> };
const TOWNS = { max: 8, radius: 50_000 }; // metres; 50 km is the most Google allows
export async function townsNear(lat: number, lng: number): Promise<Town[]> {
  type Found = { id: string; displayName?: { text: string }; location: { latitude: number; longitude: number } };
  const lists = await Promise.all(LOCALES.map(async (languageCode) => ((await google("places:searchNearby", {
    method: "POST",
    fieldMask: "places.id,places.displayName,places.location",
    body: JSON.stringify({ includedTypes: ["locality"], maxResultCount: TOWNS.max, rankPreference: "DISTANCE", languageCode, locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius: TOWNS.radius } } }),
  })).places ?? []) as Found[]));
  const seen = new Set<string>(); // Google lists some towns twice
  return lists[0].flatMap((p) => {
    const { latitude, longitude } = p.location, spot = `${latitude.toFixed(3)},${longitude.toFixed(3)}`;
    if (!p.displayName || seen.has(spot)) return [];
    seen.add(spot);
    const own = p.displayName.text;
    const names = Object.fromEntries(LOCALES.map((l, i) => [l, lists[i].find((x) => x.id === p.id)?.displayName?.text ?? own])) as Record<Locale, string>;
    return [{ lat: latitude, lng: longitude, names }];
  });
}

// A point picked on the map, named after the town or area it is in (Google Geocoding API, same server key).
// The place keeps the exact point picked; only its name and country come from Google.
const AREA_TYPES = ["locality", "sublocality", "postal_town", "administrative_area_level_3", "administrative_area_level_2", "administrative_area_level_1"];
// area: the same with the part of the city before it ("Gulberg III, Lahore"), where there is one in the page's language.
export async function placeAt(lat: number, lng: number, lang: string): Promise<(Place & { area?: string }) | null> {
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
  // Some Urdu names already carry the city ("کلفٹن، کراچی"): only the part before the comma is wanted.
  const part = parts.find((p) => p.types.includes("sublocality_level_1") && inScriptOf(p.long_name, lang))?.long_name.split(/[,،]/)[0].trim();
  return { name: area.long_name, lat, lng, ...(part && part !== area.long_name && { area: `${part}${lang === "ur" ? "، " : ", "}${area.long_name}` }), ...(cc && /^[A-Z]{2}$/.test(cc) && { cc }) };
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
