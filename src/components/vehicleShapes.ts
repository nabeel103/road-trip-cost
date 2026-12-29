// One shape per vehicle type, drawn flat on its card (VehiclePicture) and given depth on the 3D road (sceneCar), so
// both show the same vehicle. Units: x runs rear to front, y up from the road.
export type XY = [number, number];
// belt: the body's top edge, rear to front. sill: its bottom. roof: the line of the glass and roof, rear to front.
// r: wheel radius. half: half the body's width.
export type Shape = { belt: XY[]; sill: number; roof: XY[]; wheels: [number, number]; r: number; half: number; colour: number };

const SEDAN: Shape = {
  belt: [[-2.15, 0.98], [-1.75, 1.05], [-0.9, 1.02], [0.9, 1], [1.6, 0.92], [2.15, 0.74]], sill: 0.27,
  roof: [[-1.9, 1], [-1.05, 1.41], [-0.2, 1.52], [0.45, 1.44], [1.25, 0.94]], wheels: [-1.3, 1.34], r: 0.39, half: 0.95, colour: 0xe4573d,
};
const SHAPES: Record<string, Shape> = {
  small: {
    belt: [[-1.7, 1], [-1.35, 1.08], [0.75, 1.02], [1.3, 0.94], [1.7, 0.77]], sill: 0.28,
    roof: [[-1.66, 1], [-1.42, 1.48], [-0.6, 1.66], [0.2, 1.57], [1.05, 0.96]], wheels: [-1.08, 1.12], r: 0.37, half: 0.86, colour: 0xffc22e,
  },
  sedan: SEDAN,
  suv: {
    belt: [[-2.18, 1.18], [-1.7, 1.27], [0.9, 1.23], [1.7, 1.13], [2.18, 0.94]], sill: 0.42,
    roof: [[-2.12, 1.18], [-1.86, 1.74], [-0.9, 1.9], [0.2, 1.83], [1.1, 1.16]], wheels: [-1.35, 1.4], r: 0.49, half: 1, colour: 0x1f7a8c,
  },
  van: {
    belt: [[-2.35, 1.16], [-1.9, 1.24], [1.4, 1.18], [2, 1], [2.35, 0.8]], sill: 0.32,
    roof: [[-2.32, 1.16], [-2.16, 1.94], [-1.2, 2.1], [0.9, 2.05], [2, 0.98]], wheels: [-1.5, 1.55], r: 0.41, half: 0.98, colour: 0xe8eef0,
  },
};
export const shapeOf = (vehicle: string): Shape => SHAPES[vehicle] ?? SEDAN;

// The height of a line of points at x: a smooth curve through them that never bulges past one (monotone cubic).
export function lineAt(p: XY[], x: number): number {
  const last = p.length - 1;
  if (x <= p[0][0]) return p[0][1];
  if (x >= p[last][0]) return p[last][1];
  const rise = (i: number) => (p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]);
  const slope = (i: number) => {
    if (i === 0 || i === last) return rise(i ? i - 1 : 0);
    const a = rise(i - 1), b = rise(i);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const i = p.findIndex(([px]) => px > x) - 1, w = p[i + 1][0] - p[i][0], u = (x - p[i][0]) / w;
  return (1 + 2 * u) * (1 - u) ** 2 * p[i][1] + u * (1 - u) ** 2 * w * slope(i)
    + u * u * (3 - 2 * u) * p[i + 1][1] + u * u * (u - 1) * w * slope(i + 1);
}

// A slice across the vehicle, u from the rear (0) to the front (1): where it is, its bottom, top and half its width.
// The ends close in a tight curve, as bumpers do.
export type Slice = { x: number; lo: number; hi: number; half: number };
const closing = (u: number, n: number) => Math.max(0, 1 - Math.abs(2 * u - 1) ** n) ** (1 / n);
export function bodySlice({ belt, sill, half }: Shape, u: number): Slice {
  const x = belt[0][0] + (belt.at(-1)![0] - belt[0][0]) * u, top = lineAt(belt, x);
  const mid = (top + sill) / 2, h = ((top - sill) / 2) * closing(u, 11);
  return { x, lo: mid - h, hi: mid + h, half: half * closing(u, 7) };
}
export function roofSlice({ roof, half }: Shape, u: number): Slice {
  const x = roof[0][0] + (roof.at(-1)![0] - roof[0][0]) * u, lo = Math.min(roof[0][1], roof.at(-1)![1]) - 0.12;
  return { x, lo, hi: lineAt(roof, x), half: half * 0.88 * closing(u, 14) };
}

// Side views as outlines, their points closer together at the ends, where they curve most.
const CUTS = Array.from({ length: 49 }, (_, i) => (1 - Math.cos((i / 48) * Math.PI)) / 2);
export const bodyOutline = (s: Shape): XY[] => {
  const cuts = CUTS.map((u) => bodySlice(s, u));
  return [...cuts.map(({ x, hi }): XY => [x, hi]), ...cuts.toReversed().map(({ x, lo }): XY => [x, lo])];
};
export const roofLine = (s: Shape): XY[] => CUTS.map((u) => { const { x, hi } = roofSlice(s, u); return [x, hi]; });
