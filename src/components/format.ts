// Presentation: builds user-facing text from domain numbers. Logic lives here once; words come from the dictionary (t).
import { HOME_COUNTRY, VEHICLES, currencyOf, modelOf, unitOf } from "@/lib/data.ts";
import type { TripInput } from "@/lib/input.ts";
import type { CostLine, TripResult } from "@/lib/cost.ts";
import type { TollItem } from "@/lib/tolls.ts";
import type { Saving } from "@/lib/savings.ts";
import type { Dict } from "@/i18n/index.ts";
import { withCurrency } from "@/i18n/locales.ts";

// The dictionary with money in a saved trip's currency (recent-trip cards: each may be from another country).
export const tForQuery = (t: Dict, q: string) => withCurrency(t, currencyOf(new URLSearchParams(q).get("country") ?? HOME_COUNTRY));

export const lakh = (t: Dict, n: number) => (n >= 100000 ? t.lakh((n / 100000).toFixed(2).replace(/\.?0+$/, "")) : null);
// "2026-12-12" → "12 Dec 2026"
export const dateLabel = (t: Dict, iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString(t.dateLocale, { day: "numeric", month: "short", year: "numeric" });
// What to call the vehicle: the model picked, the name the traveller gave their own, else its type.
export const vehicleLabel = (t: Dict, trip: Pick<TripInput, "vehicle" | "model">) => {
  const m = modelOf(trip);
  return m ? t.models[m.id] : (trip.vehicle === "other" && trip.model) || t.vehicles[VEHICLES.find((v) => v.id === trip.vehicle)!.id].name;
};
export const mileageHint = (t: Dict, trip: Pick<TripInput, "vehicle" | "model" | "fuel">) => {
  const typical = modelOf(trip) ?? VEHICLES.find((v) => v.id === trip.vehicle)!;
  // The usual average is for the usual fuel; on another it says nothing.
  return trip.vehicle === "other" || unitOf(trip.fuel) !== unitOf(typical.fuel) ? t.mileageHintOther : t.mileageHint(vehicleLabel(t, trip), t.kmPerL(typical.mileage));
};

export const stayLabel = (t: Dict, trip: Pick<TripInput, "nights" | "stay">) =>
  trip.nights ? [t.nightsLabel(trip.nights), t.questions.stay.places[trip.stay].name].join(t.listSep) : t.nightsLabel(0);
export const routeLabel = (t: Dict, trip: TripInput) => [trip.from, ...trip.stops, trip.to].map((p) => p.name).join(t.routeJoin);
// "Via GT Road (N-5)"; by: what sets it apart from another road of that name, "Via M-2 + M-11".
export const roadLabel = (t: Dict, road: string | null, roadName: string | null, by?: string) =>
  road ? t.via([road.startsWith("M-") ? road : (t.roads[road] ?? roadName ?? road), by && (t.roads[by] ?? by)].filter(Boolean).join(" + ")) : t.mainRoute;

// km: how long the suggested road is, one way. Two roads can share a name ("via M-2").
export function savingText(t: Dict, s: Saving, km: number | null): { title: string; detail: string } {
  if (s.kind === "share") return { title: t.saving.share, detail: t.saving.shareDetail(t.rs(s.perPerson), t.rs(s.now), t.rs(s.total)) };
  const title = s.kind === "route" ? t.saving.route(`${roadLabel(t, s.road, s.roadName)}${km == null ? "" : ` (${t.km(Math.round(km))})`}`) : t.saving[s.kind];
  return { title, detail: t.saving.save(t.rs(s.save)) };
}

// "5 L Hi-octane at Rs 360, 49 L Petrol at Rs 306". price: of the petrol.
export const fuelMix = (t: Dict, litres: number, octane: number, octanePrice: number, price: number) =>
  [[octane, "hioctane", octanePrice], [Math.round(litres) - octane, "petrol", price]].filter(([n]) => (n as number) > 0)
    .map(([n, fuel, p]) => t.cost.mixPart(t.litres(Math.round((n as number) * 10) / 10, "L"), t.fuels[fuel as "petrol"], t.rs(p as number))).join(t.listSep);
// What the fuel is called: a mix is just "Fuel".
export const fuelName = (t: Dict, trip: Pick<TripInput, "fuel">, octane: number) => (octane ? t.categories.fuel : t.fuels[trip.fuel]);

export const costLabel = (t: Dict, line: CostLine, trip: TripInput, r: TripResult) => (line.category === "fuel" ? fuelName(t, trip, r.octane) : t.categories[line.category]);

export function costDetail(t: Dict, line: CostLine, r: TripResult, trip: TripInput, tollNames: string[], tollsKnown: boolean): string {
  switch (line.category) {
    case "fuel": if (r.octane) return [t.km(r.km), fuelMix(t, r.litres, r.octane, trip.octanePrice!, r.fuelPrice)].join(t.listSep);
      return t.cost.fuel(t.km(r.km), t.litres(Math.round(r.litres), unitOf(trip.fuel)), t.rs(r.fuelPrice), r.fuelFactor > 1 ? Math.round((r.fuelFactor - 1) * 100) : 0);
    case "toll": return tollNames.length ? [...new Set(tollNames)].join(t.listSep) : tollsKnown ? t.cost.noTolls : t.cost.unknownTolls;
    case "food": return t.cost.food(t.people(trip.travellers), t.days(r.days), t.rs(r.rates.foodPerPersonDay));
    case "stay": return trip.nights ? t.cost.stay(t.nights(trip.nights), t.rooms(r.rooms), t.rs(r.rates.roomPerNight)) + (r.peakSeason ? t.cost.peak : "") : t.cost.dayTrip;
    case "rental": return t.cost.rental(t.days(r.days), t.rs(r.rates.rentPerDay));
    case "parking": return t.cost.parking(t.days(r.days), t.rs(r.rates.parkingPerDay));
    case "other": return t.cost.extraYours;
  }
}

// Where a figure comes from. A price the traveller typed needs none (its badge says "Your input").
export function costSource(t: Dict, line: CostLine, r: TripResult, localTolls: boolean, tollsKnown: boolean) {
  if (line.category === "fuel" && r.fuel?.average && line.trust !== "yours") return t.cost.fuelAverage(dateLabel(t, r.fuel.effectiveFrom));
  if (line.category === "fuel") return r.fuel && line.trust !== "yours" ? `${named(t, r.fuel.source)}${t.listSep}${dateLabel(t, r.fuel.effectiveFrom)}` : undefined;
  if (line.category === "toll" && (line.amount || tollsKnown)) return localTolls ? t.cost.tollSource : t.cost.tollSourceRoute;
}

// Names that come with the data (roads, plazas, price sources), in the page's language.
export const named = (t: Dict, name: string) => t.dataNames[name] ?? name;
// "Near X": a plaza OpenStreetMap has no name for, called by its nearest town (scripts/name-plazas.mjs).
export const tollName = (t: Dict, item: TollItem) =>
  item.kind === "route" ? t.cost.routeToll : item.name.startsWith("Near ") ? t.cost.near(named(t, item.name.slice(5))) : named(t, item.name);

// What the toll covers, then how sure we are of its rate (data honesty: every toll figure shows its date).
export function tollDetail(t: Dict, item: TollItem): string {
  if (item.kind === "route") return t.cost.routeTollDetail;
  const what = item.kind === "plaza" ? t.cost.plaza(item.road)
    : item.km >= item.lengthKm * 0.95 ? t.cost.fullLength : t.cost.part(Math.round(item.km), item.lengthKm);
  return `${what}${t.listSep}${item.verifiedOn ? t.cost.verifiedOn(dateLabel(t, item.verifiedOn)) : t.cost.unverified}`;
}
