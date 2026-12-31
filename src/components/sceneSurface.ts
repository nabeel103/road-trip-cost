// What the 3D road's things are made of: physically based materials, with their relief (bumps, stains, roughness)
// painted here in code, so there are no pictures to download. Relief is laid on by place in the world, not by each
// shape's own coordinates: a stretched box and a hill get the same size of grain.
import * as T from "three";
import { cell, smooth } from "./land";

// Smooth random heights that repeat every n cells, so the picture tiles.
const tiled = (u: number, v: number, n: number, salt: number) => {
  const x = u * n, y = v * n, ix = Math.floor(x), iy = Math.floor(y), a = smooth(0, 1, x - ix), b = smooth(0, 1, y - iy);
  const at = (i: number, j: number) => cell(((ix + i) % n) + salt * 101, ((iy + j) % n) + salt * 57);
  return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
};
const mixOf = (u: number, v: number, parts: [number, number][]) => parts.reduce((sum, [n, k], i) => sum + tiled(u, v, n, i + 1) * k, 0);
// Each kind: [cells across, share] from coarse to fine. The shares add up to 1.
const KINDS = {
  asphalt: [[24, 0.15], [64, 0.35], [128, 0.5]],
  earth: [[8, 0.35], [20, 0.3], [48, 0.2], [110, 0.15]],
  plaster: [[6, 0.45], [30, 0.25], [90, 0.3]],
  leaves: [[14, 0.3], [34, 0.45], [70, 0.25]],
} satisfies Record<string, [number, number][]>;

const KIND_NAMES = Object.keys(KINDS) as (keyof typeof KINDS)[];

// Paints them all. Red and green: the slope each way; blue: the height; alpha: broad stains, the same in every one.
// N: pixels across. Stops after every few rows (yield), so the page can answer in between.
function* reliefMaps(N: number): Generator<void, Record<keyof typeof KINDS, T.DataTexture>> {
  const byte = (x: number) => Math.min(255, Math.max(0, Math.round(x * 255))), stain = new Uint8Array(N * N);
  for (let y = 0; y < N; y++) { for (let x = 0; x < N; x++) stain[y * N + x] = byte(mixOf(x / N, y / N, [[4, 0.5], [9, 0.28], [21, 0.14], [50, 0.08]])); if (y % 4 === 3) yield; }
  const maps = {} as Record<keyof typeof KINDS, T.DataTexture>;
  for (const kind of KIND_NAMES) {
    const h = new Float32Array(N * N), px = new Uint8Array(N * N * 4), steep = (1.2 * N) / 256;
    for (let y = 0; y < N; y++) { for (let x = 0; x < N; x++) h[y * N + x] = mixOf(x / N, y / N, KINDS[kind]); if (y % 4 === 3) yield; }
    const at = (x: number, y: number) => h[((y + N) % N) * N + ((x + N) % N)];
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) { const i = y * N + x, k = i * 4; px[k] = byte(0.5 + (at(x + 1, y) - at(x - 1, y)) * steep); px[k + 1] = byte(0.5 + (at(x, y + 1) - at(x, y - 1)) * steep); px[k + 2] = byte(h[i]); px[k + 3] = stain[i]; }
      if (y % 16 === 15) yield;
    }
    const t = new T.DataTexture(px, N, N);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    maps[kind] = t;
  }
  return maps;
}

type Shader = T.WebGLProgramParametersWithUniforms;
// Changes a material's shader on top of any change made before. key: names the change; materials whose changes have the
// same names share one program, so everything that differs between two of them must be a uniform or in the key.
export function patch<M extends T.Material>(m: M, key: string, change: (s: Shader) => void): M {
  const before = m.onBeforeCompile.bind(m), had = Object.hasOwn(m, "customProgramCacheKey") ? m.customProgramCacheKey() : "";
  m.onBeforeCompile = (s, r) => { before(s, r); change(s); };
  m.customProgramCacheKey = () => `${had}|${key}`;
  return m;
}
const after = (code: string, chunk: string, add: string) => code.replace(`#include <${chunk}>`, `#include <${chunk}>\n${add}`);

