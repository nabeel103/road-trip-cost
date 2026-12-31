// The 3D road, loaded only in the browser (RoadScene imports it when it is on screen).
// With a route (the real road, from /api/route): the road takes the route's shape, its small kinks smoothed out and
// stretched to one length so every trip is the same drive, with a straight run before the start and after the
// destination. Each place stands about where it is along it as a roadside sign; stops and the destination get houses.
// Without a route: a winding closed loop the car drives round forever.
// One day passes on the way (land.ts): sunrise before the start, dusk with headlights on by the destination.
// The land follows the road (Land, trip.ts): plains, hills and mountains, a second carriageway on motorways, towers in
// cities. sceneSurface makes the materials, sceneFx the reflections, light in the air, glow and colours. Which building stands where is made up. Villages, petrol stations, traffic and toll gates are scenery, not real places. Reduced motion: still frames.
import * as T from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Scenery } from "@/lib/data.ts";
import type { LatLng } from "@/lib/tolls.ts";
import type { Land } from "@/lib/trip.ts";
import { drive, TOP_SPEED } from "./drive";
import { LOOKS, LOOP, along, cell, hourOf, landHeight, lightAt, noise, smooth, terrain } from "./land";
import { makeGarage, type Car } from "./sceneCar";
import { makeFx, UNMIRRORED } from "./sceneFx";
import { asphalt, makeSurfaces, patch } from "./sceneSurface";

// line: the road, [lat, lng]; at: how far along it (0–1) each place is; names: the places, in driving order.
// land: null until the server has answered; plains then.
export type SceneRoute = { line: LatLng[]; at: number[]; names: string[]; land: Land | null };
// target: progress through the journey (0 = start, 1 = destination); null = not started. shot: the camera's view.
export type SceneInput = { target: number | null; shot: Shot; vehicle: string; scenery: Scenery; route: SceneRoute | null };

// Where the camera rides, from the car: back along the road (negative: in front, looking back), out to the side, up;
// then how far ahead of the car it looks, how high, and how wide its view is.
type View = { back: number; side: number; up: number; ahead: number; eye: number; fov: number };
const SHOTS = {
  open: { back: 9.5, side: 4.4, up: 2.5, ahead: 3.5, eye: 3.3, fov: 50 }, // low behind the car, the sky large
  ride: { back: 10, side: 5.5, up: 3.8, ahead: 3, eye: 1.9, fov: 46 },
  show: { back: -6.4, side: 5, up: 1.9, ahead: 0, eye: 0.75, fov: 38 }, // the front corner, as in a showroom
  high: { back: 19, side: 11, up: 14, ahead: 9, eye: 0, fov: 44 }, // over the land the trip crosses
  chase: { back: 8, side: 1.6, up: 2.3, ahead: 9, eye: 2, fov: 56 }, // close and fast
} satisfies Record<string, View>;
export type Shot = keyof typeof SHOTS;

const ROUTE_LEN = 600; // scene units every route is scaled to
const LEAD = 110; // straight road before the start and after the destination
const IDLE = -0.04; // where the car waits before the journey: just short of the start sign
const GATES = [0.33, 0.7], LOOP_GATES = [0.2, 0.7]; // toll gates, as progress (decoration: real tolls are on the result)
const STATIONS = [0.27, 0.8]; // petrol stations
const SMOOTH = { step: 5, passes: 14 }; // road points this far apart, each averaged with its neighbours this often
const W = 3.6, LANE = 1.75; // half the road's width; how far a lane's middle is from the road's
const TWIN = 2 * W + 3; // a motorway's other carriageway: its middle from ours
const CRUISE = 15; // speed round the loop
const CREEP = { speed: 4.5, max: 0.17 }; // on a route the car rolls on while a question is open, never to the next one's place
const TRAFFIC = { speed: 12, behind: -110, ahead: 250, cars: [["van", 0xf2f5f6], ["small", 0x9cc7d4], ["suv", 0x24343c], ["sedan", 0xd9dee0], ["small", 0x3f8f78]] as [string, number][] };
const ONCOMING = { speed: 20, cars: [["suv", 0xe9eef0], ["small", 0xc9a24a], ["van", 0x5b7f92], ["sedan", 0x2b3a42]] as [string, number][] }; // on the other carriageway
const MAX_PIXELS = 2.1e6; // the most drawn in one frame
const FLOOR = 1.9; // height of one storey
const C = { steel: 0x9aa8ae, white: 0xf4f7f8, yellow: 0xffc22e, red: 0xd8432f, sign: 0x0c4a5b, wood: 0x6b4a35 };

type XZ = { x: number; z: number };
type Bin = { dispose: () => void }[];

const SLICE = 8; // ms of building before the page gets a turn: taps are answered in between
const turn = () => new Promise((r) => setTimeout(r));

