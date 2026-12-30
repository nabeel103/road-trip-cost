// What a drive of a whole motorway costs, from our own figures only (tolls, lengths, fuel prices, averages).
// Nothing here comes from Google: its terms do not allow its distances on pages that search engines index.
import { VEHICLES, type FuelType, type RefData, type TollRoad } from "./data.ts";

export const SEDAN = VEHICLES.find((v) => v.id === "sedan")!;
// Motorways and roads we hold no current rate for (also on the sources page).
export const NO_RATE_ROADS = ["M-9", "M-10", "M-11", "N-15"];

export const priceOf = (ref: RefData, fuel: FuelType) => ref.fuel.find((f) => f.fuel === fuel)!;
export const fuelRupees = (km: number, kmPerLitre: number, price: number) => Math.round((km / kmPerLitre) * price);

export function motorwayCost(road: TollRoad, ref: RefData) {
  const fuel = fuelRupees(road.lengthKm, SEDAN.mileage, priceOf(ref, "petrol").price), toll = road.fares.car ?? null;
  return { fuel, toll, total: toll == null ? null : fuel + toll };
}

// The busiest one, for the worked example.
export const mainMotorway = (ref: RefData) => ref.roads.find((r) => r.ref === "M-2") ?? ref.roads[0];
