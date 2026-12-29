// The land and the light of the 3D road: plain maths and colours, no 3D library, so they are easy to test.
import type { Scenery } from "@/lib/data.ts";
import type { Land } from "@/lib/trip.ts";

// grass: two tones that mix; fields: patchwork tints near the road; roll: height of the low hills beside the road;
// peak: height of the ridges behind them; snow: the height they turn white at. leaves: tree colours.
export type Look = {
  grass: [number, number]; fields: number[]; rock: number; snow: number; roll: number; peak: number;
  tree: "pine" | "round" | "palm"; trees: number; leaves: number[]; tufts: number;
};
const NEVER = 400; // no snow
const ALPS: Look = { grass: [0x9cbf78, 0x78a872], fields: [], rock: 0x959ca1, snow: 62, roll: 24, peak: 150, tree: "pine", trees: 820, leaves: [0x4c9270, 0x5fa277, 0x3f8069], tufts: 8000 };
// Each climate's plains (low) and mountains (high); the road's own rise mixes them.
export const LOOKS: Record<Scenery, { low: Look; high: Look }> = {
  temperate: { low: { grass: [0xa9c46c, 0x86b267], fields: [0xf0cd57, 0xc4cb74, 0x93b964, 0xdcc583], rock: 0xaaa68e, snow: NEVER, roll: 5, peak: 26, tree: "round", trees: 560, leaves: [0x74ad60, 0x8fbb60, 0x5fa06c, 0xbfc65f], tufts: 9000 }, high: ALPS },
  cold: {
    low: { grass: [0xe9f1f5, 0xd3e2ea], fields: [], rock: 0x7d8a94, snow: 12, roll: 6, peak: 40, tree: "pine", trees: 520, leaves: [0x4d8579, 0x5f9789, 0x7ba79c], tufts: 500 },
    high: { grass: [0xe9f1f5, 0xd3e2ea], fields: [], rock: 0x7d8a94, snow: 12, roll: 22, peak: 150, tree: "pine", trees: 620, leaves: [0x4d8579, 0x5f9789, 0x7ba79c], tufts: 400 },
  },
  tropical: {
    low: { grass: [0x9bcb68, 0x74b970], fields: [0xbcd873, 0x74bd7c], rock: 0x7d7a62, snow: NEVER, roll: 5, peak: 30, tree: "palm", trees: 460, leaves: [0x5fbb70, 0x7ac873, 0x4da577], tufts: 9000 },
    high: { grass: [0x82b863, 0x5fa564], fields: [], rock: 0x7d7a62, snow: NEVER, roll: 26, peak: 130, tree: "round", trees: 900, leaves: [0x4c9a5c, 0x63ad60, 0x3f8a58], tufts: 8000 },
  },
};
// The shape of the land at a rise from 0 (plains) to 1 (mountains). Half way the hills beside the road are at their
// fullest. A town stands on level ground.
export function terrain({ low, high }: { low: Look; high: Look }, rise: number, town: number) {
  const mix = (a: number, b: number) => a + (b - a) * rise;
  return { roll: (mix(low.roll, high.roll) + 48 * rise * (1 - rise)) * (1 - town), peak: mix(low.peak, high.peak), snow: mix(low.snow, high.snow) };
}

// Without a route the car goes round a loop with a bit of everything: farmland, motorway, city, hills, mountains.
export const LOOP: Land = {
  rise: [0.1, 0, 0, 0, 0, 0, 0, 0, 0, 0.2, 0.45, 0.6, 0.8, 1, 1, 1, 0.9, 0.6, 0.4, 0.2, 0.1],
  town: [0, 0, 0, 0, 0, 0.4, 1, 1, 0.6, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  fast: [0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};
// The value at progress r (0–1) between evenly spaced ones.
export function along(xs: number[], r: number) {
  const x = Math.min(1, Math.max(0, r)) * (xs.length - 1), i = Math.min(xs.length - 2, Math.floor(x));
  return xs.length < 2 ? (xs[0] ?? 0) : xs[i] + (xs[i + 1] - xs[i]) * (x - i);
}

const hash = (x: number, z: number) => {
  let n = Math.imul(x, 374761393) ^ Math.imul(z, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
// One random number per square of a grid.
export const cell = (x: number, z: number) => hash(Math.floor(x), Math.floor(z));
export const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
// Smooth random hills, 0 to 1.
export function noise(x: number, z: number) {
  const ix = Math.floor(x), iz = Math.floor(z), u = smooth(0, 1, x - ix), v = smooth(0, 1, z - iz);
  const near = hash(ix, iz) * (1 - u) + hash(ix + 1, iz) * u, far = hash(ix, iz + 1) * (1 - u) + hash(ix + 1, iz + 1) * u;
  return near * (1 - v) + far * v;
}
const ridge = (x: number, z: number) => (1 - Math.abs(2 * noise(x, z) - 1)) ** 2;
const layers = (x: number, z: number, n: number, f = noise) => {
  let sum = 0, size = 0.5, k = 1;
  for (let i = 0; i < n; i++) { sum += f(x * k + i * 17, z * k + i * 31) * size; size /= 2; k *= 2.1; }
  return sum / (1 - 0.5 ** n);
};

// FLAT: how far from the road the ground stays level, so nothing ever rises through the road, its signs or the camera.
export const FLAT = 17;
export function landHeight(look: Pick<Look, "roll" | "peak">, x: number, z: number, fromRoad: number) {
  if (fromRoad <= FLAT) return 0;
  return smooth(FLAT, 75, fromRoad) * layers(x / 44, z / 44, 2) * look.roll
    + smooth(80, 330, fromRoad) * (0.25 + 0.75 * layers(x / 210, z / 210, 4, ridge)) * look.peak;
}

// The light through one day. at: the hour, 0 (sunrise) to 1 (nightfall). top, low: the sky overhead and at the
// horizon. up: the sun's height in degrees.
export type Light = { at: number; top: number; low: number; sun: number; power: number; sky: number; fill: number; up: number; night: number };
export const DAY: Light[] = [
  { at: 0, top: 0x68b3cc, low: 0xffd2a0, sun: 0xffc07a, power: 3, sky: 0xcfe6ee, fill: 2.7, up: 15, night: 0 },
  { at: 0.3, top: 0x3f9bcb, low: 0xd3ebf3, sun: 0xfff0d8, power: 3.6, sky: 0xd8edf6, fill: 2.7, up: 44, night: 0 },
  { at: 0.55, top: 0x4795c0, low: 0xf4e7cd, sun: 0xffe0ac, power: 3.5, sky: 0xe2ebea, fill: 2.6, up: 30, night: 0 },
  { at: 0.78, top: 0x4f7fae, low: 0xffb079, sun: 0xff9a4f, power: 3.3, sky: 0xe3c6c0, fill: 2.3, up: 11, night: 0.25 },
  { at: 1, top: 0x10264d, low: 0xd9735f, sun: 0xff7d55, power: 0.7, sky: 0x7486c4, fill: 1.5, up: 3, night: 1 },
];
// The two lights an hour lies between, and how far it is from the first to the second.
export function lightAt(hour: number): { a: Light; b: Light; k: number } {
  const i = Math.max(0, DAY.findLastIndex((l) => l.at <= hour)), a = DAY[i], b = DAY[i + 1] ?? a;
  return { a, b, k: a === b ? 0 : Math.min(1, Math.max(0, (hour - a.at) / (b.at - a.at))) };
}
// The day passes as the journey does: sunrise before it starts, dusk by the destination.
export const hourOf = (target: number | null) => (target == null ? 0 : Math.min(1, 0.05 + target * 1.15));
