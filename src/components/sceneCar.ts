// A vehicle for the 3D road: its shape (vehicleShapes) lofted into a smooth painted body with a glass top, alloy
// wheels and light bars that glow after dark. Drives towards +z.
import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { bodySlice, lineAt, roofSlice, shapeOf, type Shape, type Slice } from "./vehicleShapes";

export type Car = { root: T.Group; lean: T.Group; wheels: T.Group[]; r: number; light: (night: number, brake: number) => void; dispose: () => void };

const spow = (v: number, p: number) => Math.sign(v) * Math.abs(v) ** p;

// A skin over slices, each a rounded rectangle. from/to: the part of the length; arc: the part of the way round
// (0 and 1 are underneath, 0.5 the top). lean: how much narrower the top is. grow: a little outside the slices.
// cuts: how many slices it is made of.
function loft(cut: (u: number) => Slice, { from = 0, to = 1, arc = [0, 1], lean = 0, grow = 0, corner = 4.5, cuts = 52 } = {}) {
  const NU = cuts, NV = 44, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= NU; i++) {
    const { x, lo, hi, half } = cut(from + (to - from) * ((1 - Math.cos((i / NU) * Math.PI)) / 2));
    for (let j = 0; j <= NV; j++) {
      const a = (arc[0] + (arc[1] - arc[0]) * (j / NV)) * Math.PI * 2 - Math.PI / 2;
      const up = spow(Math.sin(a), 2 / corner);
      pos.push(x, (lo + hi) / 2 + up * ((hi - lo) / 2 + grow), spow(Math.cos(a), 2 / corner) * (half + grow) * (1 - (lean * (up + 1)) / 2));
      if (i < NU && j < NV) { const p = i * (NV + 1) + j, q = p + NV + 1; idx.push(p, q, p + 1, q, q + 1, p + 1); }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// A thin line drawn over such a skin, across it at u: the gap round a door, a bonnet, a boot.
function seam(cut: (u: number) => Slice, u: number, arc: [number, number], corner = 4.5) {
  const { x, lo, hi, half } = cut(u), pts = Array.from({ length: 17 }, (_, i) => {
    const a = arc[0] + (arc[1] - arc[0]) * (i / 16);
    return new T.Vector3(x, (lo + hi) / 2 + spow(Math.sin(a), 2 / corner) * ((hi - lo) / 2), spow(Math.cos(a), 2 / corner) * half);
  });
  return new T.TubeGeometry(new T.CatmullRomCurve3(pts), 32, 0.01, 5);
}

type Stuff = "paint" | "glass" | "dark" | "alloy" | "trim" | "caliper" | "head" | "tail" | "amber";
// A kind of vehicle's parts, joined by what they are made of. on: the wheel they turn with, or -1 for the body.
type CarShape = { joined: { on: number; of: Stuff; g: T.BufferGeometry }[]; axles: [number, number, number][] };
function carShape(vehicle: string): CarShape {
  const s: Shape = shapeOf(vehicle), front = s.belt.at(-1)![0], rear = s.belt[0][0], axles: CarShape["axles"] = [];
  const paint = "paint", glass = "glass", dark = "dark", alloy = "alloy", trim = "trim", caliper = "caliper", head = "head", tail = "tail", amber = "amber";
  // Parts of one material are joined into one mesh: a car has some 80 parts, and the scene ten cars.
  const parts = new Map<number, Map<Stuff, T.BufferGeometry[]>>();
  const part = (g: T.BufferGeometry, m: Stuff, x = 0, y = 0, z = 0, to = -1) => {
    const plain = g.index ? g.toNonIndexed() : g;
    if (plain !== g) g.dispose();
    plain.deleteAttribute("uv"); plain.clearGroups();
    if (!parts.has(to)) parts.set(to, new Map());
    const of = parts.get(to)!;
    of.set(m, [...(of.get(m) ?? []), plain.translate(x, y, z)]);
  };
  const box = (m: Stuff, sx: number, sy: number, sz: number, x: number, y: number, z = 0) => part(new RoundedBoxGeometry(sx, sy, sz, 2, Math.min(sx, sy, sz) * 0.35), m, x, y, z);

  const body = (u: number) => bodySlice(s, u), top = (u: number) => roofSlice(s, u), uOf = (x: number) => (x - rear) / (front - rear);
  // How far out the body's side is at a place along it and up it.
  const sideAt = (x: number, y: number) => { const { lo, hi, half } = body(uOf(x)), k = (y - (lo + hi) / 2) / ((hi - lo) / 2); return half * Math.max(0, 1 - Math.abs(k) ** 4.5) ** (1 / 4.5); };
  part(loft(body), paint);
  part(loft(top, { lean: 0.24, corner: 5 }), glass);
  // The painted roof: the glass top's upper skin, where it is near its full height; and the pillars down from it.
  const peak = Math.max(...s.roof.map(([, y]) => y)), us = Array.from({ length: 101 }, (_, i) => i / 100).filter((u) => top(u).hi > peak - 0.13);
  part(loft(top, { from: us[0], to: us.at(-1)!, arc: [0.335, 0.665], lean: 0.24, corner: 5, grow: 0.014 }), paint);
  const cabin = [s.roof[0][0], s.roof.at(-1)![0]], uTop = (x: number) => (x - cabin[0]) / (cabin[1] - cabin[0]);
  const doors = [s.wheels[0] + s.r + 0.12, (s.wheels[0] + s.wheels[1]) / 2 - 0.02, s.wheels[1] - s.r - 0.1];
  for (const arc of [[0.17, 0.35], [0.65, 0.83]]) for (const [x, m] of [[doors[1], dark], [doors[0] + 0.08, paint]] as const) part(loft(top, { from: uTop(x) - 0.012, to: uTop(x) + 0.012, arc, lean: 0.24, corner: 5, grow: 0.008, cuts: 2 }), m);

  // Gaps round the doors, bonnet and boot; door handles.
  for (const flip of [0, 1]) for (const x of doors) part(seam(body, uOf(x), flip ? [Math.PI + 0.9, Math.PI - 1.2] : [-0.9, 1.2]), dark);
  part(seam(body, uOf(cabin[1] + 0.1), [1.15, Math.PI - 1.15]), dark);
  part(seam(body, uOf(Math.max(cabin[0] - 0.02, rear + 0.12)), [1.15, Math.PI - 1.15]), dark);
  for (const side of [-1, 1]) for (const x of [doors[0] + 0.2, doors[1] + 0.2]) { const y = lineAt(s.belt, x) - 0.2; box(alloy, 0.2, 0.035, 0.05, x, y, side * (sideAt(x, y) + 0.012)); }

  // Light bars across the whole width, a barred grille and bumpers in dark trim, fog lamps, indicators, mirrors, plates.
  const noseY = lineAt(s.belt, front), tailY = lineAt(s.belt, rear);
  box(head, 0.08, 0.035, s.half * 1.2, front - 0.035, noseY - 0.13);
  for (const side of [-1, 1]) {
    box(trim, 0.15, 0.13, 0.42, front - 0.09, noseY - 0.13, side * s.half * 0.54);
    for (const k of [-0.09, 0.09]) box(head, 0.16, 0.075, 0.15, front - 0.083, noseY - 0.13, side * s.half * 0.54 + k);
    box(amber, 0.1, 0.035, 0.16, front - 0.055, noseY - 0.215, side * s.half * 0.6);
    box(alloy, 0.1, 0.07, 0.12, front - 0.035, s.sill + 0.13, side * s.half * 0.5);
    part(new T.CylinderGeometry(0.042, 0.042, 0.16, 16, 1, true).rotateZ(Math.PI / 2), alloy, rear + 0.02, s.sill + 0.02, side * s.half * 0.6);
  }
  box(tail, 0.1, 0.06, s.half * 1.42, rear + 0.03, tailY - 0.17);
  box(trim, 0.12, 0.2, s.half * 1.2, front - 0.05, s.sill + 0.13);
  for (const k of [0, 1, 2]) box(alloy, 0.03, 0.014, s.half * 0.8, front + 0.012, s.sill + 0.08 + k * 0.05);
  box(trim, 0.12, 0.2, s.half * 1.4, rear + 0.05, s.sill + 0.12);
  box(alloy, 0.05, 0.13, 0.46, rear - 0.01, s.sill + 0.33);
  box(trim, 0.16, 0.06, 0.025, cabin[0] + (cabin[1] - cabin[0]) * 0.3, lineAt(s.roof, cabin[0] + (cabin[1] - cabin[0]) * 0.3) + 0.03); // aerial
  const [mx, my] = [cabin[1] - 0.32, s.roof.at(-1)![1] + 0.12];
  for (const side of [-1, 1]) {
    box(paint, 0.12, 0.11, 0.18, mx, my, side * (s.half + 0.05));
    box(alloy, 0.02, 0.08, 0.14, mx - 0.06, my, side * (s.half + 0.05));
    box(trim, front - rear - 1.5, 0.07, 0.08, (s.wheels[0] + s.wheels[1]) / 2, s.sill + 0.06, side * (s.half - 0.03)); // side skirt
  }

  // Wheels: a dark arch in the body, then a grooved tyre, rim, brake disc and five double spokes.
  s.wheels.forEach((x) => [-1, 1].forEach((side) => {
    const arch = new T.Shape().absarc(0, 0, s.r + 0.055, 0, Math.PI).lineTo(-s.r - 0.055, s.sill - s.r + 0.02).lineTo(s.r + 0.055, s.sill - s.r + 0.02);
    part(new T.ShapeGeometry(arch, 24).rotateY(side < 0 ? Math.PI : 0), dark, x, s.r, side * (s.half + 0.003));
    const w = axles.push([x, s.r, side * (s.half - 0.06)]) - 1;
    // A tyre's outline, turned round its axle: flat across the road, with three grooves.
    const R = s.r, tyre = [[R * 0.7, -0.1], [R * 0.86, -0.125], [R * 0.96, -0.115], [R, -0.09], ...[-0.05, 0, 0.05].flatMap((g) => [[R, g - 0.012], [R - 0.014, g - 0.008], [R - 0.014, g + 0.008], [R, g + 0.012]]), [R, 0.09], [R * 0.96, 0.115], [R * 0.86, 0.125], [R * 0.7, 0.1]];
    part(new T.LatheGeometry(tyre.map(([a, b]) => new T.Vector2(a, b)), 40).rotateX(Math.PI / 2), dark, 0, 0, 0, w);
    part(new T.CylinderGeometry(R * 0.71, R * 0.71, 0.1, 30).rotateX(Math.PI / 2), trim, 0, 0, side * -0.02, w);
    part(new T.CylinderGeometry(R * 0.5, R * 0.5, 0.02, 30).rotateX(Math.PI / 2), alloy, 0, 0, side * 0.045, w);
    part(new T.TorusGeometry(R * 0.7, 0.022, 10, 40), alloy, 0, 0, side * 0.105, w);
    part(new T.CylinderGeometry(0.05, 0.06, 0.05, 16).rotateX(Math.PI / 2), alloy, 0, 0, side * 0.1, w);
    for (let k = 0; k < 10; k++) part(new RoundedBoxGeometry(R * 0.68, 0.035, 0.035, 1, 0.01).translate(R * 0.36, k % 2 ? 0.028 : -0.028, 0).rotateZ((Math.floor(k / 2) * Math.PI * 2) / 5), alloy, 0, 0, side * 0.095, w);
    part(new RoundedBoxGeometry(0.09, R * 0.42, 0.05, 1, 0.015), caliper, x + R * 0.42, R, side * (s.half - 0.005));
  }));
  return { axles, joined: [...parts].flatMap(([on, of]) => [...of].map(([m, gs]) => { const g = mergeGeometries(gs); for (const x of gs) x.dispose(); return { on, of: m, g }; })) };
}

// Makes cars, working out each kind's shape only once. glow: a soft round light, for the lamps after dark. The paint and
// glass mirror the scene's own sky.
export function makeGarage(glow: T.Texture) {
  const kinds = new Map<string, CarShape>();
  const kind = (vehicle: string) => { if (!kinds.has(vehicle)) kinds.set(vehicle, carShape(vehicle)); return kinds.get(vehicle)!; };
  return {
    car: (vehicle: string, colour?: number) => makeCar(vehicle, kind(vehicle), glow, colour),
    dispose: () => { for (const { joined } of kinds.values()) for (const { g } of joined) g.dispose(); },
  };
}

function makeCar(vehicle: string, { joined, axles }: CarShape, glow: T.Texture, colour?: number): Car {
  const s: Shape = shapeOf(vehicle), front = s.belt.at(-1)![0], rear = s.belt[0][0], noseY = lineAt(s.belt, front), tailY = lineAt(s.belt, rear);
  const bin: { dispose: () => void }[] = [];
  const own = <X extends { dispose: () => void }>(x: X) => { bin.push(x); return x; };
  const metal = (color: number, metalness: number, roughness: number) => own(new T.MeshStandardMaterial({ color, metalness, roughness }));
  const head = own(new T.MeshBasicMaterial({ color: 0xfff6e0 })), tail = own(new T.MeshBasicMaterial({ color: 0x8e1420 }));
  const stuff: Record<Stuff, T.Material> = {
    paint: own(new T.MeshPhysicalMaterial({ color: colour ?? s.colour, metalness: 0.3, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.04 })),
    glass: metal(0x4a626d, 0.92, 0.05), dark: metal(0x10191d, 0, 0.85), alloy: metal(0xcfd8dc, 0.95, 0.24), trim: metal(0x1c282d, 0.2, 0.5), caliper: metal(0xb3261e, 0.2, 0.4), amber: metal(0xff9a2e, 0, 0.25), head, tail,
  };

  const root = new T.Group(), lean = new T.Group(), shell = new T.Group();
  root.add(lean); lean.add(shell);
  shell.rotation.y = -Math.PI / 2; // shapes run along +x; the car drives along +z
  const add = (g: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0, to: T.Object3D = shell) => {
    const mesh = new T.Mesh(g, m); mesh.position.set(x, y, z); mesh.castShadow = true; to.add(mesh); return mesh;
  };
  const wheels = axles.map((at) => { const w = new T.Group(); w.position.set(...at); shell.add(w); return w; });
  for (const { on, of, g } of joined) add(g, stuff[of], 0, 0, 0, on < 0 ? shell : wheels[on]);

  // After dark: a halo at each lamp and light on the road ahead and behind. Drawn, not real lights: any number are cheap.
  const halos = [[front + 0.12, noseY - 0.12, 0xffedc4, 1.1], [rear - 0.12, tailY - 0.16, 0xff2b3a, 0.9]].flatMap(([x, y, c, size]) => [-1, 1].map((side) => {
    const m = own(new T.SpriteMaterial({ map: glow, color: c, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    const p = new T.Sprite(m); p.position.set(x, y, side * s.half * 0.7); p.scale.setScalar(size); shell.add(p);
    return m;
  }));
  const pools = [[front + 5.5, 12, 5.4, 0xffe2a8], [rear - 0.35, 2.2, 2.6, 0xff2b3a]].map(([x, len, wide, c]) => {
    const m = own(new T.MeshBasicMaterial({ map: glow, color: c, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false }));
    const pool = add(own(new T.PlaneGeometry(len, wide).rotateX(-Math.PI / 2)), m, x, 0.05); pool.castShadow = false;
    return m;
  });
  // A soft dark patch under the car: grounds it whatever the sun does.
  const under = add(own(new T.PlaneGeometry(front - rear + 1.1, s.half * 2 + 1).rotateX(-Math.PI / 2)), own(new T.MeshBasicMaterial({ map: glow, color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false })), 0, 0.035, 0, shell);
  under.castShadow = false;

  // Lit lamps are brighter than white, so they glow (sceneFx).
  const dim = new T.Color(0x8e1420), lit = new T.Color(0xff1c2c).multiplyScalar(4), beamC = new T.Color(0xfff0cf);
  return {
    root, lean, wheels, r: s.r,
    light: (night, brake) => {
      tail.color.lerpColors(dim, lit, Math.min(1, night * 0.6 + brake));
      head.color.copy(beamC).multiplyScalar(1 + night * 5);
      halos.forEach((m, i) => { m.opacity = i < 2 ? night * 0.5 : Math.min(1, night * 0.3 + brake * 0.35); m.visible = m.opacity > 0.01; });
      pools[0].opacity = night * 0.6;
      pools[1].opacity = night * (0.16 + brake * 0.2);
      pools.forEach((m) => { m.visible = m.opacity > 0.01; });
    },
    dispose: () => { root.removeFromParent(); for (const x of bin) x.dispose(); },
  };
}
