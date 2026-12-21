// Ways to make this trip cheaper, priced with the same maths as the estimate. Pure: no I/O.
import { repriceTrip } from "./cost.ts";
import { LIMITS } from "./data.ts";
import { tollsIncomplete } from "./tolls.ts";
import type { TripInput } from "./input.ts";
import type { RouteOption } from "./trip.ts";

export type Saving =
  | { kind: "route"; pick: number; road: string | null; roadName: string | null; save: number }
  | { kind: "style" | "night"; patch: Partial<TripInput>; save: number }
  | { kind: "share"; patch: Partial<TripInput>; perPerson: number; now: number; total: number };

const MIN_SAVE = 500; // smaller differences aren't worth changing plans for
const MIN_SHARE_DROP = 200;
const MAX_TIPS = 3;

const comparable = (o: RouteOption) => !tollsIncomplete(o.tolls);

export function waysToSave(i: TripInput, options: RouteOption[], pick: number): Saving[] {
  const cur = options[pick];
  const total = cur.result.total;
  const price = (patch: Partial<TripInput>) => repriceTrip({ ...i, ...patch }, cur.result, cur.tolls);
  const tips: Extract<Saving, { save: number }>[] = [];

  // A total with missing tolls isn't comparable, so a road is only suggested when both totals are complete.
  const cheaper = comparable(cur) ? options.map((o, k) => ({ o, k })).filter(({ o, k }) => k !== pick && comparable(o)).sort((a, b) => a.o.result.total - b.o.result.total)[0] : undefined;
  if (cheaper) tips.push({ kind: "route", pick: cheaper.k, road: cheaper.o.road, roadName: cheaper.o.roadName, save: total - cheaper.o.result.total });

  if (i.style !== "eco") { const patch = { style: "eco" as const, roomRate: null }; tips.push({ kind: "style", patch, save: total - price(patch).total }); }
  if (i.nights > 0) { const patch = { nights: i.nights - 1 }; tips.push({ kind: "night", patch, save: total - price(patch).total }); }

  const money: Saving[] = tips.filter((t) => t.save >= MIN_SAVE).sort((a, b) => b.save - a.save);

  // One more person sharing: only when it lowers each person's share (an extra room can cancel it out).
  if (i.travellers < LIMITS.travellers.max) {
    const patch = { travellers: i.travellers + 1 }, priced = price(patch), each = priced.perPerson;
    if (cur.result.perPerson - each >= MIN_SHARE_DROP) money.push({ kind: "share", patch, perPerson: each, now: cur.result.perPerson, total: priced.total });
  }
  return money.slice(0, MAX_TIPS);
}
