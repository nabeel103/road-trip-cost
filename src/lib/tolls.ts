import type { TollRoad, TollPlaza, VehicleClass } from "./data.ts";

export type LatLng = [number, number];
// from: index of the step's first point in the route line, when the provider gives step geometry.
export type RouteStep = { ref: string | null; km: number; from?: number };
type TollBase = { road: string; name: string; amount: number; trust: "verified" | "estimate"; verifiedOn: string | null; sourceUrl: string | null };
// route: Google's toll estimate for one drive of the whole route (countries without our own toll data).
export type TollItem = (TollBase & { kind: "motorway"; km: number; lengthKm: number }) | (TollBase & { kind: "plaza" }) | (TollBase & { kind: "route" });
// missing: road refs on the route whose tolls are not in the total. noFare: the part of missing where we know the
// road but not this vehicle's fare (a van at a car-only plaza). noRoadNames: the route came back without road names,
// so no toll could be matched at all (protects against a routing provider that omits refs).
// unknown: the route may have tolls we have no price for (no toll data for the country, or Google gave no price).
export type TollResult = { items: TollItem[]; total: number; missing: string[]; noFare: string[]; noRoadNames: boolean; unknown: boolean };

// A total with tolls missing must never be passed off as complete (or called the cheapest road).
export const tollsIncomplete = (t: TollResult) => t.missing.length > 0 || t.noRoadNames || t.unknown;

// The routing provider's toll estimate for one drive: undefined = it cannot tell, null = no tolls,
// amount null = tolls with no price known.
export type RouteToll = { amount: number | null; currency: string } | null | undefined;

// Tolls from the provider's estimate, for countries without our own toll data. A return trip pays it twice.
// A price in another currency (a trip over a border) is not added up: it counts as unknown.
export function routeTolls(toll: RouteToll, drives: number, currency: string | null): TollResult {
  const none = { items: [], total: 0, missing: [], noFare: [], noRoadNames: false };
  if (toll === null) return { ...none, unknown: false };
  if (toll === undefined || toll.amount == null || toll.currency !== currency) return { ...none, unknown: true };
  const item: TollItem = { kind: "route", road: "", name: "", amount: Math.round(toll.amount), trust: "estimate", verifiedOn: null, sourceUrl: null };
  const items = Array.from({ length: drives }, () => item);
  return { ...none, items, total: item.amount * drives, unknown: false };
}

// Repeated passes of one plaza (a return trip, two plazas sharing a name) as one row with a count.
export function groupTolls(items: TollItem[]): { item: TollItem; count: number; amount: number }[] {
  const groups = new Map<string, { item: TollItem; count: number; amount: number }>();
  for (const t of items) {
    const key = t.kind === "motorway" ? `${t.road}|${t.km.toFixed(1)}` : `${t.road}|${t.name}|${t.amount}`;
    const g = groups.get(key);
    if (g) { g.count++; g.amount += t.amount; } else groups.set(key, { item: t, count: 1, amount: t.amount });
  }
  return [...groups.values()];
}

const trustOf = (verifiedOn: string | null): TollBase["trust"] => (verifiedOn ? "verified" : "estimate");
const MIN_GAP_KM = 5; // a shorter unnamed step (ramp, plaza lane) does not end a motorway drive
const MIN_UNKNOWN_ROAD_KM = 20; // ignore short stretches of national highway
const ALONG_ROAD_DEG = 35; // route heading within this of the plaza's road = driving through it
const MIN_KM_FOR_NAMES = 50; // a route this long with no road names means the provider gave none

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;