export function createScene(cv: HTMLCanvasElement, first: SceneInput) {
  let input = first;
  const worldOf = (i: SceneInput) => JSON.stringify([i.scenery, i.route]);
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)"), wideScreen = window.matchMedia("(min-width: 1024px)");
  const R = new T.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: "high-performance" });
  R.toneMapping = T.NeutralToneMapping;
  R.shadowMap.enabled = true;
  R.shadowMap.type = T.PCFSoftShadowMap;
  const forever: Bin = [], keep = <X extends { dispose: () => void }>(x: X) => { forever.push(x); return x; };

  const scene = new T.Scene(), cam = new T.PerspectiveCamera(45, 1, 0.5, 1600);
  const fog = new T.Fog(0xffffff, 70, 640);
  scene.fog = fog;
  const fill = new T.HemisphereLight(0xffffff, 0xa5a88c, 1);
  const sun = new T.DirectionalLight(0xffffff, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(wideScreen.matches ? 2048 : 1024);
  Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 320 });
  sun.shadow.normalBias = 0.12;
  sun.shadow.bias = -0.0004;
  scene.add(fill, sun, sun.target);
  const beam = new T.SpotLight(0xffe7b8, 0, 70, 0.5, 0.9, 1.4); // the car's headlights, on what is really there
  scene.add(beam, beam.target);
  const fx = keep(makeFx(R, scene, cam, sun, beam)), surfaces = keep(makeSurfaces(wideScreen.matches ? 256 : 128)), { relief } = surfaces;

  // A soft round light, drawn once and used for every glow.
  const glow = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d")!, r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.25, "rgba(255,255,255,.55)"); r.addColorStop(0.6, "rgba(255,255,255,.12)"); r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    return keep(new T.CanvasTexture(c));
  })();

  // The sky: two colours, the sun and its haze, drifting clouds, stars after dark. A dome that stays round the camera.
  const skyM = keep(new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new T.Color() }, low: { value: new T.Color() }, glowC: { value: new T.Color() }, sunAt: { value: new T.Vector3(0, 1, 0) }, night: { value: 0 }, time: { value: 0 }, ground: { value: new T.Color(0x5d6448) } },
    vertexShader: "varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: `
      varying vec3 d; uniform vec3 top, low, glowC, sunAt, ground; uniform float night, time;
      float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      float layers(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 5; i++){ s += a * n(p); p = p * 2.07 + 11.; a *= .5; } return s; }
      float rough(vec2 p){ return n(p) * .5 + n(p * 2.07 + 11.) * .25 + .11; }
      void main(){
        vec3 v = normalize(d); float up = max(v.y, 0.);
        vec3 c = mix(low, top, pow(smoothstep(0., .5, up), .62));
        float s = max(dot(v, sunAt), 0.);
        c += glowC * (pow(s, 5.) * .16 + pow(s, 40.) * .3) * (1. - night * .5);
        vec2 q = v.xz / (up + .16) * 1.5 + time * vec2(.006, .003);
        float mass = layers(q), cloud = smoothstep(.5, .82, mass) * smoothstep(.02, .16, up) * (1. - .55 * night);
        // Where a cloud is thicker towards the sun, less light gets through: a dark base and a bright rim.
        float shade = clamp((rough(q + normalize(sunAt.xz + .001) * .16) - .42) * 2.4, 0., 1.) * (.4 + .6 * cloud);
        vec3 sunny = mix(vec3(1.06), low, .3 + .5 * night) * (1. - .5 * night) + glowC * pow(s, 8.) * .45;
        c = mix(c, mix(sunny, mix(top, low, .55) * .82, shade * .75), cloud * .88);
        c += glowC * smoothstep(.9988, .9994, s) * 9. * (1. - cloud) * (1. - night);
        vec2 g = v.xz / (up + .35) * 90.; float star = h(floor(g));
        c += vec3(.9, .95, 1.) * step(.988, star) * smoothstep(.32, .05, length(fract(g) - .5)) * night * smoothstep(.08, .4, up) * (1. - cloud);
        c = mix(c, ground * dot(low, vec3(.33)) * (1. - .8 * night), smoothstep(0., -.12, v.y)); // for what mirrors the sky: the land hides it
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const dome = new T.Mesh(keep(new T.SphereGeometry(1200, 40, 24)), skyM);
  dome.renderOrder = 1; dome.frustumCulled = false; // last of the solid things: only the sky that shows is worked out
  scene.add(dome);
  // The sky lights everything and is what metal, glass and paint mirror. Drawn again as the day moves on.
  const pmrem = keep(new T.PMREMGenerator(R)), skyOnly = new T.Scene();
  skyOnly.add(new T.Mesh(dome.geometry, skyM));
  let sky: { of: T.WebGLRenderTarget; hour: number; side: number } | null = null;
  const surround = () => {
    if (sky && sky.side === sunSide && Math.abs(hour - sky.hour) < 0.03) return;
    const of = pmrem.fromScene(skyOnly, 0, 1, 2000);
    scene.environment = of.texture;
    sky?.of.dispose();
    sky = { of, hour, side: sunSide };
  };

  // ---- Materials and shapes used by every world ----
  const mats = new Map<number, T.MeshStandardMaterial>(), METAL = new Set([C.steel, 0x7b898f, 0xd2dadd]);
  const M = (color: number) => {
    if (!mats.has(color)) mats.set(color, relief(keep(new T.MeshStandardMaterial(METAL.has(color) ? { color, metalness: 0.55, roughness: 0.45 } : { color, roughness: 0.82 })), "plaster", { size: 2.6, bump: METAL.has(color) ? 0.06 : 0.55, tone: 0.22, rough: 0.3 }));
    return mats.get(color)!;
  };
  scene.environmentIntensity = 1.25;
  const paneM = keep(new T.MeshStandardMaterial({ color: 0x1d333d, metalness: 0.3, roughness: 0.08, emissive: 0xffab4a })), lampM = keep(new T.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xffd58a }));
  const studM = keep(new T.MeshStandardMaterial({ color: 0xffd27a, roughness: 0.2, emissive: 0xffa52e }));
  // Seen from above whichever way a sharp bend folds the strip over, so its light never flips.
  const strip = (color: number, roughness = 0.85) => patch(keep(new T.MeshStandardMaterial({ color, roughness, side: T.DoubleSide })), "strip", (s) => {
    s.vertexShader = s.vertexShader.replace("#include <defaultnormal_vertex>", "#include <defaultnormal_vertex>\n transformedNormal = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz);");
    s.fragmentShader = s.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;");
  });
  const worn = { size: 1.7, bump: 0.5, tone: 0.45, rough: 0.3 };
  const roadM = asphalt(relief(strip(0x59636a, 0.92), "asphalt", { size: 1.3, bump: 0.38, tone: 0.6, rough: 0.2 }), fx.mirror);
  const vergeM = relief(strip(0xb5a888, 0.95), "earth", { size: 2.2, bump: 1.3, tone: 0.6, rough: 0.1 }), paintM = relief(strip(0xeef0ee, 0.6), "asphalt", worn), kerbM = relief(strip(C.yellow, 0.6), "asphalt", worn);
  const landM = patch(relief(keep(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })), "earth", { size: 6, bump: 1.7, tone: 0.75, rough: 0.1 }), "land", (s) => {
    // Grass is never one green: drier, browner patches of a few metres. Snow has no colour to lose.
    s.fragmentShader = s.fragmentShader.replace("#include <roughnessmap_fragment>", `
      float dry = smoothstep(.4, .62, texture2D(relief, vAt.xz / 53.).a * .5 + texture2D(relief, vAt.zx / 17. + .4).a * .5), grey = dot(diffuseColor.rgb, vec3(.3, .6, .1));
      diffuseColor.rgb = mix(diffuseColor.rgb, grey * vec3(1.12, 1., .62), (.16 + .34 * dry) * (1. - smoothstep(.55, .8, grey)));
      #include <roughnessmap_fragment>`);
  });
  const poolM = keep(new T.MeshBasicMaterial({ map: glow, color: 0xffcf85, blending: T.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
  const haloM = keep(new T.PointsMaterial({ map: glow, color: 0xffd999, size: 2.2, blending: T.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
  // The cone of lit air under a street lamp, brightest at the lamp and fading out at its edges.
  const coneM = keep(new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, uniforms: { power: { value: 0 } },
    vertexShader: `varying vec3 n, v; varying float up;
      void main(){ vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.); n = normalMatrix * mat3(instanceMatrix) * normal; v = -p.xyz; up = position.y + .5; gl_Position = projectionMatrix * p; }`,
    fragmentShader: "varying vec3 n, v; varying float up; uniform float power; void main(){ float edge = abs(dot(normalize(n), normalize(v))); gl_FragColor = vec4(vec3(1., .8, .48) * power * up * up * edge * edge, 1.); }",
  }));
  // City buildings: one box each, its windows drawn by the shader to the box's own size, some lit after dark. Far away,
  // where a window is smaller than a pixel, they fade to one even tone instead of shimmering.
  const dusk = { value: 0 };
  const cityM = relief(patch(keep(new T.MeshStandardMaterial({ roughness: 0.85 })), "city", (s) => {
    s.uniforms.dusk = dusk;
    s.vertexShader = "varying vec3 vFace; varying vec2 vPanes; varying float vId;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      vFace = normal; vPanes = vec2(0.); vId = 0.;
      #ifdef USE_INSTANCING
      bool end = abs(normal.x) > .5;
      vPanes = vec2(((end ? position.z : position.x) + .5) * floor(length(instanceMatrix[end ? 2 : 0].xyz) / 1.5 + .5), (position.y + .5) * length(instanceMatrix[1].xyz) / ${FLOOR.toFixed(1)});
      vId = fract(instanceMatrix[3].x * .731 + instanceMatrix[3].z * .417);
      #endif`);
    s.fragmentShader = "varying vec3 vFace; varying vec2 vPanes; varying float vId; uniform float dusk; float lit, pane;\n" + s.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec2 q = vPanes, f = fract(q), w = fwidth(q);
        float seen = clamp(1.6 - max(w.x, w.y) * 2.4, 0., 1.);
        pane = mix(.36, step(.16, f.x) * step(f.x, .84) * step(.26, f.y) * step(f.y, .8), seen) * step(abs(vFace.y), .5);
        lit = mix(.45, step(.55, fract(sin(dot(floor(q) + vId * 40., vec2(12.99, 78.23))) * 43758.5)), seen);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.09, .19, .25), pane * .82);
        // Depth: the top of each window in shade, a pale sill under it, a line between storeys.
        diffuseColor.rgb *= 1. + seen * step(abs(vFace.y), .5) * (.16 * step(.16, f.x) * step(f.x, .84) * step(.19, f.y) * step(f.y, .26) - .3 * step(f.y, .05) - .6 * pane * smoothstep(.62, .8, f.y));
        tilt *= 1. - pane;`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, .1, pane * seen);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1., .62, .27) * pane * lit * dusk * (1.1 + 1.1 * fract(vId * 7. + floor(q.x) * .37 + floor(q.y) * .61));");
  }), "plaster", { size: 3.4, bump: 0.5, tone: 0.25, rough: 0.2 });
  // Plants bend in the wind, more the higher up.
  const wind = { value: 0 };
  const sunGlow = { value: new T.Color() };
  const plantM = relief(patch(keep(new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.8 })), "plant", (s) => {
    Object.assign(s.uniforms, { wind, sunGlow, sunAt: skyM.uniforms.sunAt });
    s.vertexShader = "uniform float wind;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      #ifdef USE_INSTANCING
      transformed.x += sin(wind * 1.5 + instanceMatrix[3].x * .13 + instanceMatrix[3].z * .09) * .012 * position.y * position.y;
      #endif`);
    // Leaves between the eye and the sun let some of its light through.
    s.fragmentShader = "uniform vec3 sunGlow, sunAt;\n" + s.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * sunGlow * pow(max(dot(normalize(vAt - cameraPosition), sunAt), 0.), 4.) * .16;");
  }), "leaves", { size: 1.9, bump: 2.2, tone: 0.9, rough: 0.2 });

  const boxG = keep(new T.BoxGeometry(1, 1, 1)), hipG = keep(new T.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4)), drumG = keep(new T.CylinderGeometry(1, 1, 1, 16));
  const flatG = keep(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), boardG = keep(new T.PlaneGeometry(5.6, 1.4));
  const rockG = keep(new T.IcosahedronGeometry(1, 3)), coneG = keep(new T.CylinderGeometry(0.06, 1, 1, 28, 1, true));
  {
    const p = rockG.getAttribute("position");
    for (let i = 0; i < p.count; i++) { const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)], k = 0.72 + 0.4 * noise(x * 1.3 + 20, y * 1.3 + z * 1.1 + 20) + 0.14 * noise(x * 4 + 60, z * 4 + y * 3 + 60); p.setXYZ(i, x * k, y * k, z * k); }
    rockG.computeVertexNormals();
  }
  // A guard rail's beam, one metre of it: steel pressed into a W.
  const railG = keep(new T.ExtrudeGeometry(new T.Shape([[0, -0.15], [0.05, -0.1], [0.05, -0.05], [0, 0], [0.05, 0.05], [0.05, 0.1], [0, 0.15], [-0.02, 0.15], [0.03, 0.1], [0.03, 0.05], [-0.02, 0], [0.03, -0.05], [0.03, -0.1], [-0.02, -0.15]].map(([x, y]) => new T.Vector2(x, y))), { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5));
  // Part of a plant: its colour is a brightness that the plant's own colour multiplies, darker low down.
  const leafy = (g: T.BufferGeometry, low: number, high: number, bark = false) => {
    const plain = g.index ? g.toNonIndexed() : g, p = plain.getAttribute("position"), c: number[] = [];
    if (plain !== g) g.dispose();
    plain.computeBoundingBox();
    const { min, max } = plain.boundingBox!;
    for (let i = 0; i < p.count; i++) {
      const b = low + (high - low) * ((p.getY(i) - min.y) / (max.y - min.y || 1));
      c.push(...(bark ? [b * 1.6, b * 0.85, b * 0.75] : [b, b, b]));
    }
    plain.setAttribute("color", new T.Float32BufferAttribute(c, 3));
    plain.deleteAttribute("uv");
    return plain;
  };
  const plant = (...parts: T.BufferGeometry[]) => { const g = mergeGeometries(parts); parts.forEach((p) => p.dispose()); return keep(g); };
  // Loose triangles, each with one normal, as a shape.
  const loose = (pos: number[], normal: number[]) => { const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new T.Float32BufferAttribute(normal, 3)); return g; };
  // A ball of foliage: a lumpy core with leaves standing out of it, so its outline is ragged.
  const clump = (r: number, x: number, y: number, z: number, low: number, high: number) => {
    const g = new T.IcosahedronGeometry(r, 2), p = g.getAttribute("position"), pos: number[] = [], normal: number[] = [];
    const size = (a: number, b: number, c: number) => 0.8 + 0.34 * noise(a * 2.2 + x * 9 + 50, b * 2.2 + c * 1.7 + 50);
    for (let i = 0; i < p.count; i++) { const k = size(p.getX(i), p.getY(i), p.getZ(i)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.88, p.getZ(i) * k); }
    for (let i = 0; i < 170; i++) {
      const up = 1 - (2 * (i + 0.5)) / 170, a = i * 2.39996, w = Math.sqrt(1 - up * up), d = new T.Vector3(Math.cos(a) * w, up, Math.sin(a) * w), s1 = 0.16 + 0.14 * cell(i, r * 100);
      const at = d.clone().multiplyScalar(r * size(d.x * r, d.y * r, d.z * r) * 0.97), turn = cell(i, 7) * 6.3;
      const along1 = new T.Vector3(Math.cos(turn), Math.sin(turn), Math.sin(turn * 2)).addScaledVector(d, 0.7).normalize().multiplyScalar(s1), across = new T.Vector3().crossVectors(along1, d).setLength(s1 * 0.42);
      for (const v of [at.clone().sub(across), at.clone().add(across), at.clone().add(along1)]) { pos.push(v.x, v.y * 0.88, v.z); normal.push(d.x, d.y, d.z); }
    }
    return [g, loose(pos, normal)].map((q) => leafy(q.translate(x, y, z), low, high));
  };
  // One tier of a pine: a skirt of drooping branches with a ragged hem.
  const skirt = (r: number, h: number, y: number, k: number) => {
    const n = 26, pos: number[] = [], normal: number[] = [];
    const hem = (i: number) => { const a = ((i % n) / n) * Math.PI * 2 + k, out = r * (i % 2 ? 0.66 : 0.92 + 0.2 * cell(i % n, k * 9)); return [Math.cos(a) * out, (i % 2 ? 0.16 : -0.06 - 0.1 * cell(i % n, k)) * r, Math.sin(a) * out]; };
    for (let i = 0; i < n; i++) {
      const a = hem(i), b = hem(i + 1);
      pos.push(0, h, 0, ...b, ...a);
      for (const v of [[(a[0] + b[0]) / 2, 0, (a[2] + b[2]) / 2], b, a]) { const m = new T.Vector3(v[0], r * 0.55, v[2]).normalize(); normal.push(m.x, m.y, m.z); }
    }
    return leafy(loose(pos, normal).translate(0, y, 0), 0.42, 1.15);
  };
  const trunk = (r: number, h: number) => leafy(new T.CylinderGeometry(r * 0.6, r, h, 10, 3).translate(0, h / 2, 0), 0.45, 0.6, true);
  const makeTree = {
    pine: () => plant(trunk(0.16, 1.4), ...Array.from({ length: 9 }, (_, i) => skirt(1.45 * (1 - i / 9.6) ** 0.9, 1.15 - i * 0.05, 0.85 + i * 0.5, i + 1))),
    round: () => plant(trunk(0.17, 2), ...clump(1.2, 0, 2.95, 0, 0.45, 1.15), ...clump(0.88, 0.85, 2.45, 0.25, 0.42, 1.05), ...clump(0.84, -0.75, 2.55, -0.35, 0.42, 1.05), ...clump(0.72, 0.1, 3.75, 0.2, 0.7, 1.25), ...clump(0.62, -0.2, 2.35, 0.85, 0.42, 1)),
    palm: () => plant(trunk(0.17, 4.6), ...Array.from({ length: 9 }, (_, i) => {
      const g = new T.PlaneGeometry(2.7, 0.6, 18, 1).rotateX(-Math.PI / 2).translate(1.35, 0, 0), p = g.getAttribute("position");
      for (let k = 0; k < p.count; k++) { const x = p.getX(k); p.setY(k, 0.42 * x - 0.3 * x * x); p.setZ(k, p.getZ(k) * Math.sin(Math.min(1, x / 2.7 + 0.08) * Math.PI) * (Math.round((x / 2.7) * 18) % 2 ? 0.6 : 1.45)); }
      g.computeVertexNormals();
      return leafy(g.rotateY((i / 9) * Math.PI * 2 + (i % 2) * 0.2).translate(0, 4.55 + (i % 3) * 0.08, 0), 0.7, 1.15);
    })),
  };
  const trees: Partial<Record<keyof typeof makeTree, T.BufferGeometry>> = {};
  const treeOf = (kind: keyof typeof makeTree) => (trees[kind] ??= makeTree[kind]());
  // Grass: blades that bend over towards their tips.
  const tuftG = plant(...Array.from({ length: 11 }, (_, i) => {
    const w = 0.016 + 0.01 * cell(i, 3), tall = 0.2 + 0.2 * cell(i, 5), bend = 0.05 + 0.13 * cell(i, 8), a = i * 2.4, l = [-w, 0, 0], r = [w, 0, 0], l2 = [-w * 0.8, tall * 0.6, bend * 0.3], r2 = [w * 0.8, tall * 0.6, bend * 0.3], tip = [0, tall, bend];
    return leafy(loose([l, r, r2, l, r2, l2, l2, r2, tip].flat(), Array.from({ length: 9 }, () => [0, 1, 0]).flat()).rotateY(a).translate(Math.cos(a * 2) * 0.05 * (i % 4), 0, Math.sin(a * 2) * 0.05 * (i % 4)), 0.55, 1.25);
  }));

  // ---- The current world ----
  // A new world is built aside, a slice at a time, while the last one stays on screen; then it takes its place.
  let bin: Bin = [], world = new T.Group(), shown = { bin, world };
  scene.add(world);
  let curve = new T.CatmullRomCurve3([new T.Vector3(), new T.Vector3(0, 0, -1)]), L = 1, closed = true;
  let uOf = (r: number) => r; // route progress → place on the road (0–1)
  let landOn = (what: keyof Land, u: number) => along(LOOP[what], u); // the land beside the road at u
  // How far the other carriageway has moved out from under this one: nothing on an ordinary road, TWIN on a motorway.
  const apart = (u: number) => TWIN * smooth(0.25, 0.9, landOn("fast", u));
  let gates: { t: number; arm: T.Group; lamp: T.MeshBasicMaterial; open: number }[] = [];
  let sunSide = 0; // the compass direction the sun shines from
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const frac = (x: number) => x - Math.floor(x);
  const norm = (x: number) => (closed ? frac(x) : Math.min(1, Math.max(0, x)));
  const sideways = (x: number) => { const g = curve.getTangentAt(norm(x)); return new T.Vector3(g.z, 0, -g.x).normalize(); };
  const beside = (x: number, off: number) => curve.getPointAt(norm(x)).addScaledVector(sideways(x), off);
  // The road's general direction around x, over a car's length or more: steadier than its direction at one point.
  const heading = (x: number, span: number) => {
    const d = curve.getPointAt(norm(x + span / L)).sub(curve.getPointAt(norm(x - span / L)));
    return d.lengthSq() > 1e-6 ? d.normalize() : curve.getTangentAt(norm(x));
  };
  const camAt = (x: number, dir: T.Vector3, v: View) => beside(x, LANE).addScaledVector(dir, -v.back).add(new T.Vector3(dir.z, 0, -dir.x).multiplyScalar(v.side)).setY(v.up);

  // Name boards: white on road-sign blue, in the page's font and direction (Urdu reads right to left).
  const nameBoard = (name: string) => {
    const c = document.createElement("canvas"); c.width = 896; c.height = 224;
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
    const draw = () => {
      const g = c.getContext("2d")!;
      g.fillStyle = "#0c4a5b"; g.fillRect(0, 0, 896, 224);
      g.strokeStyle = "#fff"; g.lineWidth = 9; g.beginPath(); g.roundRect(14, 14, 868, 196, 26); g.stroke();
      g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
      g.direction = document.dir === "rtl" ? "rtl" : "ltr";
      const font = getComputedStyle(document.body).fontFamily;
      for (let size = 112; size >= 44; size -= 4) { g.font = `800 ${size}px ${font}`; if (g.measureText(name).width <= 790) break; }
      g.fillText(name, 448, 118, 820);
      tex.needsUpdate = true;
    };
    draw();
    // The page's web font may still be loading: draw again once it is there.
    document.fonts?.ready.then(() => { if (!dead) { draw(); if (mq.matches) render(); } });
    const m = new T.MeshBasicMaterial({ map: tex });
    bin.push(tex, m);
    return new T.Mesh(boardG, m);
  };

  // The road's points: the route projected flat (north up) and scaled to ROUTE_LEN, with a straight lead at each end;
  // or the loop. A route with no length (one point) becomes a straight road.
  const roadPoints = (line: LatLng[] | null) => {
    if (!line || line.length < 2) {
      return Array.from({ length: 12 }, (_, k) => {
        const a = (k / 12) * Math.PI * 2, r = k % 2 ? 150 : 112;
        return new T.Vector3(Math.cos(a) * r, 0, -Math.sin(a) * r);
      });
    }
    const [lat0, lng0] = line[0], kx = Math.cos((lat0 * Math.PI) / 180), flat: T.Vector3[] = [];
    for (const [la, ln] of line) {
      const v = new T.Vector3((ln - lng0) * kx, 0, -(la - lat0));
      if (!flat.length || v.distanceTo(flat.at(-1)!) > 1e-9) flat.push(v);
    }
    let len = 0;
    for (let i = 1; i < flat.length; i++) len += flat[i].distanceTo(flat[i - 1]);
    const pts = len > 0 ? flat.map((v) => v.multiplyScalar(ROUTE_LEN / len)) : [new T.Vector3(), new T.Vector3(0, 0, -ROUTE_LEN)];
    // Points closer than a road's width make kinks this road can't draw: keep every one at least 4 apart.
    const kept = [pts[0]];
    for (const p of pts.slice(1, -1)) if (p.distanceTo(kept.at(-1)!) >= 4) kept.push(p);
    kept.push(pts.at(-1)!);
    // A real road's bends, shrunk this far, are sharp enough to throw the car and camera about: round them off.
    let even = new T.CatmullRomCurve3(kept, false, "centripetal").getSpacedPoints(Math.max(2, Math.round(ROUTE_LEN / SMOOTH.step)));
    for (let n = 0; n < SMOOTH.passes; n++) {
      even = even.map((p, i) => (i === 0 || i === even.length - 1 ? p : p.clone().multiplyScalar(2).add(even[i - 1]).add(even[i + 1]).divideScalar(4)));
    }
    const start = even[0], end = even.at(-1)!;
    const head = start.clone().sub(even[1]).normalize(), tail = end.clone().sub(even.at(-2)!).normalize();
    const lead = [2 / 3, 1 / 3]; // points along the straight ends too, so the bend into them stays round
    return [start.clone().addScaledVector(head, LEAD), ...lead.map((x) => start.clone().addScaledVector(head, LEAD * x)), ...even,
      ...lead.toReversed().map((x) => end.clone().addScaledVector(tail, LEAD * x)), end.clone().addScaledVector(tail, LEAD)];
  };

  // The ground at a point: how far the road is, its rise and town mixed from all the road around, so the land has no
  // seams where the road bends back on itself.
  type Ground = { far: number; rise: number; town: number };
  const looks = () => LOOKS[input.scenery] ?? LOOKS.temperate;
  const heightAt = (x: number, z: number, g: Ground) => landHeight(terrain(looks(), g.rise, g.town), x, z, g.far) - 0.08;

  function* buildLand(middle: T.Vector3, size: number, ground: (x: number, z: number) => Ground) {
    const n = 230, g = new T.PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2).translate(middle.x, 0, middle.z);
    const p = g.getAttribute("position"), colours = new Float32Array(p.count * 3), on: Ground[] = [];
    for (let i = 0; i < p.count; i++) {
      on.push(ground(p.getX(i), p.getZ(i)));
      p.setY(i, heightAt(p.getX(i), p.getZ(i), on[i]));
      if (i % 200 === 199) yield;
    }
    g.computeVertexNormals();
    const { low, high } = looks(), set = (xs: number[]) => xs.map((c) => new T.Color(c));
    const [a, b] = set(low.grass), [a2, b2] = set(high.grass), fields = set(low.fields), rocks = set([low.rock, high.rock]), snow = new T.Color(0xfafdff), pave = new T.Color(0xb9b8b0);
    const c = new T.Color(), c2 = new T.Color(), normal = g.getAttribute("normal");
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), rough = noise(x / 9, z / 9), tone = noise(x / 38, z / 38), { far, rise, town } = on[i];
      c.lerpColors(a, b, tone).lerp(c2.lerpColors(a2, b2, tone), rise);
      // Farmland: a patchwork of crops on the low ground.
      const plot = cell((x + z * 0.25) / 34, (z - x * 0.2) / 26);
      if (fields.length && plot < 0.6) c.lerp(fields[Math.floor(plot * 997) % fields.length], 0.75 * smooth(9, 22, far) * (1 - smooth(170, 260, far)) * (1 - smooth(0.15, 0.5, rise)));
      c.lerp(pave, smooth(0.15, 0.6, town) * (1 - smooth(48, 80, far)) * (1 - 0.7 * smooth(0.45, 0.75, rise)));
      c.lerp(c2.lerpColors(rocks[0], rocks[1], rise), smooth(0.9, 0.72, normal.getY(i)) * smooth(6, 16, y) * 0.85);
      const line = terrain(looks(), rise, town).snow;
      c.lerp(snow, smooth(line - 9, line + 9, y + (rough - 0.5) * 22) * smooth(0.45, 0.7, normal.getY(i)));
      c.multiplyScalar(0.92 + rough * 0.16);
      colours.set([c.r, c.g, c.b], i * 3);
      if (i % 500 === 499) yield;
    }
    g.setAttribute("color", new T.BufferAttribute(colours, 3));
    bin.push(g);
    const land = new T.Mesh(g, landM);
    land.receiveShadow = true;
    world.add(land);
  }

  function* buildWorld() {
    const { scenery, route: rt } = input, { low: plain, high } = looks();
    if (bin !== shown.bin) for (const x of bin) x.dispose(); // one given up half way
    bin = [];
    world = new T.Group();
    seed = 7; // a look always comes out the same

    const pts = roadPoints(rt?.line ?? null);
    closed = !rt || rt.line.length < 2;
    curve = new T.CatmullRomCurve3(pts, closed, "centripetal");
    curve.arcLengthDivisions = 2000; // the default 200 is too coarse for a long road: the car's speed would pulse
    L = curve.getLength();
    uOf = closed ? (r) => r : (r) => (LEAD + r * (L - 2 * LEAD)) / L;
    const lands = closed ? LOOP : rt!.land;
    landOn = (what, u) => (lands ? along(lands[what], closed ? frac(u) : (u * L - LEAD) / (L - 2 * LEAD)) : 0);
    const bounds = new T.Box3().setFromPoints(pts), middle = bounds.getCenter(new T.Vector3());
    const span = bounds.getSize(new T.Vector3());
    // The sun stands ahead and to one side of the way the trip goes, so the drive is into the light.
    const way = closed ? new T.Vector3(0, 0, -1) : pts.at(-1)!.clone().sub(pts[0]);
    sunSide = Math.atan2(way.x, way.z) - 0.75;

    // Everything that must stay off the road is checked against all of it: beside one stretch can be on top of
    // another where the road bends back.
    const middleOf = curve.getSpacedPoints(Math.ceil(L / 3)), uAt = (i: number) => i / (middleOf.length - 1);
    const road = [...middleOf, ...middleOf.flatMap((_, i) => (apart(uAt(i)) > 0.1 ? [beside(uAt(i), -apart(uAt(i)))] : []))];
    const rises = middleOf.map((_, i) => landOn("rise", uAt(i))), towns = middleOf.map((_, i) => landOn("town", uAt(i)));
    // Flat arrays: the land asks this for 53,000 points, each against the whole road, and the page waits meanwhile.
    const roadX = Float64Array.from(road, (q) => q.x), roadZ = Float64Array.from(road, (q) => q.z), middles = middleOf.length;
    const ground = (x: number, z: number): Ground => {
      let near = Infinity, sum = 0, rise = 0, town = 0;
      for (let i = 0; i < roadX.length; i++) {
        const dx = roadX[i] - x, dz = roadZ[i] - z, d = dx * dx + dz * dz;
        if (d < near) near = d;
        if (i < middles) { const e = d + 350, w = 1 / (e * e); sum += w; rise += w * rises[i]; town += w * towns[i]; }
      }
      return { far: Math.sqrt(near), rise: rise / sum, town: town / sum };
    };
    const fromRoad = (x: number, z: number) => { let m = Infinity; for (const q of road) { const d = (q.x - x) ** 2 + (q.z - z) ** 2; if (d < m) m = d; } return Math.sqrt(m); };
    const clear = (p: XZ, r: number) => fromRoad(p.x, p.z) >= r;
    const groundAt = (p: XZ) => heightAt(p.x, p.z, ground(p.x, p.z));
    // Tall things also stay out of the low cameras' way.
    const lowShots = [SHOTS.open, SHOTS.ride, SHOTS.show, SHOTS.chase];
    const views = middleOf.flatMap((_, i) => lowShots.map((v) => camAt(uAt(i), heading(uAt(i), 14), v)));
    const unseen = (p: XZ, r: number) => views.every((q) => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 >= r * r);

    yield;
    yield* buildLand(middle, Math.max(span.x, span.z) + 900, ground);
    yield;

    // A strip along the road from one side offset to another. broken: leave out where a sharp bend folds it inward.
    const N = Math.round(L / 0.8);
    // twin: on the motorway's other carriageway, only where there is one.
    const ribbon = (a: number, b: number, y: number, m: T.Material, broken = false, twin = false) => {
      const pos: number[] = [], up: number[] = [], lane: number[] = [], idx: number[] = [];
      for (let i = 0; i <= N; i++) {
        const u = i / N, p = curve.getPointAt(u), s = sideways(u), off = twin ? apart(u) : 0, from = a - off, to = b - off;
        pos.push(p.x + s.x * from, y, p.z + s.z * from, p.x + s.x * to, y, p.z + s.z * to);
        up.push(0, 1, 0, 0, 1, 0); lane.push(a, u * L, b, u * L);
        if (i < N && !(twin && off < (broken ? 1 : 0.1)) && !(broken && !clear({ x: pos[i * 6], z: pos[i * 6 + 2] }, Math.abs(a) - 0.35))) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      }
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      g.setAttribute("normal", new T.Float32BufferAttribute(up, 3));
      g.setAttribute("lane", new T.Float32BufferAttribute(lane, 2));
      g.setIndex(idx);
      bin.push(g);
      const mesh = new T.Mesh(g, m); mesh.receiveShadow = true; mesh.layers.set(UNMIRRORED); world.add(mesh);
    };
    ribbon(W + 0.9, -W - 0.9, -0.03, vergeM); yield;
    ribbon(W, -W, 0, roadM); yield;
    ribbon(W - 0.3, W - 0.46, 0.02, paintM, true); yield;
    ribbon(-W + 0.3, -W + 0.46, 0.02, kerbM, true); yield;

    if (lands?.fast.some(Boolean)) {
      ribbon(W + 0.9, -W - 0.9, -0.05, vergeM, false, true); yield;
      ribbon(W, -W, -0.02, roadM, false, true); yield;
      ribbon(W - 0.3, W - 0.46, 0, kerbM, true, true); yield;
      ribbon(-W + 0.3, -W + 0.46, 0, paintM, true, true); yield;
    }

    // Small parts are gathered here and drawn together, one draw per shape and material, however many there are.
    const parts = new Map<string, { g: T.BufferGeometry; m: T.Material; at: T.Matrix4[]; tint: T.Color[] }>();
    const frame = new T.Object3D(), piece = new T.Object3D();
    // Stand at p, facing q: then x is to the side, y up, z towards q.
    const stand = (p: XZ, q: XZ, y = 0) => { frame.position.set(p.x, y, p.z); frame.lookAt(q.x, y, q.z); frame.updateMatrix(); };
    const put = (g: T.BufferGeometry, c: number | T.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, tint?: T.Color) => {
      piece.position.set(x, y, z); piece.scale.set(sx, sy, sz); piece.updateMatrix();
      const m = typeof c === "number" ? M(c) : c;
      // Plants are gathered by the patch of land they stand on, so those out of sight are not drawn.
      const key = g.uuid + m.uuid + (m === plantM ? `${Math.floor(frame.position.x / 110)},${Math.floor(frame.position.z / 110)}` : "");
      if (!parts.has(key)) parts.set(key, { g, m, at: [], tint: [] });
      const part = parts.get(key)!;
      part.at.push(frame.matrix.clone().multiply(piece.matrix));
      if (tint) part.tint.push(tint);
    };
    const every = (step: number, one: (u: number, k: number) => void) => { const n = Math.floor(L / step); for (let k = 0; k < n; k++) one((k + 0.5) / n, k); };
    every(5, (u) => { const p = curve.getPointAt(u); stand(p, p.clone().add(curve.getTangentAt(u))); put(boxG, paintM, 0, 0.015, 0, 0.15, 0.01, 2.1); if (apart(u) > TWIN - 0.1) put(boxG, paintM, -TWIN, -0.005, 0, 0.15, 0.01, 2.1); });
    // Studs between the dashes and along the edge lines: they shine once headlights are on.
    every(10, (u) => { const p = curve.getPointAt(u); stand(p, p.clone().add(curve.getTangentAt(u))); for (const x of [-W + 0.15, 0, W - 0.15]) put(boxG, studM, x, 0.02, 2.5, 0.07, 0.025, 0.08); });

    yield;
    // Toll gates: a slim canopy with a light strip that turns from red to green as the arm swings up.
    gates = (closed ? LOOP_GATES : GATES.map(uOf)).map((at) => {
      const g = new T.Group(), p = curve.getPointAt(at), arm = new T.Group();
      const box = (c: number | T.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number, to: T.Object3D = g) => {
        const m = new T.Mesh(boxG, typeof c === "number" ? M(c) : c); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; to.add(m);
      };
      const lamp = new T.MeshBasicMaterial({ color: C.red });
      bin.push(lamp);
      for (const s of [-1, 1]) { box(C.white, 0.5, 4.5, 0.8, s * (W + 1), 2.25, 0); box(C.yellow, 0.56, 0.5, 0.86, s * (W + 1), 0.6, 0); }
      box(C.white, 2 * W + 4.6, 0.32, 4.4, 0, 4.65, 0);
      box(C.sign, 2 * W + 4.7, 0.42, 0.12, 0, 4.65, -2.2);
      box(lamp, 2 * W + 1, 0.1, 0.1, 0, 4.42, -2.1);
      box(C.white, 1.3, 2.1, 1.5, W + 2.3, 1.05, -0.9); box(paneM, 1.34, 0.8, 1.2, W + 2.3, 1.45, -0.9);
      arm.position.set(W + 0.5, 1.05, -2.4);
      box(C.yellow, 0.34, 1.1, 0.34, W + 0.5, 0.55, -2.4);
      const len = 2 * W + 0.6;
      for (let s = 0; s < 8; s++) box(s % 2 ? C.white : C.red, len / 8, 0.13, 0.1, -(s + 0.5) * (len / 8), 0, 0, arm);
      g.add(arm);
      g.position.copy(p); g.lookAt(p.clone().add(curve.getTangentAt(at)));
      world.add(g);
      return { t: at, arm, lamp, open: 0 };
    });

    // Ground already built on, so trees and other buildings keep off it.
    const taken: { x: number; z: number; r: number }[] = [];
    const free = (p: XZ, r: number) => taken.every((q) => Math.hypot(q.x - p.x, q.z - p.z) >= q.r + r);
    const WALLS = [0xf6ead6, 0xf2d3b0, 0xe8eef0, 0xd9e6df, 0xf0c39c], ROOFS = [0xb8523a, 0x8c4a3c, 0x4e6470], CLOTH = [0xe4573d, 0x1f7a8c, 0xffc22e, 0x2f8f63];
    const one = <X,>(xs: X[]) => xs[Math.floor(rnd() * xs.length)];
    // A house or a small shop with an awning, facing the road. Its windows light up after dark.
    const house = () => {
      const w = 2.8 + rnd() * 1.8, d = 2.8 + rnd() * 1.4, floors = rnd() < 0.4 ? 2 : 1, h = floors * 1.9, wall = one(WALLS);
      put(boxG, wall, 0, h / 2, 0, w, h, d);
      if (rnd() < 0.55 || scenery === "cold") put(hipG, scenery === "cold" ? 0xfafdff : one(ROOFS), 0, h + 0.55, 0, w + 0.6, 1.1, d + 0.6);
      else { put(boxG, wall, 0, h + 0.18, 0, w + 0.16, 0.36, d + 0.16); if (rnd() < 0.6) put(drumG, 0x3f8fa3, w * 0.25, h + 0.75, -d * 0.2, 0.4, 0.8, 0.4); }
      // A window: the pane in a pale frame, on a sill.
      const trim = one([C.white, 0x7a5a44, 0xe9e1d2]);
      const pane = (x: number, y: number, pw: number, ph: number) => { put(boxG, trim, x, y, d / 2, pw + 0.16, ph + 0.16, 0.06); put(boxG, paneM, x, y, d / 2, pw, ph, 0.08); put(boxG, trim, x, y, d / 2, 0.05, ph, 0.1); put(boxG, trim, x, y - ph / 2 - 0.1, d / 2 + 0.05, pw + 0.3, 0.07, 0.2); };
      put(boxG, trim, -w * 0.26, 0.74, d / 2, 0.93, 1.48, 0.06); put(boxG, C.wood, -w * 0.26, 0.7, d / 2, 0.75, 1.4, 0.09); put(boxG, C.steel, -w * 0.26 + 0.27, 0.7, d / 2 + 0.06, 0.05, 0.12, 0.05);
      put(boxG, 0xb9b8b0, -w * 0.26, 0.06, d / 2 + 0.3, 1.1, 0.14, 0.6); put(boxG, 0x9d978a, 0, 0.12, 0, w + 0.08, 0.36, d + 0.08);
      pane(w * 0.18, 1.05, w * 0.36, 0.75);
      if (rnd() < 0.4) { put(boxG, C.white, w / 2 + 0.16, 1.75, -d * 0.2, 0.32, 0.4, 0.6); put(drumG, 0x9d978a, w * 0.3, h + 0.6, -d * 0.25, 0.14, 1.5, 0.14); }
      if (rnd() < 0.5) put(boxG, one(CLOTH), 0, 1.68, d / 2 + 0.45, w * 0.96, 0.08, 1);
      if (floors === 2) for (const x of [-0.24, 0.24]) pane(x * w, 2.85, 0.8, 0.8);
      for (const s of [-1, 1]) put(boxG, paneM, (s * w) / 2, 1.1, 0, 0.08, 0.7, 0.9);
    };
    const village = (u: number, side: number, homes: number, spread: number) => {
      for (let h = 0; h < homes; h++) {
        const uh = u + ((rnd() - 0.5) * spread) / L, p = beside(uh, side * ((side > 0 ? W + 11 : W + 5.5 + apart(uh)) + rnd() * 12)); // further out on the camera's side
        if (!clear(p, W + 3.5) || !free(p, 2.6) || !unseen(p, 6)) continue;
        taken.push({ x: p.x, z: p.z, r: 2.6 });
        stand(p, curve.getPointAt(norm(uh)), groundAt(p));
        house();
      }
    };

    // How much of a city stands at u: a mountain town keeps to houses.
    const urban = (u: number) => landOn("town", u) * (1 - smooth(0.5, 0.8, landOn("rise", u)));
    yield;
    // City blocks, in rows back from the road: shops and flats in front, towers behind, taller nearer the middle.
    const BLOCKS = [0xe9e1d2, 0xd8c9b2, 0xcfd8dc, 0xb9c7cd, 0xe6d0bb, 0xf3efe6, 0x8fb0bb, 0xc98f72].map((c) => new T.Color(c));
    every(9.5, (u) => {
      const size = urban(u);
      for (const side of [-1, 1]) for (let row = 0; row < 4; row++) {
        if (rnd() > 0.25 + size * 0.7 || size < 0.2) continue;
        const w = 5.5 + rnd() * 3, d = 5.5 + rnd() * 3, p = beside(u, side * ((side > 0 ? W + 16 : W + 9.5 + apart(u)) + row * 10.5 + rnd() * 2));
        if (!clear(p, W + 5.5) || !free(p, 4.4) || !unseen(p, 8.5)) continue;
        taken.push({ x: p.x, z: p.z, r: 4.4 });
        const floors = row ? 3 + Math.round((rnd() ** 1.7 * 15 * size + size * 2) * (closed ? 0.3 : 1)) // low on the loop: the headline stands in its sky
          : 2 + Math.round(rnd() * 3 * size), h = floors * FLOOR, y = groundAt(p) - FLOOR;
        stand(p, curve.getPointAt(norm(u)), y);
        const wall = one(BLOCKS);
        put(boxG, cityM, 0, (h + FLOOR) / 2, 0, w, h + FLOOR, d, wall);
        put(boxG, 0xdfe3e2, 0, h + FLOOR + 0.12, 0, w + 0.3, 0.3, d + 0.3);
        put(boxG, 0x9aa8ae, w * 0.18, h + FLOOR + 0.8, -d * 0.15, w * 0.35, 1.2, d * 0.3);
        if (floors > 11) put(drumG, C.steel, 0, h + FLOOR + 2.4, 0, 0.07, 4.6, 0.07);
        put(boxG, 0x7f8a8e, -w * 0.25, h + FLOOR + 0.55, d * 0.22, 0.9, 0.6, 0.7);
        for (const s of [-1, 1]) { put(boxG, wall.getHex(), s * (w / 2 + 0.03), h + FLOOR + 0.42, 0, 0.18, 0.5, d + 0.2); put(boxG, wall.getHex(), 0, h + FLOOR + 0.42, s * (d / 2 + 0.03), w + 0.2, 0.5, 0.18); }
        // Balconies up one side of the front.
        if (rnd() < 0.5) for (let f = 2; f <= Math.min(floors, 9); f++) { put(boxG, 0xdfe3e2, w * 0.22, f * FLOOR + 0.12, d / 2 + 0.42, w * 0.42, 0.1, 0.85); put(boxG, 0x7b898f, w * 0.22, f * FLOOR + 0.6, d / 2 + 0.82, w * 0.42, 0.07, 0.05); for (let k = 0; k < 5; k++) put(boxG, 0x7b898f, w * (0.02 + k * 0.1), f * FLOOR + 0.36, d / 2 + 0.82, 0.04, 0.5, 0.04); }
        if (!row) put(boxG, one(CLOTH), 0, FLOOR + 1.75, d / 2 + 0.55, w * 0.94, 0.12, 1.2);
      }
    });

    yield;
    // Petrol stations: a lit canopy on four posts, two pumps, a shop behind. Across the road from the camera.
    for (const at of closed ? STATIONS : STATIONS.map(uOf)) {
      const p = beside(at, -(W + 9 + apart(at)));
      if (!clear(p, W + 4.5) || !free(p, 7) || !unseen(p, 9)) continue;
      taken.push({ x: p.x, z: p.z, r: 8 });
      stand(p, curve.getPointAt(norm(at)));
      put(boxG, 0xb9c3c6, 0, 0, 0.5, 11, 0.06, 9);
      put(boxG, C.white, 0, 3.9, 1.2, 9, 0.4, 5.4); put(boxG, C.red, 0, 3.9, 1.2, 9.1, 0.16, 5.5); put(boxG, lampM, 0, 3.67, 1.2, 7.6, 0.06, 0.5);
      for (const x of [-3.4, 3.4]) for (const z of [-0.6, 3]) put(boxG, C.steel, x, 1.9, z, 0.18, 3.8, 0.18);
      for (const x of [-1.7, 1.7]) { put(boxG, C.red, x, 0.75, 1.2, 0.6, 1.5, 0.45); put(boxG, paneM, x, 1.1, 1.44, 0.4, 0.35, 0.05); }
      put(boxG, C.white, 0, 1.3, -3, 7, 2.6, 2.2); put(boxG, paneM, 0.4, 1.2, -1.88, 5, 1.5, 0.06);
    }
    const per = L / 480; // as much scenery per length of road on a route as on the loop
    for (let v = 0; v < Math.round(6 * per); v++) { const u = rnd(), side = rnd() < 0.6 ? -1 : 1; if (urban(u) < 0.2) village(u, side, 6, 30); }

    yield;
    // Highway furniture. gap: distance along the road to the nearest gate.
    const gap = (u: number) => Math.min(...gates.map(({ t: x }) => { const d = Math.abs(x - u); return (closed ? Math.min(d, 1 - d) : d) * L; }));
    // Street lights on the far side, their arms over the road, each with a pool of light under it after dark.
    const lamps: number[] = [];
    every(30, (u) => {
      const p = beside(u, -(W + 1.3)), over = beside(u, -(W - 1));
      if (gap(u) < 6 || !clear(p, W + 0.6) || !unseen(p, 6)) return;
      stand(p, curve.getPointAt(norm(u)));
      put(drumG, C.steel, 0, 3.4, 0, 0.07, 6.8, 0.07); put(boxG, C.steel, 0, 6.78, 1.2, 0.09, 0.09, 2.5); put(boxG, lampM, 0, 6.7, 2.2, 0.26, 0.08, 0.8);
      put(drumG, C.steel, 0, 0.3, 0, 0.13, 0.6, 0.13); put(boxG, 0xb9b8b0, 0, 0.04, 0, 0.5, 0.12, 0.5);
      put(flatG, poolM, 0, 0.045, 3.4, 13, 1, 13); put(coneG, coneM, 0, 3.35, 2.3, 3.4, 6.6, 3.4);
      lamps.push(over.x, 6.6, over.z);
    });
    if (lamps.length) {
      const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(lamps, 3)); bin.push(g);
      world.add(new T.Points(g, haloM));
    }
    // Milestones: white with a yellow cap.
    every(40, (u) => {
      const p = beside(u, W + 1.3);
      if (gap(u) < 5 || !clear(p, W + 0.6)) return;
      stand(p, beside(u - 1 / L, W + 1.3));
      put(boxG, C.white, 0, 0.4, 0, 0.5, 0.8, 0.18); put(boxG, C.yellow, 0, 0.88, 0, 0.5, 0.2, 0.18);
    });
    // Guard rails: runs of posts and a beam, on one side then the other.
    every(2.4, (u, k) => {
      const run = Math.floor(k / 14), side = run % 4 === 1 ? -1 : run % 4 === 3 ? 1 : 0;
      if (!side) return;
      const p = beside(u, side * (W + 0.75)), q = beside(u + 2.4 / L, side * (W + 0.75)), len = p.distanceTo(q);
      if (len < 0.2 || gap(u) < 6 || !clear(p, W + 0.2) || !clear(q, W + 0.2)) return;
      stand(p, q);
      put(boxG, 0x7b898f, 0, 0.3, 0, 0.1, 0.6, 0.1); put(railG, 0xd2dadd, side * -0.05, 0.6, len / 2, 1, 1, len + 0.05);
    });
    yield;
    // A sign at each place, across the road from the camera; houses behind it where the trip stops.
    rt?.names.forEach((name, i) => {
      const at = uOf(rt.at[i] ?? 0), spot = beside(at, -(W + 4.1 + apart(at))), oncoming = spot.clone().sub(curve.getTangentAt(norm(at)));
      stand(spot, oncoming);
      for (const x of [-2, 2]) put(boxG, C.steel, x, 1.7, -0.08, 0.14, 3.4, 0.14);
      const sign = new T.Group(), board = nameBoard(name);
      board.position.y = 3.2; sign.add(board); sign.position.copy(spot); sign.lookAt(oncoming); world.add(sign);
      taken.push({ x: spot.x, z: spot.z, r: 3 });
      if (urban(at) < 0.2) { village(at, -1, 16, 80); village(at, 1, 9, 80); }
    });

    // Trees, thick near the road and thinner up the slopes; tufts of grass on the verge; rocks.
    const set = (xs: number[]) => xs.map((c) => new T.Color(c)), leaves = [set(plain.leaves), set(high.leaves)], grass = [set(plain.grass), set(high.grass)], few = wideScreen.matches ? 1 : 0.55, nearby = { x: 0, z: 1 };
    yield;
    for (const kind of new Set([plain.tree, high.tree])) { treeOf(kind); yield; }
    const scatter = function* (n: number, off: () => number, put1: (g: Ground) => void, away: number, view: number, keepIf: (g: Ground) => boolean) {
      for (let k = 0; k < n; k++) {
        if (k % 25 === 24) yield;
        const p = beside(rnd(), (rnd() < 0.5 ? -1 : 1) * off());
        if (!clear(p, W + away) || !free(p, 1.2) || (view && !unseen(p, view))) continue;
        const g = ground(p.x, p.z);
        if (!keepIf(g)) continue;
        const a = rnd() * 6.3;
        nearby.x = p.x + Math.cos(a); nearby.z = p.z + Math.sin(a);
        stand(p, nearby, heightAt(p.x, p.z, g) - 0.05);
        put1(g);
      }
    };
    const tone = (c: T.Color) => c.clone().offsetHSL((rnd() - 0.5) * 0.03, 0, (rnd() - 0.5) * 0.07);
    // The mountains' kind takes over from the plains' on the way up; few of either in a city.
    const up = (g: Ground, a: number, b: number) => (rnd() < smooth(a, b, g.rise) ? 1 : 0);
    const most = Math.max(plain.trees, high.trees);
    yield* scatter(most * per * few, () => W + 6 + 84 * rnd() ** 1.4, (g) => { const s = 0.6 + rnd() * 0.75, k = up(g, 0.3, 0.7); put(treeOf(k ? high.tree : plain.tree), plantM, 0, 0, 0, s, s * (0.9 + rnd() * 0.3), s, tone(one(leaves[k]))); }, 5, 5,
      (g) => rnd() < ((plain.trees + (high.trees - plain.trees) * g.rise) / most) * (1 - 0.85 * g.town));
    yield* scatter(plain.tufts * per * few, () => W + 1.2 + 13 * rnd() ** 1.6, (g) => { const s = 0.7 + rnd() * 0.8; put(tuftG, plantM, 0, 0, 0, s, s, s, tone(one(grass[up(g, 0, 1)]))); }, 1, 0, (g) => rnd() < 1 - 1.3 * g.town);
    yield* scatter(260 * per * few, () => W + 3 + 40 * rnd(), (g) => { const s = (0.25 + rnd() ** 3 * 1.3) * (1 + g.rise); put(rockG, g.rise > 0.5 ? high.rock : plain.rock, 0, s * 0.2, 0, s * 1.3, s * 0.8, s); }, 3, 5, (g) => rnd() < (0.3 + 0.7 * g.rise) * (1 - g.town));

    for (const { g, m, at, tint } of parts.values()) {
      const mesh = new T.InstancedMesh(g, m, at.length);
      at.forEach((x, k) => mesh.setMatrixAt(k, x));
      tint.forEach((x, k) => mesh.setColorAt(k, x));
      mesh.castShadow = m !== poolM && m !== coneM && m !== paintM && m !== studM && g !== tuftG;
      mesh.receiveShadow = m !== poolM && m !== coneM;
      if (m === paintM || g === tuftG) mesh.layers.set(UNMIRRORED);
      bin.push(mesh);
      world.add(mesh);
      yield;
    }
    scene.remove(shown.world); scene.add(world);
    for (const x of shown.bin) x.dispose();
    shown = { bin, world };

    // A new road: the car goes straight to its place on it. On the first question it sets off from the start instead, so
    // the trip begins by driving out of the town it leaves.
    t = closed ? 0.02 : uOf(input.target == null || input.target < 0.3 ? IDLE : input.target);
    speed = 0; held = 0; coming = [];
    dir.copy(heading(t, 14));
  }

  // ---- The drive ----
  const garage = keep(makeGarage(glow));
  let car: Car | null = null;
  const traffic: Car[] = [], oncoming: Car[] = [];
  // What every world needs, made once: safe to give up and start again.
  function* prepare() {
    yield* surfaces.prepare();
    if (!car) { car = garage.car(input.vehicle); scene.add(car.root); yield; }
    for (const [cars, wanted] of [[traffic, TRAFFIC.cars], [oncoming, ONCOMING.cars]] as const) while (cars.length < wanted.length) {
      const [id, colour] = wanted[cars.length], c = garage.car(id, colour);
      scene.add(c.root); cars.push(c); yield;
    }
  }
  let coming: { rel: number; on: boolean }[] = []; // each oncoming car: how far ahead it was last, and whether it is shown

  // t: the car's place on the road (0–1; round the loop it keeps growing and wraps). held: seconds since the last answer.
  let t = 0, speed = 0, held = 0, hour = hourOf(input.target), dead = false, raf = 0, last = 0, clock = 0;
  let size = 1, spring = 0; // a changed vehicle drops in: its size springs back to 1
  let roll = 0, pitch = 0, brake = 0;
  const view: View = { ...SHOTS[input.shot] }, dir = new T.Vector3(0, 0, -1), aim = new T.Vector3();
  const pointer = { x: 0, y: 0, ex: 0, ey: 0 };
  const top = new T.Color(), mix = (c: T.Color, a: number, b: number, k: number) => c.set(a).lerp(top.set(b), k);

  const paintLight = () => {
    const { a, b, k } = lightAt(hour), at = (f: "power" | "fill" | "up" | "night") => a[f] + (b[f] - a[f]) * k, night = at("night");
    const u = skyM.uniforms;
    mix(u.top.value, a.top, b.top, k); mix(u.low.value, a.low, b.low, k); mix(u.glowC.value, a.sun, b.sun, k);
    fog.color.copy(u.low.value);
    mix(sun.color, a.sun, b.sun, k); sun.intensity = at("power");
    mix(fill.color, a.sky, b.sky, k); fill.intensity = at("fill") * 0.4; // the rest comes from the sky itself (surround)
    const up = (at("up") * Math.PI) / 180;
    u.sunAt.value.set(Math.sin(sunSide) * Math.cos(up), Math.sin(up), Math.cos(sunSide) * Math.cos(up));
    u.night.value = night;
    sunGlow.value.copy(sun.color).multiplyScalar(sun.intensity);
    // Brighter than white, so they glow (sceneFx).
    paneM.emissiveIntensity = night * 2.4; lampM.emissiveIntensity = night * 7; studM.emissiveIntensity = night * 2.5; coneM.uniforms.power.value = night * 0.16;
    poolM.opacity = night * 0.42; haloM.opacity = night * 0.85;
    poolM.visible = haloM.visible = coneM.visible = night > 0.02;
    beam.intensity = night * 260;
    dusk.value = night;
    for (const c of [...traffic, ...oncoming]) c.light(night, 0);
    car!.light(night, brake);
  };

  const onRoad = (c: Car, x: number, lane: number, way = 1) => {
    const p = beside(x, lane);
    c.root.position.copy(p);
    c.root.lookAt(p.addScaledVector(heading(x, 2), way));
  };

  // Everything drawn follows from t, hour and view. dt 0: at once, with no easing.
  const place = (dt: number) => {
    if (!car) return;
    const ease = (rate: number) => (dt ? 1 - Math.exp(-rate * dt) : 1);
    const shot = SHOTS[input.shot], kShot = ease(1.9);
    for (const k of Object.keys(view) as (keyof View)[]) view[k] += (shot[k] - view[k]) * kShot;
    hour += (hourOf(input.target) - hour) * ease(0.55);
    paintLight();
    onRoad(car, t, LANE);
    // Traffic keeps one speed and spacing in the other lane, coming round again once it is out of sight. On a motorway
    // more comes the other way on its own carriageway.
    const span = TRAFFIC.ahead - TRAFFIC.behind;
    const run = (cars: Car[], v: number, show: (x: number, i: number, rel: number) => boolean, set: (c: Car, x: number) => void) => cars.forEach((c, i) => {
      const rel = ((((i * span) / cars.length + (i % 2) * 17 + clock * v - t * L - TRAFFIC.behind) % span) + span) % span + TRAFFIC.behind;
      const x = t + rel / L;
      // Grows out of the distance, and shrinks into it, instead of popping up or vanishing in view.
      const near = smooth(TRAFFIC.ahead, TRAFFIC.ahead - 40, rel) * (closed ? 1 : smooth(0, 25, x * L) * smooth(0, 25, (1 - x) * L));
      c.root.visible = show(x, i, rel) && near > 0.01;
      if (c.root.visible) { set(c, x); c.root.scale.setScalar(near); }
      for (const w of c.wheels) w.rotation.z -= (Math.abs(v) * dt) / c.r;
    });
    run(traffic, TRAFFIC.speed, () => true, (c, x) => onRoad(c, x, -LANE));
    // Whether one comes at all is settled while it is far off: only if it will meet us on a motorway. From then on it
    // stays until it is behind us, also where the carriageways join, so none vanishes in front of the visitor.
    const ours = closed ? CRUISE : Math.max(Math.abs(speed), CREEP.speed), twin = (x: number) => apart(x) > TWIN - 0.1;
    const their = (x: number) => beside(x, -apart(x) - LANE);
    run(oncoming, -ONCOMING.speed, (_, i, rel) => {
      const was = coming[i];
      if (!dt || !was || Math.abs(rel - was.rel) > span / 2) {
        const meet = t + (Math.max(0, rel) * ours) / (ours + ONCOMING.speed) / L;
        coming[i] = { rel, on: twin(meet) && twin(meet + 40 / L) };
      } else was.rel = rel;
      return coming[i].on;
    }, (c, x) => { c.root.position.copy(their(x)); c.root.lookAt(their(x - 2 / L)); });

    dir.lerp(heading(t, 14), ease(2.6)).normalize();
    pointer.ex += (pointer.x - pointer.ex) * ease(2); pointer.ey += (pointer.y - pointer.ey) * ease(2);
    // Faster: the camera falls back a little and its view widens. A slow drift keeps a still car alive.
    const rush = Math.abs(speed) / TOP_SPEED, narrow = wideScreen.matches ? 1 : 0.6;
    const v = { ...view, back: view.back * (wideScreen.matches ? 1 : 1.2) + rush * 2.6, side: view.side * narrow + (dt ? Math.sin(clock * 0.22) * 0.9 : 0) + pointer.ex * 1.1, up: view.up + pointer.ey * 0.5 };
    cam.position.copy(camAt(t, dir, v));
    aim.copy(car.root.position).addScaledVector(dir, view.ahead).setY(view.eye * (wideScreen.matches ? 1 : 1.3));
    cam.lookAt(aim);
    cam.fov = view.fov + rush * 9;
    cam.updateProjectionMatrix();

    dome.position.copy(cam.position);
    sun.target.position.copy(car.root.position).addScaledVector(dir, 22);
    sun.position.copy(sun.target.position).addScaledVector(skyM.uniforms.sunAt.value, 150);
    beam.position.copy(car.root.position).setY(0.9);
    beam.target.position.copy(car.root.position).addScaledVector(dir, 20).setY(0.4);
  };
  const render = () => {
    surround();
    const { a, b, k } = lightAt(hour), u = skyM.uniforms;
    fx.render({ sunAt: u.sunAt.value, low: u.low.value, night: u.night.value, warm: 1 - smooth(14, 36, a.up + (b.up - a.up) * k), time: clock });
  };

  // Too slow for this device: first fewer pixels, then no reflections or light in the air, then no shadows.
  // A phone starts without those, and gets them once it has shown it can keep up.
  let frames = 0, spent = 0, level = 0, waiting = !wideScreen.matches;
  if (waiting) fx.detail(false);
  const watchSpeed = (dt: number) => {
    if (dt > 0.25 || level > 2) return; // a hidden tab, not a slow frame
    spent += dt;
    if (++frames < 90 && spent < 3) return;
    if (spent / frames > 1 / 36) { level++; if (level === 1) resize(); else if (level === 2) fx.detail(false); else sun.castShadow = false; }
    else if (waiting && !level) fx.detail(true);
    waiting = false;
    frames = spent = 0;
  };

  const loop = (now: number) => {
    if (!car) return;
    const raw = (now - last) / 1000, dt = Math.min(0.05, Math.max(0.001, raw)), before = t, was = speed;
    last = now; clock += dt; held += dt;
    watchSpeed(raw);
    if (closed) { speed += (CRUISE - speed) * Math.min(1, dt); t += (speed * dt) / L; }
    else {
      const rest = input.target == null || input.target >= 0.9 ? 0 : Math.min(held * CREEP.speed, CREEP.max * ROUTE_LEN) / L;
      const d = drive(t * L, speed, (uOf(input.target ?? IDLE) + rest) * L, dt);
      t = d.at / L; speed = d.v;
    }
    for (const w of car.wheels) w.rotation.z -= ((t - before) * L) / car.r;
    // The body leans out of bends, dips under braking and floats a little at speed.
    const turn = heading(t + 4 / L, 3).cross(heading(t - 4 / L, 3)).y, pull = (speed - was) / dt;
    roll += (T.MathUtils.clamp(turn * speed * 0.012, -0.06, 0.06) - roll) * Math.min(1, dt * 5);
    pitch += (T.MathUtils.clamp(-pull * 0.0025, -0.035, 0.035) - pitch) * Math.min(1, dt * 6);
    brake += ((pull * Math.sign(speed || 1) < -4 ? 1 : 0) - brake) * Math.min(1, dt * 10);
    spring += ((1 - size) * 190 - spring * 13) * dt; size += spring * dt;
    car.lean.rotation.set(pitch, 0, roll);
    car.lean.position.y = Math.sin(clock * 9) * 0.006 * Math.min(1, Math.abs(speed) / 8);
    car.root.scale.setScalar(size);
    wind.value = skyM.uniforms.time.value = clock;
    place(dt);
    // Arms lift just before anything on the road reaches a gate and drop once it has passed.
    const near = [t, ...traffic.filter((c) => c.root.visible).map((c) => c.root)];
    for (const g of gates) {
      const at = curve.getPointAt(g.t), busy = near.some((x) => {
        if (typeof x !== "number") return x.position.distanceToSquared(at) < 170;
        const ahead = (closed ? frac(g.t - frac(x) + 0.5) - 0.5 : g.t - x) * L;
        return ahead < 20 && ahead > -6;
      });
      g.open += ((busy ? 1 : 0) - g.open) * Math.min(1, dt * 5);
      g.arm.rotation.z = -g.open * 1.4;
      g.lamp.color.set(C.red).lerp(top.set(0x35d07f), g.open);
    }
    render();
    raf = requestAnimationFrame(loop);
  };

  const still = () => {
    if (!car) return;
    size = 1; car.root.scale.setScalar(1);
    if (!closed) t = uOf(input.target ?? IDLE);
    dir.copy(heading(t, 14));
    place(0);
    for (const g of gates) { const ahead = (g.t - t) * L; g.arm.rotation.z = Math.abs(ahead) < 20 ? -1.4 : 0; }
    render();
  };
  const kick = () => {
    cancelAnimationFrame(raf);
    if (building) return; // it starts the drive when it is done
    if (mq.matches) { still(); return; }
    last = performance.now();
    raf = requestAnimationFrame(loop);
  };

  function resize() {
    const el = cv.parentElement!, w = el.clientWidth || 1, h = el.clientHeight || 1;
    // Every effect costs by the pixel: a very large window is drawn a little coarser instead of slower.
    R.setPixelRatio(Math.min(level ? 1 : Math.min(window.devicePixelRatio || 1, 1.5), Math.max(0.7, Math.sqrt(MAX_PIXELS / (w * h)))));
    R.setSize(w, h, false);
    fx.resize(cv.width, cv.height);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
  }
  // Drawn again at once: resizing clears the canvas, and waiting for the next frame would show it blank.
  const ro = new ResizeObserver(() => { resize(); if (building) { if (shown.bin.length) render(); } else if (mq.matches) still(); else render(); });
  const onPointer = (e: PointerEvent) => { if (e.pointerType === "mouse") { pointer.x = (e.clientX / innerWidth) * 2 - 1; pointer.y = (e.clientY / innerHeight) * 2 - 1; } };

  // Builds the world for the current input in short slices, then starts the drive. A newer call takes over from this one.
  let built = () => {}, failed: (e: unknown) => void = () => {};
  const ready = new Promise<void>((yes, no) => { built = yes; failed = no; });
  let building = 0, calls = 0, opening = true, compiling: Promise<unknown> = Promise.resolve();
  const build = async () => {
    const mine = building = ++calls, stale = () => dead || mine !== calls;
    cancelAnimationFrame(raf);
    await compiling; // it still holds the last world's materials
    for (const work of [prepare(), buildWorld()]) {
      for (let done = false; !done;) {
        if (stale()) return;
        const until = performance.now() + SLICE;
        while (!done && performance.now() < until) done = !!work.next().done;
        if (!done) await turn();
      }
    }
    if (opening) place(0); // later worlds: the camera eases over from where it is
    surround();
    await turn();
    if (stale()) return;
    compiling = fx.compile().catch(() => {}); // not made in the background: then with the first frame
    await compiling;
    if (stale()) return;
    building = 0; opening = false;
    kick();
    built();
  };
  const start = () => { build().catch((e) => { failed(e); console.warn("3D road not built", e); }); };

  resize();
  ro.observe(cv.parentElement!);
  mq.addEventListener("change", kick);
  window.addEventListener("pointermove", onPointer, { passive: true });
  start();

  return {
    ready, // the first world is built
    update(next: SceneInput) {
      const before = input;
      input = next;
      if (car && next.vehicle !== before.vehicle) {
        car.dispose();
        car = garage.car(next.vehicle);
        scene.add(car.root);
        size = 0.72; spring = 0;
      }
      if (next.target !== before.target) held = 0;
      if (worldOf(next) !== worldOf(before)) start();
      else if (mq.matches && !building) still();
    },
    dispose() {
      dead = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      mq.removeEventListener("change", kick);
      window.removeEventListener("pointermove", onPointer);
      // Shaders still being made would fail without their materials: let them finish first.
      void compiling.then(() => {
        car?.dispose();
        for (const c of [...traffic, ...oncoming]) c.dispose();
        for (const x of [...new Set([...bin, ...shown.bin]), ...forever]) x.dispose();
        sky?.of.dispose(); sun.dispose(); beam.dispose();
        R.dispose();
      });
    },
  };
}
