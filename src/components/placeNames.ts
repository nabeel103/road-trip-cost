"use client";
// Trips made on the other language's page, or before links carried a country: asks the place search again for the
// names in this page's language and for the start's country. A trip that needs neither makes no request.
import { fromQuery, parseTripInput, toQuery, type TripInput } from "@/lib/input.ts";
import { hasPlace, type Place } from "@/lib/data.ts";
import { inScriptOf, type Locale } from "@/i18n/locales.ts";
import type { RecentTrip } from "./recent";

// By Google's id where the link has one, else by the point (pins on the map, older links). null = no such place.
type Found = Place & { area?: string };
const asked = new Map<string, Promise<Found | null>>(); // each place once a visit in each language
function lookUp(p: Place, lang: Locale): Promise<Found | null> {
  const key = `${lang} ${p.id ?? `${p.lat},${p.lng}`}`, before = asked.get(key);
  if (before) return before;
  const now = ask(p, lang);
  asked.set(key, now);
  now.catch(() => asked.delete(key)); // the search was down: worth another try
  return now;
}
async function ask(p: Place, lang: Locale): Promise<Found | null> {
  const where: Record<string, string> = p.id ? { id: p.id } : { at: `${p.lat},${p.lng}` };
  const res = await fetch(`/api/places?${new URLSearchParams({ ...where, session: crypto.randomUUID(), lang })}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`place look-up ${res.status}`);
  return (await res.json()).place;
}

// A place from a link has no country; one that becomes the start needs it. The place as it is if it can't be told.
export async function withCountry(p: Place, lang: Locale): Promise<Place> {
  try { const cc = (await lookUp(p, lang))?.cc; return cc ? { ...p, cc } : p; } catch (e) { console.error("place country failed", e); return p; }
}

// The trip with its places named in lang, and the start's country (null when it can't be told).
// hasCountry: the link said which country it is; if not, the start is looked up. Throws if the search is down.
export async function checkPlaces(trip: TripInput, lang: Locale, hasCountry: boolean): Promise<{ trip: TripInput; country: string | null }> {
  let country: string | null = hasCountry ? trip.country : null;
  const check = async (p: Place, isStart = false): Promise<Place> => {
    if (!hasPlace(p)) return p;
    const rename = !inScriptOf(p.name, lang);
    if (!rename && !(isStart && !hasCountry)) return p;
    const found = await lookUp(p, lang);
    if (isStart && !hasCountry) country = found?.cc ?? null;
    // Google has no Urdu name for many places abroad: then the name stays as it was picked.
    // One named with its area ("Gulberg III, Lahore", the visitor's own location) keeps it.
    return rename && found && inScriptOf(found.name, lang) ? { ...p, name: (/[,،]/.test(p.name) && found.area) || found.name } : p;
  };
  const [from, to, ...stops] = await Promise.all([check(trip.from, true), check(trip.to), ...trip.stops.map((s) => check(s))]);
  return { trip: { ...trip, from, to, stops }, country };
}

// A saved trip for this page's language. One saved without a country that turns out to be abroad was priced with
// Pakistan's figures: its amount is dropped, and opening it asks for the prices there.
export async function refreshRecent(r: RecentTrip, lang: Locale): Promise<RecentTrip> {
  const saved = new URLSearchParams(r.q), parsed = parseTripInput(fromQuery(saved));
  if (!parsed.ok) return { ...r, lang };
  const { trip, country } = await checkPlaces(parsed.input, lang, saved.has("country"));
  const wrong = country != null && country !== trip.country;
  const q = new URLSearchParams(toQuery(trip));
  if (wrong || country == null) q.delete("country");
  const road = saved.get("road");
  if (road != null) q.set("road", road);
  return { ...r, q: q.toString(), perPerson: wrong ? null : r.perPerson, lang };
}
