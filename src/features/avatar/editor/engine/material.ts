// How a surface looks. Roblox lights its avatar pictures in the colours of the screen (sRGB), with one light from behind and above and a weak one from the other
// side; the numbers were fitted to its own picture of an R6 body, where they are right to about one step in 255.
import { DoubleSide, FrontSide, Matrix3, ShaderMaterial, type Texture, Vector3, Vector4 } from "three";
import type { Surface } from "./kinds";
import type { V3 } from "./math";

/** Where the lights come from, how strong they are, and the light from everywhere. */
export const LIGHT = { from: [-0.5094, 0.8045, 0.3054] as V3, sun: 0.663, moon: 0.316, all: 0.516, gleam: 0.052, tight: 9.5 };
/** In Roblox's headshots everything is brighter, and the weak light comes from the front (fitted on a bare grey head, right to about 2 steps in 255). */
export const HEADSHOT = { fill: [-0.249, 0.028, -0.968] as V3, sun: 0.774, moon: 0.194, all: 0.698 };
/** How many lamps of worn items light the figure at once. */
export const LAMPS = 4;
/** Shared by every surface of the figure: a change of light is one write. */
export type Lights = { sunFrom: { value: Vector3 }; moonFrom: { value: Vector3 }; sun: { value: Vector3 }; moon: { value: Vector3 }; all: { value: Vector3 }; toView: { value: Matrix3 }; /** lamps of worn items, seen from the camera: place and range, colour, way and cone */ lampAt: { value: Vector4[] }; lampTone: { value: Vector3[] }; lampWay: { value: Vector4[] }; lamps: { value: number }; /** 1: draw what shines and nothing else */ only: { value: number } };
export const makeLights = (): Lights => ({ sunFrom: { value: new Vector3(...LIGHT.from) }, moonFrom: { value: new Vector3(...LIGHT.from).negate() }, sun: { value: new Vector3().setScalar(LIGHT.sun) }, moon: { value: new Vector3().setScalar(LIGHT.moon) }, all: { value: new Vector3().setScalar(LIGHT.all) }, toView: { value: new Matrix3() }, only: { value: 0 }, lamps: { value: 0 }, lampAt: { value: Array.from({ length: LAMPS }, () => new Vector4()) }, lampTone: { value: Array.from({ length: LAMPS }, () => new Vector3()) }, lampWay: { value: Array.from({ length: LAMPS }, () => new Vector4()) } });

