// Pure trip maths: no I/O and no display text, so it is easy to test and to translate.
import { STYLES, PARKING_PER_DAY, HIRE_PER_DAY, DRIVER_PER_NIGHT, HILL_PEAK_MONTHS, HILL_PEAK_FACTOR, suggestedRooms, type FuelPrice, type VehicleId } from "./data.ts";
import type { TripInput } from "./input.ts";
import type { TollResult } from "./tolls.ts";

export type Trust = "verified" | "live" | "estimate" | "yours";
export type Category = "fuel" | "toll" | "hire" | "food" | "stay" | "parking" | "other";
export type CostLine = { category: Category; amount: number; trust: Trust };

export type TripResult = {
  lines: CostLine[];
  total: number;
  perPerson: number;
  range: [number, number];
  km: number;
  litres: number;
  days: number;
  rooms: number;
  fuel: FuelPrice;
  fuelFactor: number;
  hill: boolean; // the trip goes into the hills (summer hotel prices)
  peakSeason: boolean; // hill hotel rates raised for the month chosen
  rates: { foodPerPersonDay: number; roomPerNight: number; parkingPerDay: number; hirePerDay: number };
};

const RANGE = 0.08; // ± spread shown as "likely" range
const round1000 = (n: number) => Math.round(n / 1000) * 1000;

// Fuel average, hotel price, nights, people and extras don't change the road, so the result
// screen re-prices locally with this instead of asking the server again.
export function repriceTrip(i: TripInput, prev: TripResult, tolls: TollResult): TripResult {
  return computeTrip(i, { km: prev.km, fuel: prev.fuel, fuelFactor: prev.fuelFactor, hill: prev.hill, tolls });
}

export function computeTrip(i: TripInput, o: { km: number; fuel: FuelPrice; fuelFactor: number; hill?: boolean; tolls: TollResult }): TripResult {
  const style = STYLES[i.style];
  const hill = o.hill ?? false;
  const peakSeason = hill && i.month != null && HILL_PEAK_MONTHS.includes(i.month);
  const roomPerNight = i.roomRate ?? Math.round((style.roomPerNight * (peakSeason ? HILL_PEAK_FACTOR : 1)) / 100) * 100;
  const hirePerDay = i.hire ? HIRE_PER_DAY[i.vehicle as VehicleId] : 0;
  const litres = (o.km / i.mileage) * o.fuelFactor;
  const days = i.nights + 1;
  const rooms = i.rooms ?? suggestedRooms(i.travellers);
  const tollsVerified = o.tolls.items.length > 0 && o.tolls.items.every((t) => t.trust === "verified") && o.tolls.missing.length === 0 && !o.tolls.noRoadNames;

  const lines: CostLine[] = [
    { category: "fuel", amount: Math.round(litres * o.fuel.price), trust: o.fuelFactor > 1 ? "estimate" : "live" },
    { category: "toll", amount: o.tolls.total, trust: tollsVerified ? "verified" : "estimate" },
    ...(i.hire ? [{ category: "hire" as const, amount: days * hirePerDay + i.nights * DRIVER_PER_NIGHT, trust: "estimate" as const }] : []),
    { category: "food", amount: i.travellers * days * style.foodPerPersonDay, trust: "estimate" },
    { category: "stay", amount: i.nights * rooms * roomPerNight, trust: i.roomRate == null ? "estimate" : "yours" },
    { category: "parking", amount: days * PARKING_PER_DAY, trust: "estimate" },
    { category: "other", amount: i.extra, trust: "yours" },
  ];
  const total = lines.reduce((a, l) => a + l.amount, 0);
  return {
    lines,
    total,
    perPerson: Math.round(total / i.travellers),
    range: [round1000(total * (1 - RANGE)), round1000(total * (1 + RANGE))],
    km: o.km,
    litres,
    days,
    rooms,
    fuel: o.fuel,
    fuelFactor: o.fuelFactor,
    hill,
    peakSeason,
    rates: { foodPerPersonDay: style.foodPerPersonDay, roomPerNight, parkingPerDay: PARKING_PER_DAY, hirePerDay },
  };
}
