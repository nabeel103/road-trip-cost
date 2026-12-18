// Presentation: builds user-facing text from domain numbers. Logic lives here once; words come from the dictionary (t).
import { CITIES, DRIVER_PER_NIGHT, HOME_COUNTRY, currencyOf, kmBetween, type Place, type Vehicle } from "@/lib/data.ts";
import type { TripInput } from "@/lib/input.ts";
import type { CostLine, TripResult } from "@/lib/cost.ts";
import type { TollItem } from "@/lib/tolls.ts";
import type { Saving } from "@/lib/savings.ts";
import { DICTS, type Dict } from "@/i18n/index.ts";
import { LOCALES, withCurrency } from "@/i18n/locales.ts";

// The dictionary with money in a saved trip's currency (recent-trip cards: each may be from another country).
export const tForQuery = (t: Dict, q: string) => withCurrency(t, currencyOf(new URLSearchParams(q).get("country") ?? HOME_COUNTRY));

export const lakh = (t: Dict, n: number) => (n >= 100000 ? t.lakh((n / 100000).toFixed(2).replace(/\.?0+$/, "")) : null);
// "2026-12-12" → "12 Dec 2026"
export const dateLabel = (t: Dict, iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString(t.dateLocale, { day: "numeric", month: "short", year: "numeric" });
export const mileageHint = (t: Dict, v: Vehicle) => (v.id === "other" ? t.mileageHintOther : t.mileageHint(t.vehicles[v.id].name, t.kmPerL(v.mileage)));

// A built-in city with its name in the visitor's language.
export const cityPlace = (t: Dict, id: string): Place | undefined => {
  const c = CITIES.find((x) => x.id === id);
  return c && { name: t.cities[id] ?? c.name, lat: c.lat, lng: c.lng, cc: HOME_COUNTRY };
};
// A listed city named in any language becomes its name in this one. Share links and recent trips carry the name
// they were made in, so a link made on /en showed "Lahore سے Murree" on /ur. Other places keep their own name.
const SAME_CITY_KM = 2;
export function localizePlace(t: Dict, p: Place): Place {
  const c = CITIES.find((x) => kmBetween(x, p) <= SAME_CITY_KM && [x.name, ...LOCALES.map((l) => DICTS[l].cities[x.id])].includes(p.name));
  return c ? { ...p, name: t.cities[c.id] ?? c.name } : p;
}
export const localizeTrip = (t: Dict, trip: TripInput): TripInput => ({
  ...trip, from: localizePlace(t, trip.from), to: localizePlace(t, trip.to), stops: trip.stops.map((s) => localizePlace(t, s)),
});

// "Swat (Mingora)" → "Swat", for chips and the headline.
export const shortName = (name: string) => name.split(" (")[0];

export const routeLabel = (t: Dict, trip: TripInput) => [trip.from, ...trip.stops, trip.to].map((p) => p.name).join(t.routeJoin);
export const roadLabel = (t: Dict, road: string | null, roadName: string | null) =>
  road ? t.via(road.startsWith("M-") ? road : (t.roads[road] ?? roadName ?? road)) : t.mainRoute;

export function savingText(t: Dict, s: Saving): { title: string; detail: string } {
  if (s.kind === "share") return { title: t.saving.share, detail: t.saving.shareDetail(t.rs(s.perPerson), t.rs(s.now)) };
  const title = s.kind === "route" ? t.saving.route(roadLabel(t, s.road, s.roadName)) : t.saving[s.kind];
  return { title, detail: t.saving.save(t.rs(s.save)) };
}

export const costLabel = (t: Dict, line: CostLine, trip: TripInput) => (line.category === "fuel" ? t.fuels[trip.fuel] : t.categories[line.category]);

export function costDetail(t: Dict, line: CostLine, r: TripResult, trip: TripInput, tollNames: string[]): string {
  switch (line.category) {
    case "fuel": return t.cost.fuel(t.km(r.km), t.litres(Math.round(r.litres)), t.rs(r.fuelPrice), r.fuelFactor > 1 ? Math.round((r.fuelFactor - 1) * 100) : 0);
    case "toll": return tollNames.length ? [...new Set(tollNames)].join(t.listSep) : t.cost.noTolls;
    case "food": return t.cost.food(t.people(trip.travellers), t.days(r.days), t.rs(r.rates.foodPerPersonDay));
    case "stay": return trip.nights ? t.cost.stay(t.nights(trip.nights), t.rooms(r.rooms), t.rs(r.rates.roomPerNight)) + (r.peakSeason ? t.cost.peak : "") : t.cost.dayTrip;
    case "hire": return t.cost.hire(t.days(r.days), t.rs(r.rates.hirePerDay), trip.nights ? t.rs(DRIVER_PER_NIGHT) : null);
    case "parking": return t.cost.parking(t.days(r.days), t.rs(r.rates.parkingPerDay));
    case "other": return trip.extra ? t.cost.extraYours : t.cost.extraHint;
  }
}

// Where a figure comes from. A price the traveller typed needs none (its badge says "Your input").
export function costSource(t: Dict, line: CostLine, r: TripResult, localTolls: boolean) {
  if (line.category === "fuel") return r.fuel && line.trust !== "yours" ? `${r.fuel.source}, ${dateLabel(t, r.fuel.effectiveFrom)}` : undefined;
  if (line.category === "toll") return localTolls ? t.cost.tollSource : t.cost.tollSourceRoute;
}

export const tollName = (t: Dict, item: TollItem) => (item.kind === "route" ? t.cost.routeToll : item.name);

// What the toll covers, then how sure we are of its rate (data honesty: every toll figure shows its date).
export function tollDetail(t: Dict, item: TollItem): string {
  if (item.kind === "route") return t.cost.routeTollDetail;
  const what = item.kind === "plaza" ? t.cost.plaza(item.road)
    : item.km >= item.lengthKm * 0.95 ? t.cost.fullLength : t.cost.part(Math.round(item.km), item.lengthKm);
  return `${what} · ${item.verifiedOn ? t.cost.verifiedOn(dateLabel(t, item.verifiedOn)) : t.cost.unverified}`;
}
