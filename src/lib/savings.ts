// Ways to make this trip cheaper, priced with the same maths as the estimate. Pure: no I/O.
import { repriceTrip } from "./cost.ts";
import { LIMITS, hasLocalData } from "./data.ts";
import { tollsIncomplete } from "./tolls.ts";
import type { TripInput } from "./input.ts";
import type { RouteOption } from "./trip.ts";

export type Saving =
  | { kind: "route"; pick: number; road: string | null; roadName: string | null; save: number }
  | { kind: "style" | "hotel" | "food" | "night"; patch: Partial<TripInput>; save: number }
  | { kind: "share"; patch: Partial<TripInput>; perPerson: number; now: number; total: number };

// Smaller differences aren't worth changing plans for: rupees where we hold local figures, elsewhere (any currency)
// a share of the amount.
const MIN_SAVE = 500, MIN_SHARE_DROP = 200, MIN_PART = 0.01;
const MAX_TIPS = 3;

const comparable = (o: RouteOption) => !tollsIncomplete(o.tolls);

export function waysToSave(i: TripInput, options: RouteOption[], pick: number): Saving[] {
  const cur = options[pick];
  const total = cur.result.total, local = hasLocalData(i.country);
  const min = (rupees: number, of: number) => (local ? rupees : Math.max(1, of * MIN_PART));
  const price = (patch: Partial<TripInput>) => repriceTrip({ ...i, ...patch }, cur.result, cur.tolls);
  const tips: Extract<Saving, { save: number }>[] = [];

  // A total with missing tolls isn't comparable, so a road is only suggested when both totals are complete.
  const cheaper = comparable(cur) ? options.map((o, k) => ({ o, k })).filter(({ o, k }) => k !== pick && comparable(o)).sort((a, b) => a.o.result.total - b.o.result.total)[0] : undefined;
  if (cheaper) tips.push({ kind: "route", pick: cheaper.k, road: cheaper.o.road, roadName: cheaper.o.roadName, save: total - cheaper.o.result.total });

  // Hotel and food levels are our own rupee figures: elsewhere the traveller's prices are the only ones.
  // Food cooked at home, or none to pay for, is already cheaper than any restaurant.
  const eatsOut = i.meals !== "home" && i.meals !== "none", meals = eatsOut ? ("eco" as const) : i.meals;
  if (local && i.stay === "hotel" && i.nights > 0 && i.style !== "eco") { const patch = { style: "eco" as const, roomRate: null, meals }; tips.push({ kind: eatsOut ? "style" : "hotel", patch, save: total - price(patch).total }); }
  else if (local && eatsOut && i.food == null && (i.meals ?? i.style) !== "eco") { const patch = { meals }; tips.push({ kind: "food", patch, save: total - price(patch).total }); }
  if (i.nights > 0) { const patch = { nights: i.nights - 1 }; tips.push({ kind: "night", patch, save: total - price(patch).total }); }

  const money: Saving[] = tips.filter((t) => t.save >= min(MIN_SAVE, total)).sort((a, b) => b.save - a.save);

  // One more person sharing: only when it lowers each person's share (an extra room can cancel it out).
  if (i.travellers < LIMITS.travellers.max) {
    const patch = { travellers: i.travellers + 1 }, priced = price(patch), each = priced.perPerson;
    if (cur.result.perPerson - each >= min(MIN_SHARE_DROP, cur.result.perPerson)) money.push({ kind: "share", patch, perPerson: each, now: cur.result.perPerson, total: priced.total });
  }
  return money.slice(0, MAX_TIPS);
}
