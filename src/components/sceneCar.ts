// A vehicle for the 3D road: its shape (vehicleShapes) lofted into a smooth painted body with a glass top, alloy
// wheels and light bars that glow after dark. Drives towards +z.
import * as T from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { bodySlice, lineAt, roofSlice, shapeOf, type Shape, type Slice } from "./vehicleShapes";

export type Car = { root: T.Group; lean: T.Group; wheels: T.Group[]; r: number; light: (night: number, brake: number) => void; dispose: () => void };

const spow = (v: number, p: number) => Math.sign(v) * Math.abs(v) ** p;

// A skin over slices, each a rounded rectangle. from/to: the part of the length; arc: the part of the way round
// (0 and 1 are underneath, 0.5 the top). lean: how much narrower the top is. grow: a little outside the slices.
function loft(cut: (u: number) => Slice, { from = 0, to = 1, arc = [0, 1], lean = 0, grow = 0, corner = 4.5 } = {}) {
  const NU = 52, NV = 44, pos: number[] = [], idx: number[] = [];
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

// reflections: the surroundings the paint and glass mirror. glow: a soft round light, for the lamps after dark.
export function makeCar(vehicle: string, reflections: T.Texture, glow: T.Texture, colour?: number): Car {
  const s: Shape = shapeOf(vehicle), front = s.belt.at(-1)![0], rear = s.belt[0][0];
  const bin: { dispose: () => void }[] = [];
  const own = <X extends { dispose: () => void }>(x: X) => { bin.push(x); return x; };
  const metal = (c: number, metalness: number, roughness: number, shine: number) =>
    own(new T.MeshStandardMaterial({ color: c, metalness, roughness, envMap: reflections, envMapIntensity: shine }));
  const paint = own(new T.MeshPhysicalMaterial({ color: colour ?? s.colour, metalness: 0.15, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.06, envMap: reflections, envMapIntensity: 0.75 }));
  const glass = metal(0x0d1f27, 0.4, 0.08, 1.3), dark = metal(0x10191d, 0, 0.8, 0.3), alloy = metal(0xcfd8dc, 0.85, 0.3, 1), trim = metal(0x1c282d, 0.2, 0.6, 0.5);
  const head = own(new T.MeshBasicMaterial({ color: 0xfff6e0 })), tail = own(new T.MeshBasicMaterial({ color: 0x8e1420 }));

  const root = new T.Group(), lean = new T.Group(), shell = new T.Group();
  root.add(lean); lean.add(shell);
  shell.rotation.y = -Math.PI / 2; // shapes run along +x; the car drives along +z
  const add = (g: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0, to: T.Object3D = shell) => {
    const mesh = new T.Mesh(own(g), m); mesh.position.set(x, y, z); mesh.castShadow = true; to.add(mesh); return mesh;
  };
  const box = (m: T.Material, sx: number, sy: number, sz: number, x: number, y: number, z = 0) => add(new RoundedBoxGeometry(sx, sy, sz, 2, Math.min(sx, sy, sz) * 0.35), m, x, y, z);

  const body = (u: number) => bodySlice(s, u), top = (u: number) => roofSlice(s, u);
  add(loft(body), paint);
  add(loft(top, { lean: 0.24, corner: 5 }), glass);
  // The painted roof: the glass top's upper skin, where it is near its full height.
  const peak = Math.max(...s.roof.map(([, y]) => y)), us = Array.from({ length: 101 }, (_, i) => i / 100).filter((u) => top(u).hi > peak - 0.13);
  add(loft(top, { from: us[0], to: us.at(-1)!, arc: [0.335, 0.665], lean: 0.24, corner: 5, grow: 0.014 }), paint);

  // Light bars across the whole width, a grille and bumpers in dark trim, mirrors, a number plate.
  const noseY = lineAt(s.belt, front), tailY = lineAt(s.belt, rear);
  box(head, 0.08, 0.035, s.half * 1.2, front - 0.035, noseY - 0.13);
  for (const side of [-1, 1]) box(head, 0.16, 0.085, 0.34, front - 0.085, noseY - 0.13, side * s.half * 0.54);
  box(tail, 0.1, 0.06, s.half * 1.42, rear + 0.03, tailY - 0.17);
  box(trim, 0.12, 0.2, s.half * 1.2, front - 0.05, s.sill + 0.13);
  box(trim, 0.12, 0.2, s.half * 1.4, rear + 0.05, s.sill + 0.12);
  box(alloy, 0.05, 0.13, 0.46, rear - 0.01, s.sill + 0.33);
  const [mx, my] = [s.roof.at(-1)![0] - 0.32, s.roof.at(-1)![1] + 0.12];
  for (const side of [-1, 1]) {
    box(trim, 0.1, 0.1, 0.17, mx, my, side * (s.half + 0.03));
    box(trim, front - rear - 1.5, 0.07, 0.08, (s.wheels[0] + s.wheels[1]) / 2, s.sill + 0.06, side * (s.half - 0.03)); // side skirt
  }

  // Wheels: a dark arch in the body, then tyre, rim and five spokes.
  const wheels = s.wheels.flatMap((x) => [-1, 1].map((side) => {
    const arch = new T.Shape().absarc(0, 0, s.r + 0.055, 0, Math.PI).lineTo(-s.r - 0.055, s.sill - s.r + 0.02).lineTo(s.r + 0.055, s.sill - s.r + 0.02);
    add(new T.ShapeGeometry(arch, 24).rotateY(side < 0 ? Math.PI : 0), dark, x, s.r, side * (s.half + 0.003));
    const w = new T.Group();
    w.position.set(x, s.r, side * (s.half - 0.06));
    shell.add(w);
    add(new T.TorusGeometry(s.r - 0.09, 0.09, 12, 36).scale(1, 1, 1.35), dark, 0, 0, 0, w);
    add(new T.CylinderGeometry(s.r * 0.72, s.r * 0.72, 0.14, 30).rotateX(Math.PI / 2), trim, 0, 0, 0, w);
    add(new T.TorusGeometry(s.r * 0.7, 0.025, 8, 36), alloy, 0, 0, side * 0.09, w);
    for (let k = 0; k < 5; k++) add(new T.BoxGeometry(s.r * 0.7, 0.07, 0.03).translate(s.r * 0.35, 0, 0).rotateZ((k * Math.PI * 2) / 5), alloy, 0, 0, side * 0.09, w);
    return w;
  }));

  // After dark: a halo at each lamp and light on the road ahead and behind. Drawn, not real lights: any number are cheap.
  const halos = [[front + 0.12, noseY - 0.12, 0xffedc4, 1.5], [rear - 0.12, tailY - 0.16, 0xff2b3a, 1.2]].flatMap(([x, y, c, size]) => [-1, 1].map((side) => {
    const m = own(new T.SpriteMaterial({ map: glow, color: c, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
    const p = new T.Sprite(m); p.position.set(x, y, side * s.half * 0.7); p.scale.setScalar(size); shell.add(p);
    return m;
  }));
  const pools = [[front + 5.5, 12, 5.4, 0xffe2a8], [rear - 0.35, 2.2, 2.6, 0xff2b3a]].map(([x, len, wide, c]) => {
    const m = own(new T.MeshBasicMaterial({ map: glow, color: c, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0, fog: false }));
    const pool = add(new T.PlaneGeometry(len, wide).rotateX(-Math.PI / 2), m, x, 0.05); pool.castShadow = false;
    return m;
  });
  // A soft dark patch under the car: grounds it whatever the sun does.
  const under = add(new T.PlaneGeometry(front - rear + 1.1, s.half * 2 + 1).rotateX(-Math.PI / 2), own(new T.MeshBasicMaterial({ map: glow, color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false })), 0, 0.035, 0, shell);
  under.castShadow = false;

  const dim = new T.Color(0x8e1420), lit = new T.Color(0xff3040);
  return {
    root, lean, wheels, r: s.r,
    light: (night, brake) => {
      tail.color.lerpColors(dim, lit, Math.min(1, night * 0.6 + brake));
      halos.forEach((m, i) => { m.opacity = i < 2 ? night * 0.9 : Math.min(1, night * 0.55 + brake * 0.5); m.visible = m.opacity > 0.01; });
      pools[0].opacity = night * 0.6;
      pools[1].opacity = night * (0.16 + brake * 0.2);
      pools.forEach((m) => { m.visible = m.opacity > 0.01; });
    },
    dispose: () => { root.removeFromParent(); for (const x of bin) x.dispose(); },
  };
}
