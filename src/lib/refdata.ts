// Adapter: loads changing reference figures (fuel prices, tolls).
// Tolls: from Supabase when SUPABASE_URL and SUPABASE_ANON_KEY are set (edit rows in the table editor), otherwise SEED.
// Fuel at home: the newest of the OilPrices.pk API (fuel.ts) and those stored figures. Abroad: country averages (worldFuel.ts).
// Converts Supabase's snake_case rows into domain types here, so row shapes never leak inward.
import { HOME_COUNTRY, hasLocalData, type FuelPrice, type FuelType, type RefData, type TollRoad, type VehicleClass } from "./data.ts";
import { cacheLife } from "next/cache";
import { fetchFuelPrices, newestPerFuel } from "./fuel.ts";
import { fetchWorldFuel } from "./worldFuel.ts";
import plazaSeed from "./plazas.seed.json" with { type: "json" };

// July 10, 2026 car rates. verifiedOn is set only when two independent reports state the figure as a car rate;
// the NHA site blocks automated access, so check against the notification when it is available.
// Lengths: Wikipedia "Motorways of Pakistan" (M-2 uses its tolled length, 1,430 ÷ Rs 3.98/km).
const JULY_2026 = "https://www.pakwheels.com/blog/nha-revised-motorway-toll-rates-pakistan-2026/";
const motorway = (ref: string, name: string, lengthKm: number, car: number, verified: boolean, wagon?: number): TollRoad => ({
  ref, name, lengthKm, fares: { car, ...(wagon && { wagon }) }, verifiedOn: verified ? "2026-07-10" : null, sourceUrl: JULY_2026,
});
export const PLAZA_FARE_URL = JULY_2026;
export const MOTORWAY_LENGTHS_URL = "https://en.wikipedia.org/wiki/Motorways_of_Pakistan";
// Plazas with a rate of their own. Phulgran is the Murree Expressway's (E-75): NHA's notification, seen by Geo
// Fact Check, has cars and wagons at Rs 300 each way; PakWheels lists the same figure.
const PLAZA_FARES: Record<string, Pick<RefData["plazas"][number], "fares" | "verifiedOn" | "sourceUrl"> | undefined> = {
  "osm-2420346778": { fares: { car: 300, wagon: 300 }, verifiedOn: "2026-07-10", sourceUrl: "https://www.geo.tv/latest/677462-fact-check-no-new-tax-imposed-on-entry-to-murree" },
};
const BARRIER_CAR_FARE = 100; // national highway barrier plaza, July 2026 (reported, not yet per-plaza verified)

const SEED: RefData = {
  fuel: [
    { fuel: "petrol", price: 306, effectiveFrom: "2026-12-30", source: "OGRA", sourceUrl: "https://www.ogra.org.pk/download/19682?lang=en" },
    { fuel: "diesel", price: 313, effectiveFrom: "2026-12-30", source: "OGRA", sourceUrl: "https://www.ogra.org.pk/download/19682?lang=en" },
  ],
  roads: [
    { ...motorway("M-2", "M-2 Lahore–Islamabad Motorway", 359, 1430, true, 2390), sourceUrl: "https://www.dawn.com/news/2013174" }, // Dawn + PakWheels
    motorway("M-1", "M-1 Islamabad–Peshawar Motorway", 155, 700, true),
    motorway("M-3", "M-3 Lahore–Abdul Hakeem Motorway", 230, 1000, true),
    motorway("M-4", "M-4 Pindi Bhattian–Multan Motorway", 309, 1350, true),
    motorway("M-5", "M-5 Multan–Sukkur Motorway", 392, 1500, true),
    motorway("M-14", "M-14 Hakla–D.I. Khan Motorway", 285, 800, false),
    // The Hazara Motorway: maps call it M-15, the toll reports still E-35. Their rate is for Hasan Abdal–Mansehra,
    // about 100 km; none is reported for Mansehra–Thakot, so it stays an estimate.
    motorway("M-15", "M-15 Hasan Abdal–Mansehra (Hazara Motorway)", 100, 400, false),
  ],
  // Barrier plaza locations from OpenStreetMap (scripts/sync-osm-plazas.mjs), standard rate, estimates.
  plazas: plazaSeed.map((p) => ({ ...p, axisDeg: p.axisDeg ?? null, headingDeg: null, fares: { car: BARRIER_CAR_FARE }, verifiedOn: null, sourceUrl: `https://www.openstreetmap.org/node/${p.id.slice(4)}`, ...PLAZA_FARES[p.id] })),
};