// Metres between a point and a segment, on a local flat projection (fine at plaza scale).
export function distToSegment(p: LatLng, a: LatLng, b: LatLng): number {
  const k = Math.cos(rad(p[0]));
  const ax = rad(a[1]) * k * R, ay = rad(a[0]) * R;
  const bx = rad(b[1]) * k * R, by = rad(b[0]) * R;
  const px = rad(p[1]) * k * R, py = rad(p[0]) * R;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function bearing(a: LatLng, b: LatLng): number {
  const y = Math.sin(rad(b[1] - a[1])) * Math.cos(rad(b[0]));
  const x = Math.cos(rad(a[0])) * Math.sin(rad(b[0])) - Math.sin(rad(a[0])) * Math.cos(rad(b[0])) * Math.cos(rad(b[1] - a[1]));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

const angleDiff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

// Road refs like "M-2", "N-5", "M 2", "N5" -> "M-2" / "N-5". A step may carry several ("M-1;N-5"), each given once:
// Google repeats the road ("onto N-5, Continue to follow N-5"), which must not count its km twice.
export function roadRefs(ref: string | null): string[] {
  if (!ref) return [];
  return [...new Set([...ref.matchAll(/\b([MN])\s?-?\s?(\d{1,3})\b/g)].map((m) => `${m[1]}-${m[2]}`))];
}

// How many times the route passes a plaza: each entry into the 120 m zone counts once,
// and only in the plaza's charging direction when it has one.
// The road refs the route is on at each line point, from step start indexes. Unknown = [] (no veto).
export function refsAlongLine(steps: RouteStep[], points: number): (i: number) => string[] {
  const byPoint: string[][] = Array.from({ length: points }, () => []);
  const starts = steps.filter((s) => s.from != null).sort((a, b) => a.from! - b.from!);
  starts.forEach((s, k) => {
    const refs = roadRefs(s.ref), end = starts[k + 1]?.from ?? points;
    for (let i = s.from!; i < end && i < points; i++) byPoint[i] = refs;
  });
  return (i) => byPoint[i] ?? [];
}

export function plazaPasses(line: LatLng[], plaza: TollPlaza, radiusM = 120, refsAt: (i: number) => string[] = () => []): number {
  let passes = 0, inside = false;
  for (let i = 1; i < line.length; i++) {
    // The route says it is on another numbered road here (a parallel motorway, a slip road): not a pass.
    const refs = refsAt(i - 1);
    if (refs.length && !refs.includes(plaza.road)) { inside = false; continue; }
    const near = distToSegment([plaza.lat, plaza.lng], line[i - 1], line[i]) <= radiusM;
    const heading = bearing(line[i - 1], line[i]);
    // Along the plaza's road (either way), not crossing it on a bridge or at an interchange.
    const alongRoad = plaza.axisDeg == null || Math.min(angleDiff(heading, plaza.axisDeg), angleDiff(heading, plaza.axisDeg + 180)) <= ALONG_ROAD_DEG;
    const rightWay = alongRoad && (plaza.headingDeg == null || angleDiff(heading, plaza.headingDeg) <= 60);
    if (near && rightWay && !inside) passes++;
    inside = near && rightWay;
  }
  return passes;
}

// The main road of a route by distance, for labels like "via M-2".
export function mainRoad(steps: RouteStep[]): string | null {
  const km = new Map<string, number>();
  for (const s of steps) for (const ref of roadRefs(s.ref)) km.set(ref, (km.get(ref) ?? 0) + s.km);
  return [...km].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export function mergeTolls(a: TollResult, b: TollResult): TollResult {
  return {
    items: [...a.items, ...b.items],
    total: a.total + b.total,
    missing: [...new Set([...a.missing, ...b.missing])],
    noFare: [...new Set([...a.noFare, ...b.noFare])],
    noRoadNames: a.noRoadNames || b.noRoadNames,
    unknown: a.unknown || b.unknown,
  };
}

// Each continuous drive on a motorway, in order. Leaving and rejoining (a return trip) makes a new drive.
export function motorwayDrives(steps: RouteStep[]): { ref: string; km: number }[] {
  const drives: { ref: string; km: number }[] = [];
  let gap = 0;
  for (const s of steps) {
    const refs = roadRefs(s.ref).filter((r) => r.startsWith("M-"));
    if (!refs.length) { gap += s.km; continue; }
    for (const ref of refs) {
      const last = drives.at(-1);
      if (last?.ref === ref && gap < MIN_GAP_KM) last.km += s.km;
      else drives.push({ ref, km: s.km });
    }
    gap = 0;
  }
  return drives;
}

// Motorway fare: km driven × full fare ÷ length, capped at the full fare. Unknown motorways go to missing.
function motorwayTolls(steps: RouteStep[], roads: TollRoad[], cls: VehicleClass, missing: Set<string>, noFare: Set<string>): TollItem[] {
  const items: TollItem[] = [];
  for (const drive of motorwayDrives(steps)) {
    const road = roads.find((r) => r.ref === drive.ref);
    const full = road?.fares[cls];
    if (!road || full == null) { missing.add(drive.ref); if (road) noFare.add(drive.ref); continue; }
    items.push({
      kind: "motorway", road: road.ref, name: road.name, km: drive.km, lengthKm: road.lengthKm,
      amount: Math.round(Math.min(full, (full / road.lengthKm) * drive.km)),
      trust: trustOf(road.verifiedOn), verifiedOn: road.verifiedOn, sourceUrl: road.sourceUrl,
    });
  }
  return items;
}

// Barrier plazas: the fixed fare for every pass. A pass with no fare for this vehicle class goes to missing.
function plazaTolls(line: LatLng[], steps: RouteStep[], plazas: TollPlaza[], cls: VehicleClass, missing: Set<string>, noFare: Set<string>): TollItem[] {
  const refsAt = refsAlongLine(steps, line.length);
  return plazas.flatMap((p) => {
    const passes = plazaPasses(line, p, undefined, refsAt);
    const fare = p.fares[cls];
    if (passes && fare == null) { missing.add(p.road); noFare.add(p.road); }
    if (!passes || fare == null) return [];
    const item: TollItem = { kind: "plaza", road: p.road, name: p.name, amount: fare, trust: trustOf(p.verifiedOn), verifiedOn: p.verifiedOn, sourceUrl: p.sourceUrl };
    return Array.from({ length: passes }, () => item);
  });
}

// National highways driven for a while that have no plazas entered yet.
function unknownHighways(steps: RouteStep[], plazas: TollPlaza[]): string[] {
  const known = new Set(plazas.map((p) => p.road));
  const km = new Map<string, number>();
  for (const s of steps) for (const ref of roadRefs(s.ref)) if (ref.startsWith("N-")) km.set(ref, (km.get(ref) ?? 0) + s.km);
  return [...km].filter(([ref, d]) => d > MIN_UNKNOWN_ROAD_KM && !known.has(ref)).map(([ref]) => ref);
}

// Google sometimes names a long toll stretch only by its Asian Highway number ("merge onto AH1, Toll road" for most of
// the M-2). AH1 runs over several of our roads, so which toll is due is not known: say so rather than leave it out.
const unnumberedTollRoads = (steps: RouteStep[]) =>
  steps.filter((s) => s.km > MIN_UNKNOWN_ROAD_KM && /\bToll road\b/.test(s.ref ?? "") && !roadRefs(s.ref).length).flatMap((s) => s.ref!.match(ASIAN_HIGHWAY)?.[0] ?? []);
export const ASIAN_HIGHWAY = /\bAH\d+\b/;

export function computeTolls(line: LatLng[], steps: RouteStep[], roads: TollRoad[], plazas: TollPlaza[], cls: VehicleClass): TollResult {
  const missing = new Set<string>(), noFare = new Set<string>();
  const items = [...motorwayTolls(steps, roads, cls, missing, noFare), ...plazaTolls(line, steps, plazas, cls, missing, noFare)];
  for (const ref of [...unknownHighways(steps, plazas), ...unnumberedTollRoads(steps)]) missing.add(ref);
  const totalKm = steps.reduce((a, s) => a + s.km, 0);
  const noRoadNames = totalKm > MIN_KM_FOR_NAMES && !steps.some((s) => roadRefs(s.ref).length);
  return { items, total: items.reduce((a, t) => a + t.amount, 0), missing: [...missing], noFare: [...noFare], noRoadNames, unknown: false };
}
