"use client";
// Toy-style 3D road behind every screen but the result.
// With a route (the real Google road, from /api/route): the road takes the route's shape, its small kinks smoothed
// out and stretched to one length so every trip is the same drive, with a straight run before the start and after the destination. Each place
// stands about where it is along it as a roadside sign; stops and the destination get a few houses. Villages (huts,
// shops), petrol stations and highway furniture line the way: scenery, not real places.
// target = progress through the journey (0 = start, 1 = destination); null = wait just short of the start sign.
// Without a route (intro, nothing picked yet): a winding closed loop the car drives round forever.
// scenery = the look of where the trip goes (mountains from real elevation, or the latitude's climate).
// vehicle = the traveller's choice (small, sedan, SUV, van): the toy car changes to match, with a small pop.
// Always a full-bleed background: the screen's content sits on the right (desktop) or bottom (phone), so the view
// is shifted to keep the car in the open part of the screen. Toll barriers lift as the car reaches them; clouds
// drift. Reduced motion: one still frame.
import { useEffect, useRef } from "react";
import { useT } from "@/i18n/I18n.tsx";
import type { Scenery } from "@/lib/data.ts";
import type { LatLng } from "@/lib/tolls.ts";
import { drive } from "./drive";
import { bodyOutline, shapeOf, windowPanes, type XY } from "./vehicleShapes";

// line: the road, [lat, lng]; at: how far along it (0–1) each place is; names: the places, in driving order.
export type SceneRoute = { line: LatLng[]; at: number[]; names: string[] };

const ROUTE_LEN = 600; // scene units every route is scaled to
const LEAD = 70; // straight road before the start and after the destination
const IDLE = -0.03; // where the car waits before the journey: just short of the start sign
const GATES = [0.3, 0.65]; // toll gates, as route progress (decoration: the real tolls are on the result)
const LOOP_GATES = [0.1, 0.35, 0.6, 0.85];
const GANTRIES = [0.15, 0.48, 0.85]; // overhead signs naming the destination, clear of the gates
const STATIONS = [0.22, 0.75]; // petrol stations
const LOOP_SPEED = 0.012; // laps a second round the loop
const SMOOTH = { step: 5, passes: 14 }; // road points this far apart, each averaged with its neighbours this often
const CAM_EASE = 3.2; // how firmly the camera follows, per second

// sky: top and horizon of the backdrop (the horizon is also the fog). greens: tree colours. far: the distant ring.
type Look = { sky: [string, string]; ground: number; tree: "pine" | "round" | "palm"; trees: number; greens: number[]; hills: [number, number]; far: "snow" | "hill"; farC: number };
const LOOKS: Record<Scenery, Look> = {
  temperate: { sky: ["#cfe4ee", "#e8eee9"], ground: 0xcfe0c6, tree: "round", trees: 420, greens: [0x2e8b62, 0x4f9e5f, 0x6aa84f], hills: [0xa9cfb6, 0x93c2a4], far: "hill", farC: 0x9fb8a8 },
  mountain: { sky: ["#cfe4ee", "#e8eee9"], ground: 0xcfe0c6, tree: "pine", trees: 480, greens: [0x1f7a55, 0x2e8b62, 0x3f9b6e], hills: [0xa9cfb6, 0x93c2a4], far: "snow", farC: 0x8e9c95 },
  cold: { sky: ["#d9e4ec", "#eef2f5"], ground: 0xe6ecef, tree: "pine", trees: 260, greens: [0x2d5a4a, 0x3b6b58, 0x4a7a66], hills: [0xdfe7ea, 0xcfd9de], far: "snow", farC: 0x9aa7ae },
  tropical: { sky: ["#bfe3f2", "#e6f3ea"], ground: 0xb9dc9a, tree: "palm", trees: 320, greens: [0x2f9e5a, 0x3fae66, 0x56b870], hills: [0x7fc28f, 0x6cb47f], far: "hill", farC: 0x6fa585 },
};