type FuelRow = { fuel_type: FuelType; price_per_l: number | string; effective_from: string; source: string; source_url: string };
type Fares = { car_fare: number | string | null; wagon_fare: number | string | null };
type RoadRow = Fares & { ref: string; name: string; length_km: number | string; verified_on: string | null; source_url: string | null };
type PlazaRow = Fares & { id: string; name: string; road: string; lat: number | string; lng: number | string; heading_deg: number | string | null; axis_deg: number | string | null; verified_on: string | null; source_url: string | null; active: boolean };

const fares = (r: Fares): Partial<Record<VehicleClass, number>> => ({
  ...(r.car_fare != null && { car: Number(r.car_fare) }),
  ...(r.wagon_fare != null && { wagon: Number(r.wagon_fare) }),
});

// Cached for about a minute (cacheLife "minutes"): a fuel price edited in Supabase shows within a minute, and a
// busy minute costs 3 Supabase reads instead of 3 per trip.
// A stored fuel price dated the same day as the API's, or later, wins: that is how to correct one by hand.
// If Supabase and the API are down, the seed figures answer instead: every figure still shows its own date, and the result
// warns when a fuel price is old (FUEL_STALE_DAYS), so nothing is passed off as current.
async function homeData(): Promise<RefData> {
  "use cache";
  cacheLife("minutes");
  const [stored, live] = await Promise.all([storedData(), liveFuel()]);
  return { ...stored, fuel: newestPerFuel([...stored.fuel, ...live]) };
}

// The figures for a trip that starts in this country. Tolls are the home country's: planTrip uses them only there.
export async function getRefData(country = HOME_COUNTRY): Promise<RefData> {
  if (hasLocalData(country)) return homeData();
  const [home, world] = await Promise.all([homeData(), worldFuel()]);
  return { ...home, fuel: Object.hasOwn(world, country) ? world[country] : [] };
}

// OpenVan refreshes about weekly and caches for 6 hours; after a failure, asked again in about a minute.
async function worldFuel(): Promise<Record<string, FuelPrice[]>> {
  "use cache";
  try {
    const prices = await fetchWorldFuel();
    cacheLife({ stale: 300, revalidate: 21_600, expire: 172_800 });
    return prices;
  } catch (e) {
    cacheLife("minutes");
    console.error("World fuel prices unavailable, travellers enter their own", e);
    return {};
  }
}

// Asked every 15 minutes (OGRA changes prices once a day at most); after a failure, again in about a minute.
async function liveFuel(): Promise<FuelPrice[]> {
  "use cache";
  try {
    const prices = await fetchFuelPrices();
    cacheLife({ stale: 300, revalidate: 900, expire: 3600 });
    return prices;
  } catch (e) {
    cacheLife("minutes");
    console.error("Fuel price API unavailable, using stored prices", e);
    return [];
  }
}

async function storedData(): Promise<RefData> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) return SEED;
  try {
    return await fromSupabase(url, key);
  } catch (e) {
    console.error("Supabase unavailable, using seed data", e);
    return SEED;
  }
}

async function fromSupabase(url: string, key: string): Promise<RefData> {
  const get = async <T,>(table: string): Promise<T[]> => {
    const res = await fetch(`${url}/rest/v1/${table}?select=*`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`Supabase ${table}: HTTP ${res.status}`);
    return res.json();
  };
  const [fuel, roads, plazas] = await Promise.all([get<FuelRow>("fuel_prices"), get<RoadRow>("toll_roads"), get<PlazaRow>("toll_plazas")]);
  if (!fuel.length) throw new Error("Supabase fuel_prices is empty");

  return {
    fuel: fuel.map((f) => ({ fuel: f.fuel_type, price: Number(f.price_per_l), effectiveFrom: f.effective_from, source: f.source, sourceUrl: f.source_url })),
    roads: roads.map((r) => ({ ref: r.ref, name: r.name, lengthKm: Number(r.length_km), fares: fares(r), verifiedOn: r.verified_on, sourceUrl: r.source_url })),
    plazas: plazas
      .filter((p) => p.active)
      .map((p) => ({
        id: p.id, name: p.name, road: p.road, lat: Number(p.lat), lng: Number(p.lng),
        headingDeg: p.heading_deg == null ? null : Number(p.heading_deg),
        axisDeg: p.axis_deg == null ? null : Number(p.axis_deg),
        fares: fares(p), verifiedOn: p.verified_on, sourceUrl: p.source_url,
      })),
  };
}
