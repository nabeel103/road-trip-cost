// OGRA's petrol and diesel prices from OilPrices.pk's free API (no key; CC BY 4.0: credit with a link, which the
// footer and the sources page carry). Docs: https://oilprices.pk/fuel-price-api-pakistan
// Uses price-history, not /api/latest: latest has one date for all fuels, history has each fuel's own.
import type { FuelPrice, FuelType } from "./data.ts";

export const FUEL_API_HOME = "https://oilprices.pk";
const PRODUCTS = [["petrol", "Petrol"], ["diesel", "Diesel"]] as const;
const PLAUSIBLE = { min: 50, max: 2000 }; // rupees a litre: outside this it is a misread, not a price

// Pakistan is UTC+5 all year. OGRA publishes the evening before, so a price can be dated tomorrow.
export const todayInPakistan = (now = new Date()) => new Date(now.getTime() + 5 * 3_600_000).toISOString().slice(0, 10);

// The newest usable price in the API's answer that is already in effect. Null when there is none.
export function currentPrice(rows: unknown, fuel: FuelType, today: string): FuelPrice | null {
  if (!Array.isArray(rows)) return null;
  let best: FuelPrice | null = null;
  for (const r of rows) {
    const date = r?.effectiveDate, price = r?.pricePkr;
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) continue;
    if (typeof price !== "number" || !(price >= PLAUSIBLE.min && price <= PLAUSIBLE.max) || r.unit !== "litre") continue;
    if (!best || date > best.effectiveFrom) best = { fuel, price, effectiveFrom: date, source: "OGRA via OilPrices.pk", sourceUrl: FUEL_API_HOME };
  }
  return best;
}

// One price per fuel, the newest; on the same date the one listed first.
export const newestPerFuel = (prices: FuelPrice[]) =>
  [...prices]
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
    .filter((f, i, all) => all.findIndex((x) => x.fuel === f.fuel) === i)
    .sort((a, b) => b.fuel.localeCompare(a.fuel)); // petrol before diesel

export async function fetchFuelPrices(): Promise<FuelPrice[]> {
  const today = todayInPakistan();
  return Promise.all(PRODUCTS.map(async ([fuel, product]) => {
    // No year filter: on 1 January the new year has no prices yet.
    const res = await fetch(`${FUEL_API_HOME}/api/price-history?product=${product}`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) throw new Error(`OilPrices.pk ${product}: HTTP ${res.status}`);
    const price = currentPrice(await res.json(), fuel, today);
    if (!price) throw new Error(`OilPrices.pk ${product}: no usable price`);
    return price;
  }));
}
