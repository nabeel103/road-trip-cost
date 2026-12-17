"use client";
// Toy-style 3D road: a car drives a winding motorway loop past toll plazas, mountains all around.
// The road is a closed loop, so the car only ever drives forward and the picture never jumps.
// target = null drives freely; a number (0–1) is progress through the journey, counted from where the car
// was when the journey began (so pressing a button never sends it backwards or back to a start line).
// Always a full-bleed background: the screen's content sits on the right (desktop) or bottom (phone),
// so the view is shifted to keep the car in the open part of the screen.
// vehicle = the traveller's choice (small, sedan, SUV, van): the toy car changes to match, with a small pop.
// Toll barriers lift as the car reaches them; clouds drift. Reduced motion: one still frame.
import { useEffect, useRef } from "react";
import { useT } from "@/i18n/I18n.tsx";

const JOURNEY = 0.3; // laps of the road that a whole journey (first question to result) covers

export default function RoadScene({ target, wide, vehicle = "sedan" }: { target: number | null; wide: boolean; vehicle?: string }) {
  const t = useT();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const live = useRef({ target, wide, vehicle, rebase: false, kick: () => {}, setVehicle: (() => {}) as (id: string) => void });
  useEffect(() => {
    // A journey starts: count its progress from where the car is now.
    if (live.current.target == null && target != null) live.current.rebase = true;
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
    let dead = false, raf = 0, cleanup = () => {};
    import("three").then((T) => {
      const cv = canvasRef.current;
      if (dead || !cv) return;
      const R = new T.WebGLRenderer({ canvas: cv, antialias: true, alpha: true });
      R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      const scene = new T.Scene();
      scene.fog = new T.Fog(0xe8eee9, 60, 380);
      const cam = new T.PerspectiveCamera(42, 1, 0.1, 500);
      scene.add(new T.HemisphereLight(0xffffff, 0x7f9c88, 1.15));
      const sun = new T.DirectionalLight(0xfff1d6, 1.5);
      sun.position.set(30, 60, 25);
      scene.add(sun);
      const mats = new Map<number, InstanceType<typeof T.MeshLambertMaterial>>();
      const M = (c: number) => { if (!mats.has(c)) mats.set(c, new T.MeshLambertMaterial({ color: c })); return mats.get(c)!; };
      let seed = 7;
      const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
      // A closed, winding loop: radius swings in and out so the road bends both ways.
      const curve = new T.CatmullRomCurve3(Array.from({ length: 14 }, (_, k) => {
        const a = (k / 14) * Math.PI * 2, r = k % 2 ? 86 : 66;
        return new T.Vector3(Math.cos(a) * r, 0, -Math.sin(a) * r);
      }), true);
      const L = curve.getLength();
      const frac = (t: number) => t - Math.floor(t);
      const sideways = (t: number) => { const tg = curve.getTangentAt(frac(t)); return new T.Vector3(tg.z, 0, -tg.x).normalize(); };
      const beside = (t: number, off: number) => curve.getPointAt(frac(t)).add(sideways(t).multiplyScalar(off));

      const ground = new T.Mesh(new T.PlaneGeometry(600, 600), M(0xcfe0c6));
      ground.rotation.x = -Math.PI / 2;
      ground.position.y = -0.03;
      scene.add(ground);

      const N = 900, W = 3.4, pos: number[] = [], idx: number[] = [];
      for (let i = 0; i <= N; i++) {
        const p = curve.getPointAt(i / N), sd = sideways(i / N).multiplyScalar(W);
        pos.push(p.x + sd.x, 0, p.z + sd.z, p.x - sd.x, 0, p.z - sd.z);
        if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      const rg = new T.BufferGeometry();
      rg.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      rg.setIndex(idx);
      rg.computeVertexNormals();
      scene.add(new T.Mesh(rg, new T.MeshLambertMaterial({ color: 0x3c4440, side: T.DoubleSide })));

      const dashG = new T.BoxGeometry(0.18, 0.02, 1.4);
      for (let d = 0; d < 1; d += 1 / 270) {
        const p = curve.getPointAt(d), dash = new T.Mesh(dashG, M(0xf7f4ee));
        dash.position.set(p.x, 0.02, p.z);
        dash.lookAt(p.clone().add(curve.getTangentAt(d)));
        scene.add(dash);
      }

      const GATES = [0.1, 0.35, 0.6, 0.85], ARM = 2 * W - 0.4;
      const arms: { t: number; pivot: InstanceType<typeof T.Group>; open: number }[] = [];
      for (const t of GATES) {
        const g = new T.Group();
        const booth = new T.Mesh(new T.BoxGeometry(1.4, 2.2, 1.4), M(0xf7f4ee)); booth.position.set(W + 2.1, 1.1, -1.6); g.add(booth);
        const boothRoof = new T.Mesh(new T.BoxGeometry(1.7, 0.25, 1.7), M(0x2f6fb5)); boothRoof.position.set(W + 2.1, 2.3, -1.6); g.add(boothRoof);
        // The arm hinges at the roadside post and swings up; red and white like the real thing.
        const pivot = new T.Group(); pivot.position.set(W - 0.1, 1.05, -1.6);
        for (let k = 0; k < 6; k++) {
          const seg = new T.Mesh(new T.BoxGeometry(ARM / 6, 0.16, 0.16), M(k % 2 ? 0xf7f4ee : 0xc0392b));
          seg.position.x = -(k + 0.5) * (ARM / 6); pivot.add(seg);
        }
        const post = new T.Mesh(new T.BoxGeometry(0.3, 1.1, 0.3), M(0xf2a516)); post.position.set(W - 0.1, 0.55, -1.6); g.add(post);
        g.add(pivot);
        arms.push({ t, pivot, open: 0 });
        for (const s of [-1, 1]) { const pl = new T.Mesh(new T.BoxGeometry(0.6, 3.4, 0.9), M(0x2f6fb5)); pl.position.set(s * (W + 0.7), 1.7, 0); g.add(pl); }
        const roof = new T.Mesh(new T.BoxGeometry(2 * W + 2.6, 0.7, 1.6), M(0x2f6fb5)); roof.position.y = 3.6; g.add(roof);
        const strip = new T.Mesh(new T.BoxGeometry(2 * W + 2.62, 0.18, 1.62), M(0xf2a516)); strip.position.y = 3.3; g.add(strip);
        const p = curve.getPointAt(t);
        g.position.copy(p);
        g.lookAt(p.clone().add(curve.getTangentAt(t)));
        scene.add(g);
      }

      const trunkG = new T.CylinderGeometry(0.18, 0.24, 1, 6), coneG = new T.ConeGeometry(1.3, 3.2, 7), greens = [0x1f7a55, 0x2e8b62, 0x3f9b6e];
      for (let k = 0; k < 480; k++) {
        const tree = new T.Group(), trunk = new T.Mesh(trunkG, M(0x8a5a3b)), cone = new T.Mesh(coneG, M(greens[k % 3]));
        trunk.position.y = 0.5; cone.position.y = 2.4;
        tree.add(trunk, cone);
        tree.position.copy(beside(rnd(), (rnd() < 0.5 ? -1 : 1) * (W + 2.5 + rnd() * 22)));
        tree.scale.setScalar(0.7 + rnd() * 0.8);
        scene.add(tree);
      }
      const hillG = new T.SphereGeometry(1, 16, 10);
      for (let h = 0; h < 44; h++) {
        const hill = new T.Mesh(hillG, M(h % 2 ? 0xa9cfb6 : 0x93c2a4));
        hill.position.copy(beside(rnd(), (rnd() < 0.5 ? -1 : 1) * (46 + rnd() * 30)));
        hill.position.y = -1;
        hill.scale.set(14 + rnd() * 10, 5 + rnd() * 6, 14 + rnd() * 10);
        scene.add(hill);
      }
      for (let m = 0; m < 18; m++) {
        const a = (m / 18) * Math.PI * 2 + rnd() * 0.2, d = 270 + rnd() * 40, h = 34 + rnd() * 22;
        const x = Math.cos(a) * d, z = Math.sin(a) * d;
        const mtn = new T.Mesh(new T.ConeGeometry(26, h, 6), M(0x8e9c95)); mtn.position.set(x, h / 2 - 1, z); scene.add(mtn);
        const cap = new T.Mesh(new T.ConeGeometry(26 * 0.32, h * 0.32, 6), M(0xffffff)); cap.position.set(x, h * 0.84 - 0.7, z); scene.add(cap);
      }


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
        cloud.position.set(-250 + rnd() * 500, 26 + rnd() * 14, -250 + rnd() * 500);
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
      let pop = 1;
      buildCar(live.current.vehicle);
      pop = 1;
      live.current.setVehicle = buildCar;

      // t counts laps and only grows (except Back); base = where the current journey began.
      let t = 0.05, base = 0, last = performance.now();
      const place = (snap: boolean) => {
        const p = curve.getPointAt(frac(t)), tg = curve.getTangentAt(frac(t)), w = live.current.wide;
        car.position.copy(p);
        car.lookAt(p.clone().add(tg));
        const want = p.clone().sub(tg.clone().multiplyScalar(w ? 13 : 11)).add(sideways(t).multiplyScalar(w ? 7 : 2));
        want.y = w ? 8 : 5.5;
        if (snap) cam.position.copy(want); else cam.position.lerp(want, 0.06);
        cam.lookAt(p.clone().add(tg.clone().multiplyScalar(w ? 6 : 10)).setY(1));
      };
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
          t = base + (live.current.target ?? 0.3) * JOURNEY;
          pop = 1; car.scale.setScalar(1);
          place(true);
          R.render(scene, cam);
          return;
        }
        const loop = (now: number) => {
          const dt = Math.min(0.05, (now - last) / 1000), prev = t, tg = live.current.target;
          last = now;
          // The journey's first point is a short drive ahead, never behind.
          if (live.current.rebase) { live.current.rebase = false; base = t - 0.15 * JOURNEY; }
          if (tg == null) t += dt * 0.012;
          else t += (base + tg * JOURNEY - t) * Math.min(1, dt * 1.6);
          for (const w of wheels) w.rotation.x -= Math.abs(t - prev) * L * 2.5; // distance / wheel radius
          const moving = Math.abs(t - prev) > 1e-5;
          shell.position.y = moving ? Math.abs(Math.sin(now / 90)) * 0.05 : 0; // road bumps
          pop += (1 - pop) * Math.min(1, dt * 7);
          car.scale.setScalar(pop);
          // Arms lift just before the car reaches a gate and drop once it has passed.
          for (const a of arms) {
            const ahead = (frac(a.t - frac(t) + 0.5) - 0.5) * L; // metres to the gate, negative once passed
            const want = ahead < 9 && ahead > -4 ? 1 : 0;
            a.open += (want - a.open) * Math.min(1, dt * 5);
            a.pivot.rotation.z = -a.open * 1.35;
          }
          for (const c of clouds) { c.position.x += dt * 1.2; if (c.position.x > 260) c.position.x = -260; }
          place(false);
          R.render(scene, cam);
          raf = requestAnimationFrame(loop);
        };
        raf = requestAnimationFrame(loop);
      };
      live.current.kick = kick;
      // Redraw at once: resizing clears the canvas, and waiting for the next frame shows it blank.
      const ro = new ResizeObserver(() => { resize(); if (mq.matches) kick(); else R.render(scene, cam); });
      ro.observe(cv.parentElement!);
      mq.addEventListener("change", kick);
      resize();
      place(true);
      kick();
      cleanup = () => {
        cancelAnimationFrame(raf);
        ro.disconnect();
        mq.removeEventListener("change", kick);
        scene.traverse((o) => { if (o instanceof T.Mesh) o.geometry.dispose(); });
        mats.forEach((m) => m.dispose());
        cloudM.dispose();
        R.dispose();
      };
    });
    return () => { dead = true; cleanup(); };
  }, []);

  return (
    <div className="relative h-full w-full overflow-hidden" style={{ background: "linear-gradient(180deg, #cfe4ee 0%, #e8eee9 70%)" }}>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" role="img" aria-label={t.sceneAria} />
    </div>
  );
}