export default function RoadScene({ target, wide, vehicle = "sedan", scenery = "temperate", route = null }: {
  target: number | null; wide: boolean; vehicle?: string; scenery?: Scenery; route?: SceneRoute | null;
}) {
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Everything the world is built from, as one string: a new object with the same contents rebuilds nothing.
  const worldKey = JSON.stringify({ scenery, route });
  const live = useRef({
    target, wide, vehicle, worldKey, kick: () => {}, rebuild: () => {},
    setVehicle: (() => {}) as (id: string) => void,
  });
  useEffect(() => {
    live.current.target = target;
    live.current.wide = wide;
    live.current.kick();
  }, [target, wide]);
  useEffect(() => {
    if (live.current.vehicle === vehicle) return;
    live.current.vehicle = vehicle;
    live.current.setVehicle(vehicle);
    live.current.kick();
  }, [vehicle]);
  useEffect(() => {
    if (live.current.worldKey === worldKey) return;
    live.current.worldKey = worldKey;
    live.current.rebuild();
    live.current.kick();
  }, [worldKey]);

  useEffect(() => {
    let dead = false, raf = 0, cleanup = () => {};
    import("three").then((T) => {
      const cv = canvasRef.current;
      if (dead || !cv) return;
      const R = new T.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
      R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      const scene = new T.Scene();
      const fog = new T.Fog(0xe8eee9, 60, 380);
      scene.fog = fog;
      const cam = new T.PerspectiveCamera(42, 1, 0.1, 500);
      scene.add(new T.HemisphereLight(0xffffff, 0x7f9c88, 1.15));
      const sun = new T.DirectionalLight(0xfff1d6, 1.5);
      sun.position.set(30, 60, 25);
      scene.add(sun);
      const mats = new Map<number, InstanceType<typeof T.MeshLambertMaterial>>();
      const M = (c: number) => { if (!mats.has(c)) mats.set(c, new T.MeshLambertMaterial({ color: c })); return mats.get(c)!; };
      // Unlit: on sharp bends the road folds over itself, and lit from below the folds showed as dark lines.
      const roadM = new T.MeshBasicMaterial({ color: 0x343935, side: T.DoubleSide });
      const lineM = new T.MeshBasicMaterial({ color: 0xe9e6de, side: T.DoubleSide });
      let seed = 7;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

      // Shared unit shapes, scaled per object: rebuilding the world makes no new geometry but the road's.
      const trunkG = new T.CylinderGeometry(0.18, 0.24, 1, 6), coneG = new T.ConeGeometry(1.3, 3.2, 7), ballG = new T.SphereGeometry(1, 10, 8);
      const hillG = new T.SphereGeometry(1, 16, 10), peakG = new T.ConeGeometry(1, 1, 6), boxG = new T.BoxGeometry(1, 1, 1), roofG = new T.ConeGeometry(1, 1, 4);
      const dashG = new T.BoxGeometry(0.18, 0.02, 1.4), boardG = new T.PlaneGeometry(4.8, 1.2), drumG = new T.CylinderGeometry(1, 1, 1, 10), groundG = new T.PlaneGeometry(1, 1);
      const shared = [trunkG, coneG, ballG, hillG, peakG, boxG, roofG, dashG, boardG, drumG, groundG], isShared = new Set<unknown>(shared);
      const part = (g: (typeof shared)[number], c: number, y: number, sx: number, sy = sx, sz = sx) => {
        const m = new T.Mesh(g, M(c)); m.position.y = y; m.scale.set(sx, sy, sz); return m;
      };
      const box = (c: number, sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
        const m = part(boxG, c, y, sx, sy, sz); m.position.x = x; m.position.z = z; return m;
      };

      const ground = new T.Mesh(groundG, M(0xcfe0c6));
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -0.03;
      scene.add(ground);
      const world = new T.Group();
      scene.add(world);

      // The current road. closed: the loop (t wraps); open: a route (t clamps). uOf: route progress → road position.
      const W = 3.4, ARM = 2 * W - 0.4, GATE = 0x56616b;
      let curve = new T.CatmullRomCurve3([new T.Vector3(), new T.Vector3(0, 0, -1)]), L = 1, closed = true;
      let uOf = (r: number) => r;
      let arms: { t: number; pivot: InstanceType<typeof T.Group>; open: number }[] = [];
      let middle = new T.Vector3();
      const frac = (x: number) => x - Math.floor(x);
      const norm = (x: number) => (closed ? frac(x) : Math.min(1, Math.max(0, x)));
      const sideways = (x: number) => { const tg = curve.getTangentAt(norm(x)); return new T.Vector3(tg.z, 0, -tg.x).normalize(); };
      // The road's general direction around x, over a car's length or more: steadier than its direction at one point.
      const heading = (x: number, span: number) => {
        const d = curve.getPointAt(norm(x + span / L)).sub(curve.getPointAt(norm(x - span / L)));
        return d.lengthSq() > 1e-6 ? d.normalize() : curve.getTangentAt(norm(x));
      };
      // Where the camera wants to be when the car is at x: behind it and to one side, wider on large screens.
      const viewFrom = (x: number, wide: boolean) => {
        const h = heading(x, 14), side = new T.Vector3(h.z, 0, -h.x);
        const v = curve.getPointAt(norm(x)).sub(h.multiplyScalar(wide ? 13 : 11)).add(side.multiplyScalar(wide ? 7 : 2));
        return v.setY(wide ? 8 : 5.5);
      };
      const beside = (x: number, off: number) => curve.getPointAt(norm(x)).add(sideways(x).multiplyScalar(off));

      // Name boards: white on road-sign green, in the page's font and direction (Urdu reads right to left).
      const nameTexture = (name: string) => {
        const c = document.createElement("canvas");
        c.width = 640; c.height = 160;
        const tex = new T.CanvasTexture(c);
        tex.colorSpace = T.SRGBColorSpace;
        const draw = () => {
          const g = c.getContext("2d");
          if (!g) return;
          g.fillStyle = "#1f6f4a"; g.fillRect(0, 0, 640, 160);
          g.strokeStyle = "#f7f4ee"; g.lineWidth = 8; g.strokeRect(12, 12, 616, 136);
          g.fillStyle = "#f7f4ee"; g.textAlign = "center"; g.textBaseline = "middle";
          g.direction = document.dir === "rtl" ? "rtl" : "ltr";
          const font = getComputedStyle(document.body).fontFamily;
          for (let size = 76; size >= 32; size -= 4) { g.font = `700 ${size}px ${font}`; if (g.measureText(name).width <= 580) break; }
          g.fillText(name, 320, 84, 600);
          tex.needsUpdate = true;
        };
        draw();
        // The page's web font may still be loading: draw again once it's there.
        document.fonts?.ready.then(() => { draw(); if (mq.matches) R.render(scene, cam); });
        return tex;
      };

      const clearWorld = () => {
        world.traverse((o) => {
          if (!(o instanceof T.Mesh)) return;
          if (!isShared.has(o.geometry)) o.geometry.dispose(); // the road's own
          if (o instanceof T.InstancedMesh) o.dispose();
          if (o.material instanceof T.MeshBasicMaterial && o.material !== roadM && o.material !== lineM) { o.material.map?.dispose(); o.material.dispose(); } // name boards
        });
        world.clear();
      };

      // The road's points: the route projected flat (north up) and scaled to ROUTE_LEN, with a straight lead at each
      // end; or the loop. A route with no length (one point) becomes a straight road.
      const roadPoints = (line: LatLng[] | null) => {
        if (!line || line.length < 2) {
          return Array.from({ length: 14 }, (_, k) => {
            const a = (k / 14) * Math.PI * 2, r = k % 2 ? 86 : 66;
            return new T.Vector3(Math.cos(a) * r, 0, -Math.sin(a) * r);
          });
        }
        const [lat0, lng0] = line[0], kx = Math.cos((lat0 * Math.PI) / 180);
        const flat: InstanceType<typeof T.Vector3>[] = [];
        for (const [la, ln] of line) {
          const v = new T.Vector3((ln - lng0) * kx, 0, -(la - lat0));
          if (!flat.length || v.distanceTo(flat.at(-1)!) > 1e-9) flat.push(v);
        }
        let len = 0;
        for (let i = 1; i < flat.length; i++) len += flat[i].distanceTo(flat[i - 1]);
        const pts = len > 0 ? flat.map((v) => v.multiplyScalar(ROUTE_LEN / len)) : [new T.Vector3(), new T.Vector3(0, 0, -ROUTE_LEN)];
        // Points closer than a road's width make kinks the toy road can't draw: keep every one at least 4 apart.
        const kept = [pts[0]];
        for (const p of pts.slice(1, -1)) if (p.distanceTo(kept.at(-1)!) >= 4) kept.push(p);
        kept.push(pts.at(-1)!);
        // A real road's bends, shrunk to toy size, are sharp enough to throw the car and camera about: round them off.
        let even = new T.CatmullRomCurve3(kept, false, "centripetal").getSpacedPoints(Math.max(2, Math.round(ROUTE_LEN / SMOOTH.step)));
        for (let n = 0; n < SMOOTH.passes; n++) {
          even = even.map((p, i) => (i === 0 || i === even.length - 1 ? p : p.clone().multiplyScalar(2).add(even[i - 1]).add(even[i + 1]).divideScalar(4)));
        }
        const first = even[0], final = even.at(-1)!;
        const head = first.clone().sub(even[1]).normalize(), tail = final.clone().sub(even.at(-2)!).normalize();
        const lead = [2 / 3, 1 / 3]; // points along the straight ends too, so the bend into them stays round
        return [first.clone().addScaledVector(head, LEAD), ...lead.map((x) => first.clone().addScaledVector(head, LEAD * x)), ...even,
          ...lead.toReversed().map((x) => final.clone().addScaledVector(tail, LEAD * x)), final.clone().addScaledVector(tail, LEAD)];
      };

      const buildWorld = () => {
        const { scenery: kind, route: rt } = JSON.parse(live.current.worldKey) as { scenery: Scenery; route: SceneRoute | null };
        const k = LOOKS[kind] ?? LOOKS.temperate;
        clearWorld();
        seed = 7; // a look always comes out the same

        const pts = roadPoints(rt?.line ?? null);
        closed = !rt || rt.line.length < 2;
        curve = new T.CatmullRomCurve3(pts, closed, "centripetal");
        curve.arcLengthDivisions = 2000; // the default 200 is too coarse for a long road: the car's speed would pulse
        L = curve.getLength();
        uOf = closed ? (r) => r : (r) => (LEAD + r * (L - 2 * LEAD)) / L;
        const bounds = new T.Box3().setFromPoints(pts);
        middle = bounds.getCenter(new T.Vector3());
        const reach = Math.max(270, bounds.getSize(new T.Vector3()).length() / 2 + 160); // the far ring's distance

        ground.material = M(k.ground);
        ground.scale.set(reach * 2 + 400, reach * 2 + 400, 1);
        ground.position.set(middle.x, -0.03, middle.z);
        fog.color.set(k.sky[1]);

        // Everything that must stay off the road is checked against all of it: beside one stretch can be on top of
        // another where the road bends back. clear: no part of the road within r of the point.
        const road = curve.getSpacedPoints(Math.ceil(L / 3));
        const clear = (p: { x: number; z: number }, r: number) => road.every((q) => Math.hypot(q.x - p.x, q.z - p.z) >= r);

        // Tall things also stay out of the camera's way, on both screen sizes.
        const views = road.flatMap((_, i) => [true, false].map((wide) => viewFrom(i / road.length, wide)));
        const unseen = (p: { x: number; z: number }, r: number) => views.every((q) => Math.hypot(q.x - p.x, q.z - p.z) >= r);

        // A strip along the road from one side offset to another. Edge lines break where a sharp bend folds them inward.
        const N = Math.round(L / 0.8);
        const ribbon = (from: number, to: number, y: number, m: typeof roadM, broken = false) => {
          const pos: number[] = [], idx: number[] = [];
          for (let i = 0; i <= N; i++) {
            const u = i / N, p = curve.getPointAt(u), sd = sideways(u);
            pos.push(p.x + sd.x * from, y, p.z + sd.z * from, p.x + sd.x * to, y, p.z + sd.z * to);
            if (i < N && !(broken && !clear({ x: pos[i * 6], z: pos[i * 6 + 2] }, Math.abs(from) - 0.35))) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
          }
          const g = new T.BufferGeometry();
          g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
          g.setIndex(idx);
          world.add(new T.Mesh(g, m));
        };
        ribbon(W, -W, 0, roadM);
        for (const s of [-1, 1]) ribbon(s * (W - 0.3), s * (W - 0.45), 0.02, lineM, true);

        // Plain slate gates with an amber strip: no one country's toll-plaza livery.
        arms = [];
        for (const at of closed ? LOOP_GATES : GATES.map(uOf)) {
          const g = new T.Group();
          g.add(box(0xf7f4ee, 1.4, 2.2, 1.4, W + 2.1, 1.1, -1.6), box(GATE, 1.7, 0.25, 1.7, W + 2.1, 2.3, -1.6));
          // The arm hinges at the roadside post and swings up; red and white like the real thing.
          const pivot = new T.Group(); pivot.position.set(W - 0.1, 1.05, -1.6);
          for (let s = 0; s < 6; s++) pivot.add(box(s % 2 ? 0xf7f4ee : 0xc0392b, ARM / 6, 0.16, 0.16, -(s + 0.5) * (ARM / 6), 0, 0));
          g.add(box(0xf2a516, 0.3, 1.1, 0.3, W - 0.1, 0.55, -1.6), pivot);
          for (const s of [-1, 1]) g.add(box(GATE, 0.6, 3.4, 0.9, s * (W + 0.7), 1.7, 0));
          g.add(box(GATE, 2 * W + 2.6, 0.7, 1.6, 0, 3.6, 0), box(0xf2a516, 2 * W + 2.62, 0.18, 1.62, 0, 3.3, 0));
          const p = curve.getPointAt(at);
          g.position.copy(p);
          g.lookAt(p.clone().add(curve.getTangentAt(at)));
          world.add(g);
          arms.push({ t: at, pivot, open: 0 });
        }

        // Ground already built on, so trees and other buildings keep off it.
        const taken: { x: number; z: number; r: number }[] = [];
        const free = (p: { x: number; z: number }, r: number) => taken.every((q) => Math.hypot(q.x - p.x, q.z - p.z) >= q.r + r);
        // A place beside the road for something of this radius, its edge at least away from the middle of any road.
        const spotBeside = (radius: number, away: number, offset: () => number) => {
          for (let tries = 0; tries < 8; tries++) {
            const p = beside(rnd(), (rnd() < 0.5 ? -1 : 1) * offset());
            if (clear(p, radius + away) && free(p, radius) && unseen(p, radius + 4)) return p;
          }
          return null; // no room: one fewer
        };
        const HILL_AWAY = W + 16; // the camera rides beside and behind the car, and must not enter a hill either
        const per = L / 480; // as much scenery per length of road on a route as on the loop

        // Small parts are gathered here and drawn together, one draw per shape and colour, however many there are.
        const parts = new Map<string, { g: (typeof shared)[number]; c: number; at: InstanceType<typeof T.Matrix4>[] }>();
        const frame = new T.Object3D(), piece = new T.Object3D();
        // Stand at p, facing q: then x is to the side, y up, z towards q.
        const stand = (p: { x: number; z: number }, q: { x: number; z: number }) => { frame.position.set(p.x, 0, p.z); frame.lookAt(q.x, 0, q.z); frame.updateMatrix(); };
        const put = (g: (typeof shared)[number], c: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, turn = 0) => {
          piece.position.set(x, y, z); piece.scale.set(sx, sy, sz); piece.rotation.y = turn; piece.updateMatrix();
          const key = `${shared.indexOf(g)}/${c}`;
          if (!parts.has(key)) parts.set(key, { g, c, at: [] });
          parts.get(key)!.at.push(frame.matrix.clone().multiply(piece.matrix));
        };
        const dashes = Math.floor(L / 1.8);
        for (let d = 0; d < dashes; d++) {
          const u = d / dashes, p = curve.getPointAt(u);
          stand(p, p.clone().add(curve.getTangentAt(u)));
          put(dashG, 0xf7f4ee, 0, 0.02, 0, 1, 1, 1);
        }
        const STEEL = 0x8e9c95, CREAM = 0xf3e9dc, DOOR = 0x6b4a35, PANE = 0x35505c, snowy = kind === "cold";

        // A round mud hut with a thatched roof, or a small flat-roofed house or shop. Each faces the road.
        const hut = () => {
          const r = 1.1 + rnd() * 0.5, wall = [0xc9a27a, 0xd8b78f, 0xb98d66][Math.floor(rnd() * 3)];
          put(drumG, wall, 0, 0.75, 0, r, 1.5, r);
          put(coneG, snowy ? 0xffffff : 0xb08a4a, 0, 2.15, 0, (r + 0.5) / 1.3, 1.4 / 3.2, (r + 0.5) / 1.3);
          put(boxG, DOOR, 0, 0.55, r - 0.02, 0.6, 1.1, 0.12);
        };
        const shop = () => {
          const w = 2.6 + rnd() * 1.2, d = 2.4 + rnd() * 0.8, floors = rnd() < 0.4 ? 2 : 1, h = floors * 1.8;
          const wall = [CREAM, 0xe6d5c3, 0xd9e2dc, 0xe9c9a8][Math.floor(rnd() * 4)], shade = [0xb5523b, 0x2f6fb5, 0x0f6b4f, 0xf2a516][Math.floor(rnd() * 4)];
          put(boxG, wall, 0, h / 2, 0, w, h, d);
          put(boxG, snowy ? 0xffffff : 0xb9a794, 0, h + 0.1, 0, w + 0.2, 0.22, d + 0.2);
          put(boxG, DOOR, -w * 0.24, 0.65, d / 2, 0.7, 1.3, 0.08);
          put(boxG, PANE, w * 0.2, 0.85, d / 2, w * 0.36, 0.7, 0.08);
          put(boxG, shade, 0, 1.55, d / 2 + 0.4, w * 0.95, 0.1, 0.9); // awning
          if (floors === 2) for (const x of [-0.25, 0.25]) put(boxG, PANE, x * w, 2.75, d / 2, 0.7, 0.75, 0.08);
          if (rnd() < 0.6) put(drumG, 0x2f6fb5, w * 0.25, h + 0.6, -d * 0.2, 0.42, 0.8, 0.42); // rooftop water tank
        };

        // Petrol stations: a canopy on four posts, two pumps, a shop behind. Across the road from the camera.
        for (const at of closed ? STATIONS : STATIONS.map(uOf)) {
          const p = beside(at, -(W + 9)), toRoad = curve.getPointAt(norm(at));
          if (!clear(p, W + 4.5) || !unseen(p, 9)) continue;
          taken.push({ x: p.x, z: p.z, r: 7 });
          stand(p, toRoad);
          put(boxG, 0xb8bab4, 0, 0.02, 0.5, 9, 0.05, 8);
          put(boxG, 0xf7f4ee, 0, 3.3, 1.2, 7, 0.35, 4.4);
          put(boxG, 0x0f6b4f, 0, 3.3, 1.2, 7.1, 0.16, 4.5);
          for (const x of [-2.9, 2.9]) for (const z of [-0.5, 2.9]) put(boxG, STEEL, x, 1.6, z, 0.2, 3.2, 0.2);
          for (const x of [-1.4, 1.4]) { put(boxG, 0xc0392b, x, 0.7, 1.2, 0.6, 1.3, 0.45); put(boxG, 0xf7f4ee, x, 1, 1.44, 0.4, 0.35, 0.05); }
          put(boxG, CREAM, 0, 1.1, -2.6, 5, 2.2, 1.8);
          put(boxG, PANE, 0.6, 1.1, -1.68, 2.8, 1, 0.06);
          put(boxG, DOOR, -1.7, 0.75, -1.68, 0.8, 1.5, 0.06);
        }

        // Villages: a handful of huts and shops close together.
        for (let v = 0; v < Math.round(9 * per); v++) {
          const u = rnd(), side = rnd() < 0.6 ? -1 : 1, huts = rnd() < 0.5;
          for (let h = 0; h < 6; h++) {
            const uh = u + ((rnd() - 0.5) * 24) / L, p = beside(uh, side * ((side > 0 ? W + 9 : W + 4.5) + rnd() * 9)); // further out on the camera's side
            if (!clear(p, W + 3) || !free(p, 2.4) || !unseen(p, 6)) continue;
            taken.push({ x: p.x, z: p.z, r: 2.4 });
            stand(p, curve.getPointAt(norm(uh)));
            if (rnd() < (huts ? 0.8 : 0.15)) hut(); else shop();
          }
        }

        // Highway furniture. gap: distance along the road to the nearest gate or overhead sign.
        const signs = closed ? GANTRIES : GANTRIES.map(uOf);
        const gap = (u: number) => Math.min(...[...arms.map((a) => a.t), ...signs].map((x) => { const d = Math.abs(x - u); return (closed ? Math.min(d, 1 - d) : d) * L; }));
        const every = (step: number, put1: (u: number, k: number) => void) => { for (let k = 0; k < Math.floor(L / step); k++) put1((k + 0.5) / Math.floor(L / step), k); };
        // Street lights on the far side, their arms over the road.
        every(28, (u) => {
          const p = beside(u, -(W + 1.1));
          if (gap(u) < 5 || !clear(p, W + 0.6) || !unseen(p, 7)) return;
          stand(p, curve.getPointAt(norm(u)));
          put(boxG, STEEL, 0, 3, 0, 0.14, 6, 0.14);
          put(boxG, STEEL, 0, 5.95, 0.9, 0.1, 0.1, 1.9);
          put(boxG, 0xfff1d6, 0, 5.86, 1.8, 0.26, 0.1, 0.6);
        });
        // Milestones: white with a yellow cap, as on national highways.
        every(40, (u) => {
          const p = beside(u, W + 0.9);
          if (gap(u) < 5 || !clear(p, W + 0.6)) return;
          stand(p, beside(u - 1 / L, W + 0.9));
          put(boxG, 0xf7f4ee, 0, 0.4, 0, 0.55, 0.8, 0.2);
          put(boxG, 0xf2a516, 0, 0.88, 0, 0.55, 0.22, 0.2);
        });
        // Guard rails: runs of posts and a double beam, on one side then the other.
        every(2.4, (u, k) => {
          const run = Math.floor(k / 14), side = run % 4 === 1 ? -1 : run % 4 === 3 ? 1 : 0;
          if (!side) return;
          const u2 = u + 2.4 / L, p = beside(u, side * (W + 0.55)), q = beside(u2, side * (W + 0.55)), len = p.distanceTo(q);
          if (len < 0.2 || gap(u) < 6 || !clear(p, W + 0.2) || !clear(q, W + 0.2)) return;
          stand(p, q);
          put(boxG, 0x6d7a74, 0, 0.35, 0, 0.12, 0.7, 0.12);
          for (const y of [0.42, 0.66]) put(boxG, 0xc3ccc8, 0, y, len / 2, 0.07, 0.14, len);
        });
        // Overhead signs: the destination's name on a frame across the road (plain arrows with no trip yet). Low
        // enough for the camera, which passes over them.
        for (const at of signs) {
          const p = curve.getPointAt(norm(at)), back = p.clone().sub(curve.getTangentAt(norm(at)));
          stand(p, back); // faces the oncoming car
          for (const x of [-1, 1]) put(boxG, STEEL, x * (W + 0.8), 2.4, 0, 0.24, 4.8, 0.24);
          put(boxG, STEEL, 0, 4.72, 0, 2 * W + 1.8, 0.16, 0.2);
          const name = rt?.names.at(-1);
          if (name) {
            const board = new T.Mesh(boardG, new T.MeshBasicMaterial({ map: nameTexture(name) }));
            board.position.set(0, 4.05, 0.14);
            const holder = new T.Group(); holder.position.copy(p); holder.lookAt(back); holder.add(board); world.add(holder);
          }
          put(boxG, 0x1f6f4a, 0, 4.05, 0.05, 4.8, 1.2, 0.1);
          if (!name) for (const x of [-1.2, 1.2]) { put(boxG, 0xf7f4ee, x, 3.95, 0.12, 0.14, 0.55, 0.04); put(roofG, 0xf7f4ee, x, 4.4, 0.12, 0.28, 0.3, 0.04, Math.PI / 4); }
        }

        // A sign at each place, across the road from the camera so none fills the foreground as the camera passes;
        // houses behind the sign where the trip stops.
        const WALLS = [0xf3e9dc, 0xe6d5c3, 0xdfe7ea], ROOFS = [0xb5523b, 0x7a4a3a, 0x56616b];
        rt?.names.forEach((name, i) => {
          const at = uOf(rt.at[i] ?? 0);
          const sign = new T.Group();
          sign.position.copy(beside(at, -(W + 1.8)));
          sign.lookAt(sign.position.clone().sub(curve.getTangentAt(norm(at)))); // faces the oncoming car
          for (const x of [-1.8, 1.8]) sign.add(box(0x8e9c95, 0.16, 3.2, 0.16, x, 1.6, -0.05));
          const board = new T.Mesh(boardG, new T.MeshBasicMaterial({ map: nameTexture(name) }));
          board.position.y = 3.4;
          sign.add(board);
          world.add(sign);
          if (i > 0) for (let h = 0; h < 5; h++) {
            const w = 2.2 + rnd() * 1.6, tall = 1.8 + rnd() * 2.4, d = 2.2 + rnd() * 1.6;
            const spot = beside(at + ((rnd() - 0.5) * 30) / L, -(W + 6 + rnd() * 10));
            if (!clear(spot, W + 3) || !free(spot, 2) || !unseen(spot, 6)) continue;
            taken.push({ x: spot.x, z: spot.z, r: 2 });
            const roof = part(roofG, ROOFS[h % 3], tall + 0.65, w * 0.78, 1.3, d * 0.78);
            roof.rotation.y = Math.PI / 4;
            for (const o of [part(boxG, WALLS[h % 3], tall / 2, w, tall, d), roof]) { o.position.x = spot.x; o.position.z = spot.z; world.add(o); }
          }
        });

        // Trees and hills along the road (as many per length of road as on the loop), then a ring far out.
        for (let n = 0; n < Math.round(k.trees * per); n++) {
          const leaf = k.greens[n % 3], z = 0.7 + rnd() * 0.8, spot = spotBeside(0.8, W + 1.4, () => W + 2.5 + rnd() * 22);
          if (!spot) continue;
          stand(spot, { x: spot.x, z: spot.z + 1 });
          const grow = (g: (typeof shared)[number], c: number, y: number, sx: number, sy: number) => put(g, c, 0, y * z, 0, sx * z, sy * z, sx * z);
          if (k.tree === "pine") { grow(trunkG, 0x8a5a3b, 0.5, 1, 1); grow(coneG, leaf, 2.4, 1, 1); }
          else if (k.tree === "round") { grow(trunkG, 0x8a5a3b, 0.7, 1, 1.4); grow(ballG, leaf, 2.3, 1.3, 1.4); }
          else { grow(trunkG, 0x9a7650, 1.8, 0.8, 3.6); grow(ballG, leaf, 3.7, 1.8, 0.45); }
        }
        for (let h = 0; h < Math.round(44 * per); h++) {
          const hill = part(hillG, k.hills[h % 2], -1, 14 + rnd() * 10, 5 + rnd() * 6, 14 + rnd() * 10);
          const spot = spotBeside(Math.max(hill.scale.x, hill.scale.z), HILL_AWAY, () => 46 + rnd() * 30);
          if (!spot) continue;
          hill.position.add(spot);
          world.add(hill);
        }
        for (let m = 0; m < 18; m++) {
          const a = (m / 18) * Math.PI * 2 + rnd() * 0.2, d = reach + rnd() * 40, h = 34 + rnd() * 22;
          const x = middle.x + Math.cos(a) * d, z = middle.z + Math.sin(a) * d;
          const far = k.far === "hill" ? part(hillG, k.farC, -1, 44, h * 0.7, 44) : part(peakG, k.farC, h / 2 - 1, 26, h, 26);
          far.position.x = x; far.position.z = z;
          world.add(far);
          if (k.far === "snow") { const cap = part(peakG, 0xffffff, h * 0.84 - 0.7, 26 * 0.32, h * 0.32); cap.position.x = x; cap.position.z = z; world.add(cap); }
        }

        for (const { g, c, at } of parts.values()) {
          const m = new T.InstancedMesh(g, M(c), at.length);
          at.forEach((x, k) => m.setMatrixAt(k, x));
          world.add(m);
        }

        for (const c of clouds) c.position.set(middle.x - 250 + rnd() * 500, c.position.y, middle.z - 250 + rnd() * 500);
        // A new road: the car goes straight to its place on it.
        t = closed ? 0.05 : uOf(live.current.target ?? IDLE);
        speed = 0;
        place(true);
      };

      const puffG = new T.SphereGeometry(1, 10, 8), cloudM = new T.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 });
      const clouds: InstanceType<typeof T.Group>[] = [];
      for (let c = 0; c < 24; c++) {
        const cloud = new T.Group();
        for (let p = 0; p < 4; p++) {
          const puff = new T.Mesh(puffG, cloudM);
          puff.position.set(p * 2.6 - 4, rnd() * 1.2, rnd() * 2);
          puff.scale.set(2.4 + rnd() * 1.6, 1.3 + rnd() * 0.8, 2 + rnd());
          cloud.add(puff);
        }
        cloud.position.y = 26 + rnd() * 14;
        clouds.push(cloud); scene.add(cloud);
      }

      const car = new T.Group(), shell = new T.Group();
      car.add(shell); scene.add(car);
      // The vehicle: its side view (vehicleShapes) given width, rounded edges and glossy paint. Built facing +x, then
      // turned to face the way the car drives (+z).
      shell.rotation.y = -Math.PI / 2;
      const shadowM = new T.MeshBasicMaterial({ color: 0x1d2420, transparent: true, opacity: 0.22, depthWrite: false });
      const shadow = new T.Mesh(new T.CircleGeometry(1, 28), shadowM);
      shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.035;
      car.add(shadow);
      const glossy = new Map<number, InstanceType<typeof T.MeshPhongMaterial>>();
      const paint = (c: number, shine = 70) => { if (!glossy.has(c)) glossy.set(c, new T.MeshPhongMaterial({ color: c, shininess: shine, specular: 0x666666 })); return glossy.get(c)!; };
      const GLASS = 0x26323a, HALF = 0.92; // half the body's width
      const slab = (outline: XY[], half: number, bevel: number, colour: number) => {
        const g = new T.ExtrudeGeometry(new T.Shape(outline.map(([x, y]) => new T.Vector2(x, y))), { depth: 2 * (half - bevel), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 });
        g.translate(0, 0, -(half - bevel));
        return new T.Mesh(g, paint(colour));
      };
      let wheels: InstanceType<typeof T.Group>[] = [];
      let pop = 1;
      const buildCar = (id: string) => {
        shell.traverse((o) => { if (o instanceof T.Mesh) o.geometry.dispose(); });
        shell.clear();
        const shape = shapeOf(id), { body, cabin: [rb, rt, ft, fb], r, colour } = shape;
        const front = body.at(-1)![0], rear = body[1][0], low = body[0][1];
        const block = (c: number, sx: number, sy: number, sz: number, x: number, y: number, z = 0) => {
          const m = new T.Mesh(new T.BoxGeometry(sx, sy, sz), paint(c)); m.position.set(x, y, z); shell.add(m); return m;
        };
        shell.add(slab(bodyOutline(shape), HALF, 0.05, colour), slab([rb, rt, ft, fb], HALF - 0.12, 0.05, colour));
        for (const pane of windowPanes(shape)) shell.add(slab(pane, HALF - 0.1, 0, GLASS));
        // Windscreen and rear window: thin panes lying on the cabin's two slopes.
        for (const [[x0, y0], [x1, y1]] of [[fb, ft], [rb, rt]]) {
          const pane = block(GLASS, Math.hypot(x1 - x0, y1 - y0) * 0.78, 0.13, 1.36, (x0 + x1) / 2, (y0 + y1) / 2);
          pane.rotation.z = Math.atan2(y1 - y0, x1 - x0);
        }
        for (const side of [-1, 1]) {
          block(0xfff1d6, 0.1, 0.15, 0.42, front + 0.02, low + 0.36, side * 0.62); // headlights
          block(0xc0392b, 0.1, 0.2, 0.3, rear - 0.02, low + 0.42, side * 0.7); // tail lights
          block(colour, 0.16, 0.13, 0.2, fb[0] - 0.28, fb[1] + 0.12, side * (HALF + 0.04)); // mirrors
        }
        block(GLASS, 0.1, 0.16, 0.7, front + 0.02, low + 0.36); // grille
        for (const x of [front + 0.01, rear - 0.01]) block(0x3a4247, 0.14, 0.16, 1.7, x, low + 0.06); // bumpers
        block(0xf7f4ee, 0.05, 0.14, 0.46, rear - 0.07, low + 0.24); // number plate
        wheels = shape.wheels.flatMap((x) => [-1, 1].map((side) => {
          const w = new T.Group();
          const disc = (radius: number, width: number, c: number) => { const m = new T.Mesh(new T.CylinderGeometry(radius, radius, width, 20), paint(c)); m.rotation.x = Math.PI / 2; w.add(m); };
          disc(r, 0.3, 0x1d2420); disc(r * 0.62, 0.32, 0xc9d0cd);
          for (let k = 0; k < 3; k++) { const spoke = new T.Mesh(new T.BoxGeometry(r * 1.15, 0.05, 0.34), paint(0x56616b)); spoke.rotation.z = (k * Math.PI) / 3; w.add(spoke); }
          w.position.set(x, r, side * (HALF - 0.12));
          shell.add(w);
          return w;
        }));
        shadow.scale.set(HALF + 0.25, (front - rear) / 2 + 0.25, 1);
        pop = 0.55; // grows back to full size: the change is noticed
      };
      buildCar(live.current.vehicle);
      pop = 1;
      live.current.setVehicle = buildCar;

      // t: the car's position along the road (0–1; round the loop it keeps growing and wraps).
      let t = 0.05, speed = 0, last = performance.now();
      const aim = new T.Vector3(); // what the camera looks at
      // snap: at once (a new road); otherwise the camera follows smoothly, the same at any frame rate.
      const place = (snap: boolean, dt = 0) => {
        const p = curve.getPointAt(norm(t)), w = live.current.wide, ease = snap ? 1 : 1 - Math.exp(-CAM_EASE * dt);
        car.position.copy(p);
        car.lookAt(p.clone().add(heading(t, 2)));
        cam.position.lerp(viewFrom(t, w), ease);
        aim.lerp(p.clone().add(heading(t, 14).multiplyScalar(w ? 6 : 10)).setY(1), ease);
        cam.lookAt(aim);
      };
      // Where the car is heading: round the loop it just drives; on a route, to its progress (or the waiting spot).
      const goal = () => uOf(live.current.target ?? IDLE);
      const resize = () => {
        const el = cv.parentElement!, w = el.clientWidth || 1, h = el.clientHeight || 1;
        R.setSize(w, h, false);
        cam.aspect = w / h;
        // Matches the lg breakpoint in TripApp: content on the right there (left in Urdu), at the bottom below it.
        if (w >= 1024) cam.setViewOffset(w, h, (document.dir === "rtl" ? -1 : 1) * w * 0.26, 0, w, h);
        else cam.setViewOffset(w, h, 0, h * 0.42, w, h);
      };
      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      const kick = () => {
        cancelAnimationFrame(raf);
        if (mq.matches) {
          if (!closed) t = goal();
          pop = 1; car.scale.setScalar(1);
          place(true);
          R.render(scene, cam);
          return;
        }
        const loop = (now: number) => {
          const dt = Math.min(0.05, (now - last) / 1000), prev = t;
          last = now;
          if (closed) t += dt * LOOP_SPEED;
          else { const d = drive(t * L, speed, goal() * L, dt); t = d.at / L; speed = d.v; }
          for (const w of wheels) w.rotation.z -= (t - prev) * L * 2.5; // distance / wheel radius
          shell.position.y = (1 + Math.sin(now / 260)) * 0.01 * Math.min(1, (Math.abs(t - prev) * L) / (dt || 1) / 5); // a slight sway, none at rest
          pop += (1 - pop) * Math.min(1, dt * 7);
          car.scale.setScalar(pop);
          // Arms lift just before the car reaches a gate and drop once it has passed.
          for (const a of arms) {
            const ahead = (closed ? frac(a.t - frac(t) + 0.5) - 0.5 : a.t - t) * L; // distance to the gate, negative once passed
            const want = ahead < 9 && ahead > -4 ? 1 : 0;
            a.open += (want - a.open) * Math.min(1, dt * 5);
            a.pivot.rotation.z = -a.open * 1.35;
          }
          for (const c of clouds) { c.position.x += dt * 1.2; if (c.position.x > middle.x + 260) c.position.x = middle.x - 260; }
          place(false, dt);
          R.render(scene, cam);
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
      };
      live.current.kick = kick;
      live.current.rebuild = buildWorld;
      // Redraw at once: resizing clears the canvas, and waiting for the next frame shows it blank.
      const ro = new ResizeObserver(() => { resize(); if (mq.matches) kick(); else R.render(scene, cam); });
      ro.observe(cv.parentElement!);
      mq.addEventListener("change", kick);
      resize();
      buildWorld();
      kick();
      cleanup = () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        mq.removeEventListener("change", kick);
        clearWorld();
        scene.traverse((o) => { if (o instanceof T.Mesh && !isShared.has(o.geometry)) o.geometry.dispose(); });
        shared.forEach((g) => g.dispose());
        mats.forEach((m) => m.dispose());
        roadM.dispose();
        lineM.dispose();
        cloudM.dispose();
        shadowM.dispose();
        glossy.forEach((m) => m.dispose());
        R.dispose();
      };
    });
    return () => { dead = true; cleanup(); };
  }, []);

  const sky = LOOKS[scenery]?.sky ?? LOOKS.temperate.sky;
  return (
    <div className="relative h-full w-full overflow-hidden" style={{ background: `linear-gradient(180deg, ${sky[0]} 0%, ${sky[1]} 70%)` }}>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" role="img" aria-label={t.sceneAria} />
    </div>
  );
}
