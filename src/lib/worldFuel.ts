// Average petrol and diesel prices outside the home country, from OpenVan.camp's free API (no key; CC BY 4.0: a visible
// link beside the prices, FuelCredit in components/ui.tsx). Docs: https://openvan.camp/en/developers
import { currencyOf, daysSince, hasLocalData, type FuelPrice } from "./data.ts";

export const WORLD_FUEL_HOME = "https://openvan.camp/";
const GRADES = [["petrol", "gasoline"], ["diesel", "diesel"]] as const;
const LITRES: Record<string, number> = { liter: 1, gallon: 3.785411784, imperial_gallon: 4.54609 };
const MAX_AGE_DAYS = 14; // refreshed about weekly; older than this, the traveller's own price is better

// Prices per litre by country code. Left out: old or excluded figures, a unit we don't know, and a currency other than
// the one the app shows for the country (some figures come in dollars, or under a code that isn't a country's).
export function worldPrices(body: unknown, now = new Date()): Record<string, FuelPrice[]> {
  const data = (body as { data?: unknown } | null)?.data;
  const out: Record<string, FuelPrice[]> = {};
  for (const [cc, c] of Object.entries(data && typeof data === "object" ? data : {})) {
    const day = typeof c?.fetched_at === "string" ? c.fetched_at.slice(0, 10) : "";
    if (hasLocalData(cc) || c?.is_excluded || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !(daysSince(day, now) <= MAX_AGE_DAYS)) continue;
    const prices = GRADES.flatMap(([fuel, grade]): FuelPrice[] => {
      const price = c.prices?.[grade], litres = LITRES[c.units?.[grade] ?? c.unit], currency = c.currencies?.[grade] ?? c.currency;
      if (typeof price !== "number" || !(price > 0) || !litres || !currency || currency !== currencyOf(cc)) return [];
      return [{ fuel, price: Number((price / litres).toFixed(4)), effectiveFrom: day, source: "OpenVan.camp", sourceUrl: WORLD_FUEL_HOME, average: true }];
    });
    if (prices.length) out[cc] = prices;
  }
  if (!Object.keys(out).length) throw new Error("OpenVan.camp: no usable prices");
  return out;
}

export async function fetchWorldFuel(): Promise<Record<string, FuelPrice[]>> {
  const res = await fetch("https://openvan.camp/api/fuel/prices", { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`OpenVan.camp: HTTP ${res.status}`);
  return worldPrices(await res.json());
}