// size: metres across one tile. bump: how deep it looks. tone: how much height changes the colour. rough: and the roughness.
type Relief = { size: number; bump: number; tone: number; rough: number };
// prepare must have finished before anything made of these is drawn. N: pixels across each texture.
export function makeSurfaces(N: number) {
  const maps = Object.fromEntries(KIND_NAMES.map((k) => [k, { value: null }])) as Record<keyof typeof KINDS, { value: T.DataTexture | null }>;
  function* prepare() {
    if (maps.asphalt.value) return;
    const done = yield* reliefMaps(N);
    for (const k of KIND_NAMES) maps[k].value = done[k];
  }

  const relief = <M extends T.MeshStandardMaterial>(m: M, kind: keyof typeof KINDS, { size, bump, tone, rough }: Relief) => patch(m, "relief", (s) => {
    s.uniforms.relief = maps[kind];
    s.uniforms.reliefK = { value: new T.Vector4(1 / size, bump, tone, rough) };
    s.vertexShader = "varying vec3 vAt, vUp;\n" + after(s.vertexShader, "fog_vertex", `
      vec4 atW = vec4(transformed, 1.); vec3 upW = objectNormal;
      #ifdef USE_INSTANCING
      atW = instanceMatrix * atW;
      upW = mat3(instanceMatrix) * (upW / vec3(dot(instanceMatrix[0], instanceMatrix[0]), dot(instanceMatrix[1], instanceMatrix[1]), dot(instanceMatrix[2], instanceMatrix[2])));
      #endif
      vAt = (modelMatrix * atW).xyz; vUp = mat3(modelMatrix) * upW;`);
    let f = "varying vec3 vAt, vUp; uniform sampler2D relief; uniform vec4 reliefK; vec4 grain; vec3 tilt;\n" + s.fragmentShader;
    // Seen from three sides, mixed by which way the surface faces.
    f = after(f, "color_fragment", `
      vec3 side = pow(abs(normalize(vUp)), vec3(4.)); side /= side.x + side.y + side.z;
      vec3 p3 = vAt * reliefK.x;
      vec4 gx = texture2D(relief, p3.zy), gy = mix(texture2D(relief, p3.xz), texture2D(relief, mat2(.29, .21, -.21, .29) * p3.xz), .5), // two sizes, so the tiles do not show
        gz = texture2D(relief, p3.xy);
      grain = gx * side.x + gy * side.y + gz * side.z;
      tilt = (vec3(0., gx.g - .5, gx.r - .5) * side.x + vec3(gy.r - .5, 0., gy.g - .5) * side.y + vec3(gz.r - .5, gz.g - .5, 0.) * side.z) * reliefK.y;
      diffuseColor.rgb *= 1. + (grain.b - .5) * reliefK.z + (texture2D(relief, p3.xz * .13 + p3.y * .1).a - .5) * reliefK.z * .8;`);
    f = after(f, "roughnessmap_fragment", "roughnessFactor = clamp(roughnessFactor + (grain.b - .5) * reliefK.w, .05, 1.);");
    s.fragmentShader = after(f, "normal_fragment_maps", "normal = normalize(normal - mat3(viewMatrix) * tilt);");
  });

  return { relief, prepare, dispose: () => { for (const t of Object.values(maps)) t.value?.dispose(); } };
}

// What the road mirrors: the picture (sceneFx draws it), the size of the screen it is laid over, and how wet the road is.
export type Mirror = { mirrorMap: { value: T.Texture | null }; screen: { value: T.Vector2 }; wet: { value: number } };
// The road's asphalt: darker, smoother wheel tracks, mended cracks, and a rare small puddle. All of it lies at one
// height, so one mirrored picture fits everywhere. Needs the "lane" attribute (metres across, metres along) and relief.
export const asphalt = (m: T.MeshStandardMaterial, mirror: Mirror) => patch(m, "asphalt", (s) => {
  Object.assign(s.uniforms, mirror);
  s.vertexShader = "attribute vec2 lane; varying vec2 vLane;\n" + after(s.vertexShader, "begin_vertex", "vLane = lane;");
  let f = "varying vec2 vLane; uniform sampler2D mirrorMap; uniform vec2 screen; uniform float wet; float puddle, track;\n" + s.fragmentShader;
  f = after(f, "color_fragment", `
    float stainA = texture2D(relief, vAt.xz / 37.).a, stainB = texture2D(relief, vAt.zx / 11. + .37).a;
    track = smoothstep(.5, .1, abs(abs(abs(vLane.x) - 1.75) - .74));
    float crack = smoothstep(.014, .002, abs(texture2D(relief, vLane * vec2(.045, .006)).a - .5)) // long, along the road
       * smoothstep(.52, .6, stainA) * clamp(1.4 - fwidth(vAt.x + vAt.z) * 12., 0., 1.);
    puddle = smoothstep(.66, .73, stainA * .6 + stainB * .4 + track * .035 + smoothstep(2.2, 3.4, abs(vLane.x)) * .03) * wet;
    diffuseColor.rgb *= (1. - .13 * track) * (.86 + .28 * stainB) * (1. - .55 * crack);
    diffuseColor.rgb *= 1. - .5 * puddle;`);
  f = after(f, "roughnessmap_fragment", "roughnessFactor = mix(roughnessFactor - .1 * track, .08, puddle);");
  f = f.replace("#include <normal_fragment_maps>", "tilt *= 1. - .97 * puddle;\n#include <normal_fragment_maps>");
  s.fragmentShader = f.replace("#include <opaque_fragment>", `
    float facing = clamp(dot(normalize(vViewPosition), normalize(mat3(viewMatrix) * vec3(0., 1., 0.))), 0., 1.);
    float sheen = (.03 + .97 * pow(1. - facing, 5.)) * mix(.07 * wet, .8, puddle);
    // The mirrored picture is upside down. Off the puddles the wet grain smears it, most of all up and down.
    vec2 on = gl_FragCoord.xy / screen; on.y = 1. - on.y; on += tilt.xz * .05;
    vec3 seen = vec3(0.); float lod = mix(3.2, .6, puddle), smear = mix(.03, .002, puddle);
    for (int i = -2; i <= 2; i++) seen += min(textureLod(mirrorMap, on + vec2(0., float(i) * smear), lod).rgb, vec3(12.)) * .2;
    outgoingLight = mix(outgoingLight, seen, sheen);
    #include <opaque_fragment>`);
});