const VERTEX = `
#include <common>
#include <skinning_pars_vertex>
varying vec2 vUv; varying vec3 vNor; varying vec3 vEye;
#ifdef BODY
attribute float area; uniform vec3 tones[6];
#endif
#ifdef COL
attribute vec4 col; varying vec4 vCol;
#endif
#ifdef BUMP
attribute vec4 tan4; varying vec4 vTan;
#endif
varying vec3 vTone; uniform vec3 tone;
void main() {
  vUv = uv; vTone = tone;
#ifdef BODY
  vTone = tones[int(area + .5)];
#endif
#ifdef COL
  vCol = col;
#endif
#include <beginnormal_vertex>
#include <skinbase_vertex>
#include <skinnormal_vertex>
  vNor = normalMatrix * objectNormal;
#ifdef BUMP
  vec4 t = vec4(tan4.xyz, 0.);
#ifdef USE_SKINNING
  t = bindMatrixInverse * skinMatrix * t;
#endif
  vTan = vec4((modelViewMatrix * vec4(t.xyz, 0.)).xyz, tan4.w);
#endif
#include <begin_vertex>
#include <skinning_vertex>
  vec4 at = modelViewMatrix * vec4(transformed, 1.); vEye = -at.xyz; gl_Position = projectionMatrix * at;
}`;
const FRAGMENT = `
#include <common>
uniform vec4 lampAt[LAMPS], lampWay[LAMPS]; uniform vec3 lampTone[LAMPS]; uniform int lamps; uniform float only;
uniform vec3 sunFrom, moonFrom, sun, moon, all, by; uniform mat3 toView; uniform float alpha, shine;
varying vec2 vUv; varying vec3 vNor; varying vec3 vEye; varying vec3 vTone;
#ifdef MAP
uniform sampler2D map;
#endif
#ifdef COL
varying vec4 vCol;
#endif
#ifdef BUMP
uniform sampler2D normalMap; varying vec4 vTan;
#endif
#ifdef PBR
uniform sampler2D roughMap, metalMap; uniform bvec2 has;
#endif
#ifdef GLOW
uniform sampler2D glowMap; uniform vec3 glow;
#endif
void main() {
  vec3 base = vTone; float a = alpha;
#ifdef MAP
  vec4 t = texture2D(map, vUv);
#if MODE == 0
  base = t.rgb * by + vTone * (1. - t.a);
#elif MODE == 1
  if (t.a < .1) discard; base = t.rgb / t.a * by; a *= t.a;
#elif MODE == 2
  base = t.rgb * by;
#else
  base = t.rgb * mix(vec3(1.), vTone, t.a);
#endif
#endif
#ifdef COL
  base *= vCol.rgb;
#endif
#ifdef NEON
  gl_FragColor = vec4(base, a); return;
#endif
  if (only > .5) {
#ifdef GLOW
    gl_FragColor = vec4(min(pow(pow(base, vec3(2.2)) * texture2D(glowMap, vUv).r * glow, vec3(1. / 2.2)), 1.), a); return;
#endif
    gl_FragColor = vec4(0., 0., 0., a); return;
  }
  vec3 n = normalize(vNor); if (!gl_FrontFacing) n = -n;
#ifdef BUMP
  vec3 m = texture2D(normalMap, vUv).xyz * 2. - 1.; vec3 u = normalize(vTan.xyz - n * dot(n, vTan.xyz)); n = normalize(m.x * u + m.y * cross(n, u) * vTan.w + m.z * n);
#endif
  vec3 s = toView * sunFrom, w = toView * moonFrom, e = normalize(vEye); float d = dot(n, s);
  vec3 light = all + sun * max(d, 0.) + moon * max(dot(n, w), 0.);
  for (int i = 0; i < LAMPS; i++) {
    if (i >= lamps) break; vec3 g = lampAt[i].xyz + vEye; float far = length(g); g /= max(far, .01);
    light += lampTone[i] * pow(max(1. - far / lampAt[i].w, 0.), 2.) * max(dot(n, g), 0.) * smoothstep(lampWay[i].w - .05, lampWay[i].w + .05, dot(-g, lampWay[i].xyz));
  }
  float h = d > 0. ? max(dot(n, normalize(s + e)), 0.) : 0.;
#ifdef PBR
  float r = has.x ? max(texture2D(roughMap, vUv).r, .4) : .65, p = 2. / (r * r * r * r) - 2.; // the plain surface below is about .65
  vec3 c = base * light + sun * GLEAM * (p + 2.) / 11.5 * pow(h, p) * mix(vec3(1.), base * 2.5, has.y ? texture2D(metalMap, vUv).r : 0.);
#else
  vec3 c = base * light + sun * GLEAM * pow(h, TIGHT);
#endif
#ifdef GLOW
  c = pow(pow(max(c, 0.), vec3(2.2)) + pow(base, vec3(2.2)) * texture2D(glowMap, vUv).r * glow, vec3(1. / 2.2)); // it shines in its own colour
#endif
  gl_FragColor = vec4(c, a);
}`;
const MODES = { over: 0, holes: 1, opaque: 2, tint: 3 };
/** `image` gives the texture of a key, or null when it could not be had. */
export function material(s: Surface, image: (key: string | null) => Texture | null, lights: Lights, tones: { value: Vector3[] }, has: { col: boolean; tan: boolean }): ShaderMaterial {
  const map = image(s.map), normal = has.tan ? image(s.normal) : null, mask = s.glow && image(s.glow.mask), rough = image(s.rough), metal = image(s.metal), clear = s.alpha < 1;
  const m = new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, side: s.double ? DoubleSide : FrontSide, transparent: clear || s.mode === "holes" && !!map, depthWrite: !clear,
    defines: { LAMPS, MODE: MODES[s.mode], GLEAM: `${LIGHT.gleam / LIGHT.sun}`, TIGHT: `${LIGHT.tight}`, ...(s.tone === "body" ? { BODY: 1 } : {}), ...(map ? { MAP: 1 } : {}), ...(has.col ? { COL: 1 } : {}), ...(normal ? { BUMP: 1 } : {}), ...(s.neon ? { NEON: 1 } : {}), ...(mask ? { GLOW: 1 } : {}), ...(rough || metal ? { PBR: 1 } : {}) },
    uniforms: { ...lights, tones, tone: { value: new Vector3(...(s.tone === "body" ? [1, 1, 1] as V3 : s.tone)) }, by: { value: new Vector3(...s.by) }, alpha: { value: s.alpha }, shine: { value: s.shine }, map: { value: map }, normalMap: { value: normal }, roughMap: { value: rough }, metalMap: { value: metal }, has: { value: [!!rough, !!metal] }, glowMap: { value: mask }, glow: { value: new Vector3(...(s.glow?.tint ?? [0, 0, 0])).multiplyScalar(s.glow?.power ?? 0) } } });
  return m;
}
