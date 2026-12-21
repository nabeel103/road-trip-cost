"use client";
// Toy-style 3D road behind every screen but the result.
// With a route (the real Google road, from /api/route): the road takes the route's shape, stretched to one length
// so every trip is the same drive, with a straight run before the start and after the destination. Each place
// stands at its real point along it as a roadside sign; stops and the destination get a few houses.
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

// line: the road, [lat, lng]; at: how far along it (0–1) each place is; names: the places, in driving order.
export type SceneRoute = { line: LatLng[]; at: number[]; names: string[] };

const ROUTE_LEN = 600; // scene units every route is scaled to
const LEAD = 70; // straight road before the start and after the destination
const IDLE = -0.03; // where the car waits before the journey: just short of the start sign
const GATES = [0.3, 0.65]; // toll gates, as route progress (decoration: the real tolls are on the result)
const LOOP_GATES = [0.1, 0.35, 0.6, 0.85];
const LOOP_SPEED = 0.012; // laps a second round the loop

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
      const roadM = new T.MeshLambertMaterial({ color: 0x3c4440, side: T.DoubleSide });
      let seed = 7;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

      // Shared unit shapes, scaled per object: rebuilding the world makes no new geometry but the road's.
      const trunkG = new T.CylinderGeometry(0.18, 0.24, 1, 6), coneG = new T.ConeGeometry(1.3, 3.2, 7), ballG = new T.SphereGeometry(1, 10, 8);
      const hillG = new T.SphereGeometry(1, 16, 10), peakG = new T.ConeGeometry(1, 1, 6), boxG = new T.BoxGeometry(1, 1, 1), roofG = new T.ConeGeometry(1, 1, 4);
      const dashG = new T.BoxGeometry(0.18, 0.02, 1.4), boardG = new T.PlaneGeometry(4.8, 1.2), groundG = new T.PlaneGeometry(1, 1);
      const shared = [trunkG, coneG, ballG, hillG, peakG, boxG, roofG, dashG, boardG, groundG], isShared = new Set<unknown>(shared);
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
          if (o.material instanceof T.MeshBasicMaterial) { o.material.map?.dispose(); o.material.dispose(); } // name boards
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
        const head = kept[0].clone().sub(kept[1]).normalize(), tail = kept.at(-1)!.clone().sub(kept.at(-2)!).normalize();
        return [kept[0].clone().addScaledVector(head, LEAD), ...kept, kept.at(-1)!.clone().addScaledVector(tail, LEAD)];
      };

      const buildWorld = () => {
        const { scenery: kind, route: rt } = JSON.parse(live.current.worldKey) as { scenery: Scenery; route: SceneRoute | null };
        const k = LOOKS[kind] ?? LOOKS.temperate;
        clearWorld();
        seed = 7; // a look always comes out the same

        const pts = roadPoints(rt?.line ?? null);
        closed = !rt || rt.line.length < 2;
        curve = new T.CatmullRomCurve3(pts, closed, "centripetal");
        L = curve.getLength();
        uOf = closed ? (r) => r : (r) => (LEAD + r * (L - 2 * LEAD)) / L;
        const bounds = new T.Box3().setFromPoints(pts);
        middle = bounds.getCenter(new T.Vector3());
        const reach = Math.max(270, bounds.getSize(new T.Vector3()).length() / 2 + 160); // the far ring's distance

        ground.material = M(k.ground);
        ground.scale.set(reach * 2 + 400, reach * 2 + 400, 1);
        ground.position.set(middle.x, -0.03, middle.z);
        fog.color.set(k.sky[1]);

        const N = Math.round(L / 0.8), pos: number[] = [], idx: number[] = [];
        for (let i = 0; i <= N; i++) {
          const u = i / N, p = curve.getPointAt(u), sd = sideways(u).multiplyScalar(W);
          pos.push(p.x + sd.x, 0, p.z + sd.z, p.x - sd.x, 0, p.z - sd.z);
          if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
        }
        const rg = new T.BufferGeometry();
        rg.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
        rg.setIndex(idx);
        rg.computeVertexNormals();
        world.add(new T.Mesh(rg, roadM));

        const dashes = Math.floor(L / 1.8);
        for (let d = 0; d < dashes; d++) {
          const u = d / dashes, p = curve.getPointAt(u), dash = new T.Mesh(dashG, M(0xf7f4ee));
          dash.position.set(p.x, 0.02, p.z);
          dash.lookAt(p.clone().add(curve.getTangentAt(u)));
          world.add(dash);
        }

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

        // Trees and hills along the road (as many per length of road as on the loop), then a ring far out.
        const per = L / 480;
        for (let n = 0; n < Math.round(k.trees * per); n++) {
          const tree = new T.Group(), leaf = k.greens[n % 3];
          if (k.tree === "pine") tree.add(part(trunkG, 0x8a5a3b, 0.5, 1), part(coneG, leaf, 2.4, 1));
          else if (k.tree === "round") tree.add(part(trunkG, 0x8a5a3b, 0.7, 1, 1.4, 1), part(ballG, leaf, 2.3, 1.3, 1.4, 1.3));
          else tree.add(part(trunkG, 0x9a7650, 1.8, 0.8, 3.6, 0.8), part(ballG, leaf, 3.7, 1.8, 0.45, 1.8));
          tree.position.copy(beside(rnd(), (rnd() < 0.5 ? -1 : 1) * (W + 2.5 + rnd() * 22)));
          tree.scale.setScalar(0.7 + rnd() * 0.8);
          world.add(tree);
        }
        for (let h = 0; h < Math.round(44 * per); h++) {
          const hill = part(hillG, k.hills[h % 2], -1, 14 + rnd() * 10, 5 + rnd() * 6, 14 + rnd() * 10);
          hill.position.add(beside(rnd(), (rnd() < 0.5 ? -1 : 1) * (46 + rnd() * 30)));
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
            const roof = part(roofG, ROOFS[h % 3], tall + 0.65, w * 0.78, 1.3, d * 0.78);
            roof.rotation.y = Math.PI / 4;
            for (const o of [part(boxG, WALLS[h % 3], tall / 2, w, tall, d), roof]) { o.position.x = spot.x; o.position.z = spot.z; world.add(o); }
          }
        });

        for (const c of clouds) c.position.set(middle.x - 250 + rnd() * 500, c.position.y, middle.z - 250 + rnd() * 500);
        // A new road: the car goes straight to its place on it.
        t = closed ? 0.05 : uOf(live.current.target ?? IDLE);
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

      // Toy car shapes: [body length, body height, cab length, cab height, colour]. Van: one tall box.
      const SHAPES: Record<string, [number, number, number, number, number]> = {
        small: [3.1, 0.58, 1.7, 0.62, 0xf2a516],
        sedan: [3.8, 0.62, 2.0, 0.6, 0x0f6b4f],
        van: [4.3, 1.2, 3.6, 0.55, 0x2f6fb5],
        suv: [4.4, 0.95, 2.6, 0.7, 0x4a5058],
      };
      const car = new T.Group(), shell = new T.Group();
      car.add(shell); scene.add(car);
      const wheelG = new T.CylinderGeometry(0.4, 0.4, 0.32, 14);
      let wheels: InstanceType<typeof T.Mesh>[] = [];
      let pop = 1;
      const buildCar = (id: string) => {
        shell.traverse((o) => { if (o instanceof T.Mesh && o.geometry !== wheelG) o.geometry.dispose(); });
        shell.clear();
        const [len, h, cabLen, cabH, colour] = SHAPES[id] ?? SHAPES.sedan;
        const body = new T.Mesh(new T.BoxGeometry(1.9, h, len), M(colour)); body.position.y = 0.32 + h / 2;
        const cab = new T.Mesh(new T.BoxGeometry(1.6, cabH, cabLen), M(0xdcefe6)); cab.position.set(0, 0.32 + h + cabH / 2, -0.2);
        const glass = new T.Mesh(new T.BoxGeometry(1.64, cabH * 0.55, cabLen * 0.85), M(0x1d2420)); glass.position.set(0, 0.32 + h + cabH * 0.55, -0.2);
        shell.add(body, cab, glass);
        for (const x of [-0.6, 0.6]) { const hl = new T.Mesh(new T.BoxGeometry(0.4, 0.18, 0.06), M(0xfff1d6)); hl.position.set(x, 0.32 + h * 0.6, len / 2 + 0.02); shell.add(hl); }
        const axle = len / 2 - 0.75;
        wheels = [[-0.95, axle], [0.95, axle], [-0.95, -axle], [0.95, -axle]].map(([x, z]) => {
          const w = new T.Mesh(wheelG, M(0x1d2420)); w.rotation.z = Math.PI / 2; w.position.set(x, 0.4, z); shell.add(w); return w;
        });
        pop = 0.55; // grows back to full size: the change is noticed
      };
      buildCar(live.current.vehicle);
      pop = 1;
      live.current.setVehicle = buildCar;

      // t: the car's position along the road (0–1; round the loop it keeps growing and wraps).
      let t = 0.05, last = performance.now();
      const place = (snap: boolean) => {
        const u = norm(t), p = curve.getPointAt(u), tg = curve.getTangentAt(u), w = live.current.wide;
        car.position.copy(p);
        car.lookAt(p.clone().add(tg));
        const want = p.clone().sub(tg.clone().multiplyScalar(w ? 13 : 11)).add(sideways(t).multiplyScalar(w ? 7 : 2));
        want.y = w ? 8 : 5.5;
        if (snap) cam.position.copy(want); else cam.position.lerp(want, 0.06);
        cam.lookAt(p.clone().add(tg.clone().multiplyScalar(w ? 6 : 10)).setY(1));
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
          else t += (goal() - t) * Math.min(1, dt * 1.6);
          for (const w of wheels) w.rotation.x -= Math.abs(t - prev) * L * 2.5; // distance / wheel radius
          const moving = Math.abs(t - prev) > 1e-5;
          shell.position.y = moving ? Math.abs(Math.sin(now / 90)) * 0.05 : 0; // road bumps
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
          place(false);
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
        cloudM.dispose();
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
