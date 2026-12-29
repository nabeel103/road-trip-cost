// Pure trip maths: no I/O and no display text, so it is easy to test and to translate.
import { STYLES, PARKING_PER_DAY, HIRE_PER_DAY, DRIVER_PER_NIGHT, HILL_PEAK_MONTHS, HILL_PEAK_FACTOR, HOME_FOOD_PER_DAY, hasLocalData, suggestedRooms, type FuelPrice, type VehicleId } from "./data.ts";
import type { TripInput } from "./input.ts";
import { tollsIncomplete, type TollResult } from "./tolls.ts";

export type Trust = "verified" | "live" | "estimate" | "yours";
export type Category = "fuel" | "toll" | "hire" | "food" | "stay" | "parking" | "other";
export type CostLine = { category: Category; amount: number; trust: Trust };

export type TripResult = {
  lines: CostLine[];
  total: number;
  perPerson: number;
  range: [number, number];
  km: number;
  litres: number; // or kg or kWh, as the fuel is sold (unitOf)
  days: number;
  rooms: number;
  fuel: FuelPrice | null; // the latest price we hold for the trip's country, if any
  fuelPrice: number; // per unit, as used: the traveller's price, else fuel.price
  octane: number; // of the litres, those of hi-octane at the traveller's octanePrice
  fuelFactor: number;
  hill: boolean; // the trip goes into the hills (summer hotel prices)
  peakSeason: boolean; // hill hotel rates raised for the month chosen
  rates: { foodPerPersonDay: number; roomPerNight: number; parkingPerDay: number; hirePerDay: number };
};

// The litres of hi-octane counted: never more than the trip burns, and none until its price is known.
export const octaneIn = (i: Pick<TripInput, "fuel" | "octane" | "octanePrice">, litres: number) =>
  i.fuel === "petrol" && i.octanePrice != null ? Math.min(i.octane, litres) : 0;
export const fuelCost = (i: Pick<TripInput, "fuel" | "octane" | "octanePrice">, litres: number, price: number) => {
  const octane = octaneIn(i, litres);
  return (litres - octane) * price + octane * (i.octanePrice ?? 0);
};

const RANGE = 0.08; // ± spread shown as "likely" range
// Two significant figures, in any currency: Rs 80,463 → 80,000 steps of 1,000; €1,096 → steps of 100.
const roundRange = (n: number) => { const step = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(n, 1))) - 1); return Math.round(n / step) * step; };

// Fuel average, hotel price, nights, people and extras don't change the road, so the result
// screen re-prices locally with this instead of asking the server again.
export function repriceTrip(i: TripInput, prev: TripResult, tolls: TollResult): TripResult {
  return computeTrip(i, { km: prev.km, fuel: prev.fuel, fuelFactor: prev.fuelFactor, hill: prev.hill, tolls });
}

// Prices the traveller typed (fuel, hotel, food) win over ours; outside the countries we hold figures for they are
// required (input.ts), and parking, which we have no figure for there, is left to "other".
export function computeTrip(i: TripInput, o: { km: number; fuel: FuelPrice | null; fuelFactor: number; hill?: boolean; tolls: TollResult }): TripResult {
  const style = STYLES[i.style];
  const local = hasLocalData(i.country);
  const hill = o.hill ?? false;
  const peakSeason = hill && i.month != null && HILL_PEAK_MONTHS.includes(i.month);
  const roomPerNight = i.roomRate ?? Math.round((style.roomPerNight * (peakSeason ? HILL_PEAK_FACTOR : 1)) / 100) * 100;
  const foodPerPersonDay = i.food ?? (i.meals === "none" ? 0 : i.meals === "home" ? HOME_FOOD_PER_DAY : STYLES[i.meals ?? i.style].foodPerPersonDay);
  const fuelPrice = i.fuelPrice ?? o.fuel?.price ?? 0;
  const parkingPerDay = local ? PARKING_PER_DAY : 0;
  const hirePerDay = i.hire ? HIRE_PER_DAY[i.vehicle as VehicleId] : 0;
  const litres = (o.km / i.mileage) * o.fuelFactor;
  const octane = octaneIn(i, litres);
  const days = i.nights + 1;
  const rooms = i.rooms ?? suggestedRooms(i.travellers);
  const tollsVerified = o.tolls.items.length > 0 && o.tolls.items.every((t) => t.trust === "verified") && !tollsIncomplete(o.tolls);

  const lines: CostLine[] = [
    { category: "fuel", amount: Math.round(fuelCost(i, litres, fuelPrice)), trust: i.fuelPrice != null ? "yours" : o.fuelFactor > 1 || octane || o.fuel?.average ? "estimate" : "live" },
    { category: "toll", amount: o.tolls.total, trust: tollsVerified ? "verified" : "estimate" },
    ...(i.hire ? [{ category: "hire" as const, amount: days * hirePerDay + i.nights * DRIVER_PER_NIGHT, trust: "estimate" as const }] : []),
    { category: "food", amount: Math.round(i.travellers * days * foodPerPersonDay), trust: i.food == null ? "estimate" : "yours" },
    { category: "stay", amount: i.stay === "own" ? 0 : Math.round(i.nights * rooms * roomPerNight), trust: i.roomRate == null ? "estimate" : "yours" },
    ...(local ? [{ category: "parking" as const, amount: days * parkingPerDay, trust: "estimate" as const }] : []),
    { category: "other", amount: i.extra, trust: "yours" },
  ];
  const total = lines.reduce((a, l) => a + l.amount, 0);
  return {
    lines,
    total,
    perPerson: Math.round(total / i.travellers),
    range: [roundRange(total * (1 - RANGE)), roundRange(total * (1 + RANGE))],
    km: o.km,
    litres,
    days,
    rooms,
    fuel: o.fuel,
    fuelPrice,
    octane,
    fuelFactor: o.fuelFactor,
    hill,
    peakSeason,
    rates: { foodPerPersonDay, roomPerNight, parkingPerDay, hirePerDay },
  };
}
