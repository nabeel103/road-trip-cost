// One side view per vehicle type, drawn flat on its card (VehiclePicture) and given depth on the 3D road (RoadScene),
// so both show the same vehicle. Scene units: x runs rear to front, y up from the road.
export type XY = [number, number];
// body: its upper outline, rear bottom to front bottom. cabin: rear bottom, rear top, front top, front bottom.
// windows: side windows, as [from, to] shares of the cabin's length. wheels: rear and front x, and their radius.
type Shape = { body: XY[]; cabin: [XY, XY, XY, XY]; windows: [number, number][]; wheels: [number, number]; r: number; colour: number };

const SEDAN: Shape = {
  body: [[-2.1, 0.4], [-2.12, 0.92], [-1.95, 1.04], [-1.2, 1.07], [0.95, 1.02], [1.85, 0.9], [2.08, 0.72], [2.1, 0.4]],
  cabin: [[-1.6, 1.03], [-0.85, 1.5], [0.2, 1.52], [1.05, 1]], windows: [[0.1, 0.48], [0.54, 0.9]], wheels: [-1.3, 1.3], r: 0.38, colour: 0x0f6b4f,
};
const SHAPES: Record<string, Shape> = {
  small: {
    body: [[-1.65, 0.4], [-1.7, 1], [-1.58, 1.1], [0.85, 1.06], [1.5, 0.92], [1.68, 0.72], [1.68, 0.4]],
    cabin: [[-1.62, 1.06], [-1.35, 1.6], [0.1, 1.63], [0.95, 1.03]], windows: [[0.08, 0.46], [0.53, 0.9]], wheels: [-1.08, 1.08], r: 0.36, colour: 0xf2a516,
  },
  sedan: SEDAN,
  suv: {
    body: [[-2.15, 0.52], [-2.22, 1.18], [-2.1, 1.28], [0.95, 1.26], [2.02, 1.14], [2.2, 0.92], [2.2, 0.52]],
    cabin: [[-2.12, 1.24], [-1.88, 1.86], [0.15, 1.89], [0.98, 1.23]], windows: [[0.06, 0.28], [0.33, 0.6], [0.65, 0.92]], wheels: [-1.35, 1.4], r: 0.48, colour: 0x4a5058,
  },
  van: {
    body: [[-2.3, 0.42], [-2.34, 1.2], [-2.24, 1.28], [1.55, 1.26], [2.2, 1.02], [2.32, 0.76], [2.32, 0.42]],
    cabin: [[-2.28, 1.24], [-2.2, 2], [1, 2.03], [1.75, 1.22]], windows: [[0.05, 0.3], [0.35, 0.6], [0.66, 0.92]], wheels: [-1.45, 1.5], r: 0.4, colour: 0x2f6fb5,
  },
};
export const shapeOf = (vehicle: string): Shape => SHAPES[vehicle] ?? SEDAN;

// The whole body outline: the upper line, then back along the bottom with an arch cut over each wheel.
export function bodyOutline({ body, wheels, r }: Shape): XY[] {
  const arch = (cx: number): XY[] => Array.from({ length: 11 }, (_, i) => {
    const a = (i / 10) * Math.PI, R = r + 0.07;
    return [cx + Math.cos(a) * R, Math.max(body[0][1], r + Math.sin(a) * R)];
  });
  return [...body, ...arch(wheels[1]), ...arch(wheels[0])];
}

// Side windows: panes inside the cabin's four corners, leaving pillars, sill and roof.
export function windowPanes({ cabin: [rb, rt, ft, fb], windows }: Shape): XY[][] {
  const mix = (a: XY, b: XY, k: number): XY => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  const at = (u: number, v: number) => mix(mix(rb, fb, u), mix(rt, ft, u), v);
  return windows.map(([a, b]) => [at(a, 0.14), at(a, 0.8), at(b, 0.8), at(b, 0.14)]);
}
