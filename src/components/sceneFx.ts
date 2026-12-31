// How a frame of the 3D road is made: the road's mirrored picture, the scene in high dynamic range, light in the air
// (sunbeams between the trees, ground mist, headlight beams), a glow round whatever is brighter than white, and last
// the colour grade. A slow device gets fewer of these (detail).
import * as T from "three";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import type { Mirror } from "./sceneSurface";

const QUAD = "varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0., 1.); }";
// Things only the main camera draws: what lies flat on the ground, and grass too small to see in a puddle.
export const UNMIRRORED = 1;

export function makeFx(R: T.WebGLRenderer, scene: T.Scene, cam: T.PerspectiveCamera, sun: T.DirectionalLight, beam: T.SpotLight) {
  const half = { type: T.HalfFloatType } as const;
  const hdr = new T.WebGLRenderTarget(1, 1, { ...half, samples: 4, depthTexture: new T.DepthTexture(1, 1) });
  const mirrored = new T.WebGLRenderTarget(1, 1, { ...half, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
  const air = new T.WebGLRenderTarget(1, 1, { ...half, depthBuffer: false }), sum = new T.WebGLRenderTarget(1, 1, { ...half, depthBuffer: false });
  const bloom = new UnrealBloomPass(new T.Vector2(1, 1), 0.4, 0.65, 1.35);
  (bloom.highPassUniforms as Record<string, T.IUniform>).smoothWidth.value = 0.8; // no hard edge where a surface starts to glow
  const mirror: Mirror = { mirrorMap: { value: mirrored.texture }, screen: { value: new T.Vector2(1, 1) }, wet: { value: 1 } };
  cam.layers.enable(UNMIRRORED);
  R.shadowMap.autoUpdate = false; // drawn once a frame, by whichever camera comes first

  // Walks from the eye to what each pixel shows, adding up the sunlight that reaches the air on the way.
  const airM = new T.ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader: QUAD,
    uniforms: {
      depth: { value: hdr.depthTexture }, shade: { value: null as T.Texture | null }, shadeM: { value: sun.shadow.matrix }, unproject: { value: new T.Matrix4() },
      eye: { value: cam.position }, sunAt: { value: new T.Vector3() }, sunC: { value: new T.Color() }, mistC: { value: new T.Color() },
      lampAt: { value: beam.position }, lampTo: { value: new T.Vector3() }, night: { value: 0 }, time: { value: 0 },
    },
    fragmentShader: `
      #include <common>
      #include <packing>
      varying vec2 at; uniform sampler2D depth, shade; uniform mat4 shadeM, unproject; uniform vec3 eye, sunAt, sunC, mistC, lampAt, lampTo; uniform float night, time;
      float h(vec3 p){ p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
        return mix(mix(mix(h(i), h(i+vec3(1,0,0)), f.x), mix(h(i+vec3(0,1,0)), h(i+vec3(1,1,0)), f.x), f.y), mix(mix(h(i+vec3(0,0,1)), h(i+vec3(1,0,1)), f.x), mix(h(i+vec3(0,1,1)), h(i+vec3(1,1,1)), f.x), f.y), f.z); }
      void main(){
        vec4 w = unproject * vec4(vec3(at, texture2D(depth, at).r) * 2. - 1., 1.);
        vec3 way = w.xyz / w.w - eye; float far = min(length(way), 130.); way = normalize(way);
        const int STEPS = 14; float ds = far / float(STEPS);
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        float c = dot(way, sunAt), phase = .05 + .75 * pow(max(c, 0.), 4.) + 1.6 * pow(max(c, 0.), 40.);
        vec3 light = vec3(0.); float clear = 1.;
        for (int i = 0; i < STEPS; i++) {
          vec3 p = eye + way * ds * (float(i) + jitter);
          float mist = exp(-max(p.y, 0.) * .3) * (.3 + 1.1 * n(p * vec3(.07, .16, .07) + vec3(time * .12, 0., time * .05)));
          float thick = .0008 + .0042 * mist;
          vec3 s = (shadeM * vec4(p, 1.)).xyz;
          bool inside = all(greaterThan(s, vec3(0.))) && all(lessThan(s, vec3(1.)));
          float lit = inside ? step(s.z - .001, unpackRGBAToDepth(texture2D(shade, s.xy))) : 1.;
          vec3 glow = sunC * phase * lit + mistC * .2;
          vec3 v = p - lampAt; float l = length(v);
          glow += vec3(1., .86, .6) * night * smoothstep(.87, .985, dot(v / max(l, .01), lampTo)) * 26. / (3. + l * l * .16);
          light += glow * thick * ds * clear;
          clear *= exp(-thick * ds);
        }
        gl_FragColor = vec4(light, clear);
      }`,
  });
  const sumM = new T.ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader: QUAD,
    uniforms: { picture: { value: hdr.texture }, air: { value: air.texture }, dot1: { value: new T.Vector2() }, on: { value: 1 } },
    fragmentShader: `varying vec2 at; uniform sampler2D picture, air; uniform vec2 dot1; uniform float on;
      void main(){
        vec3 c = clamp(texture2D(picture, at).rgb, 0., 40.);
        vec4 a = vec4(0.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) a += texture2D(air, at + vec2(x, y) * dot1 * 1.3) / 9.;
        gl_FragColor = vec4(mix(c, c * a.a + a.rgb, on), 1.);
      }`,
  });
  // The grade: cool shadows and warm highlights, a little contrast and colour, darker corners, and a grain too fine to
  // notice that keeps the evening sky from showing bands.
  const gradeM = new T.ShaderMaterial({
    depthTest: false, depthWrite: false, vertexShader: QUAD,
    uniforms: { picture: { value: sum.texture }, night: { value: 0 }, warm: { value: 0 }, time: { value: 0 } },
    fragmentShader: `varying vec2 at; uniform sampler2D picture; uniform float night, warm, time;
      void main(){
        gl_FragColor = vec4(texture2D(picture, at).rgb, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        vec3 c = clamp(gl_FragColor.rgb, 0., 1.); float l = dot(c, vec3(.2126, .7152, .0722));
        c += mix(vec3(-.012, .008, .028), vec3(-.02, .004, .04), night) * (1. - smoothstep(0., .5, l));
        c *= mix(vec3(1.), vec3(1.05, 1., .93), smoothstep(.35, .95, l) * (.45 + .55 * warm));
        c = mix(c, c * c * (3. - 2. * c), .28);
        c = mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, 1.12);
        vec2 e = at - .5; c *= 1. - dot(e, e) * mix(.22, .42, night);
        c += (fract(sin(dot(gl_FragCoord.xy + fract(time) * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5) * .014;
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  const quad = new FullScreenQuad(), quadG = new T.PlaneGeometry();
  const paint = (m: T.Material, to: T.WebGLRenderTarget | null) => { quad.material = m; R.setRenderTarget(to); quad.render(R); };

  // The camera as the road sees it: under the ground, the same distance down. Its picture comes out upside down.
  // Its near plane is tilted to lie on the road, so nothing below the ground gets in (Lengyel's oblique clipping).
  const under = new T.PerspectiveCamera(), flip = new T.Matrix4().makeScale(1, -1, 1), plane = new T.Plane(), cut = new T.Vector4(), q = new T.Vector4();
  under.matrixAutoUpdate = under.matrixWorldAutoUpdate = false;
  const drawMirror = () => {
    under.matrixWorld.copy(flip).multiply(cam.matrixWorld).multiply(flip);
    under.matrixWorldInverse.copy(under.matrixWorld).invert();
    const p = under.projectionMatrix.copy(cam.projectionMatrix).elements;
    plane.setComponents(0, 1, 0, 0).applyMatrix4(under.matrixWorldInverse);
    cut.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    q.set((Math.sign(cut.x) + p[8]) / p[0], (Math.sign(cut.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    cut.multiplyScalar(2 / cut.dot(q));
    p[2] = cut.x; p[6] = cut.y; p[10] = cut.z + 1; p[14] = cut.w;
    under.projectionMatrixInverse.copy(under.projectionMatrix).invert();
    R.setRenderTarget(mirrored);
    R.render(scene, under);
  };

  let rich = true;
  return {
    mirror,
    // false: no reflections and no light in the air, for a slow device.
    // Has the browser make every shader in the background. Until it is done, drawing would stop the page to wait for them.
    // Each is made for where it will be drawn: into a picture, or (the grade) onto the screen.
    async compile() {
      const quads = (...ms: T.Material[]) => new T.Scene().add(...ms.map((m) => new T.Mesh(quadG, m)));
      R.setRenderTarget(hdr);
      const work = [R.compileAsync(scene, cam), R.compileAsync(quads(airM, sumM, bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, bloom.blendMaterial), cam)];
      R.setRenderTarget(null);
      work.push(R.compileAsync(quads(gradeM), cam));
      await Promise.all(work);
    },
    detail(on: boolean) { rich = on; mirror.wet.value = sumM.uniforms.on.value = on ? 1 : 0; },
    // In real pixels.
    resize(w: number, h: number) {
      const w2 = Math.ceil(w / 2), h2 = Math.ceil(h / 2);
      hdr.setSize(w, h); sum.setSize(w, h); air.setSize(w2, h2); mirrored.setSize(w2, h2); bloom.setSize(w2, h2);
      mirror.screen.value.set(w, h); sumM.uniforms.dot1.value.set(1 / w2, 1 / h2);
    },
    // sunAt: the way to the sun. low: the sky's colour at the horizon. warm: how golden the light is (0–1).
    render(light: { sunAt: T.Vector3; low: T.Color; night: number; warm: number; time: number }) {
      cam.updateMatrixWorld();
      R.shadowMap.needsUpdate = true;
      if (rich) drawMirror();
      R.setRenderTarget(hdr);
      R.render(scene, cam);
      const shade = sun.castShadow && sun.shadow.map;
      sumM.uniforms.on.value = rich && shade ? 1 : 0;
      if (rich && shade) {
        const u = airM.uniforms;
        u.shade.value = shade.texture;
        u.unproject.value.copy(cam.matrixWorld).multiply(cam.projectionMatrixInverse);
        u.sunAt.value.copy(light.sunAt); u.sunC.value.copy(sun.color).multiplyScalar(sun.intensity); u.mistC.value.copy(light.low);
        u.lampTo.value.copy(beam.target.position).sub(beam.position).normalize();
        u.night.value = light.night; u.time.value = light.time;
        paint(airM, air);
      }
      paint(sumM, sum);
      bloom.strength = 0.22 + 0.4 * light.night;
      bloom.render(R, sum, sum, 0, false);
      Object.assign(gradeM.uniforms.night, { value: light.night }); gradeM.uniforms.warm.value = light.warm; gradeM.uniforms.time.value = light.time;
      paint(gradeM, null);
    },
    dispose() { hdr.depthTexture?.dispose(); for (const x of [hdr, mirrored, air, sum, bloom, airM, sumM, gradeM, quad, quadG]) x.dispose(); },
  };
}
