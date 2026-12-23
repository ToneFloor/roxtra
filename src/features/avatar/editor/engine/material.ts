// How a surface looks. Roblox lights its avatar pictures in the colours of the screen (sRGB), with one light from behind and above and a weak one from the other
// side; the numbers were fitted to its own picture of an R6 body, where they are right to about one step in 255.
import { DoubleSide, FrontSide, Matrix3, ShaderMaterial, type Texture, Vector3 } from "three";
import type { Surface } from "./kinds";
import type { V3 } from "./math";

/** Where the lights come from, how strong they are, and the light from everywhere. */
export const LIGHT = { from: [-0.5094, 0.8045, 0.3054] as V3, sun: 0.663, moon: 0.316, all: 0.516, gleam: 0.052, tight: 9.5 };
/** In Roblox's headshots everything is brighter, and the weak light comes from the front (fitted on a bare grey head, right to about 2 steps in 255). */
export const HEADSHOT = { fill: [-0.249, 0.028, -0.968] as V3, sun: 0.774, moon: 0.194, all: 0.698 };
/** Shared by every surface of the figure: a change of light is one write. */
export type Lights = { sunFrom: { value: Vector3 }; moonFrom: { value: Vector3 }; sun: { value: Vector3 }; moon: { value: Vector3 }; all: { value: Vector3 }; toView: { value: Matrix3 } };
export const makeLights = (): Lights => ({ sunFrom: { value: new Vector3(...LIGHT.from) }, moonFrom: { value: new Vector3(...LIGHT.from).negate() }, sun: { value: new Vector3().setScalar(LIGHT.sun) }, moon: { value: new Vector3().setScalar(LIGHT.moon) }, all: { value: new Vector3().setScalar(LIGHT.all) }, toView: { value: new Matrix3() } });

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
uniform sampler2D roughMap, metalMap; uniform vec2 has;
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
  vec3 n = normalize(vNor); if (!gl_FrontFacing) n = -n;
#ifdef BUMP
  vec3 m = texture2D(normalMap, vUv).xyz * 2. - 1.; vec3 u = normalize(vTan.xyz - n * dot(n, vTan.xyz)); n = normalize(m.x * u + m.y * cross(n, u) * vTan.w + m.z * n);
#endif
  vec3 s = toView * sunFrom, w = toView * moonFrom, e = normalize(vEye); float d = dot(n, s);
  vec3 light = all + sun * max(d, 0.) + moon * max(dot(n, w), 0.);
  vec3 c = base * light + sun * (d > 0. ? GLEAM * pow(max(dot(n, normalize(s + e)), 0.), TIGHT) : 0.);
#ifdef GLOW
  c += texture2D(glowMap, vUv).r * glow;
#endif
  gl_FragColor = vec4(c, a);
}`;
const MODES = { over: 0, holes: 1, opaque: 2, tint: 3 };
/** `image` gives the texture of a key, or null when it could not be had. */
export function material(s: Surface, image: (key: string | null) => Texture | null, lights: Lights, tones: { value: Vector3[] }, has: { col: boolean; tan: boolean }): ShaderMaterial {
  const map = image(s.map), normal = has.tan ? image(s.normal) : null, mask = s.glow && image(s.glow.mask), clear = s.alpha < 1;
  const m = new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, side: s.double ? DoubleSide : FrontSide, transparent: clear || s.mode === "holes" && !!map, depthWrite: !clear,
    defines: { MODE: MODES[s.mode], GLEAM: `${LIGHT.gleam / LIGHT.sun}`, TIGHT: `${LIGHT.tight}`, ...(s.tone === "body" ? { BODY: 1 } : {}), ...(map ? { MAP: 1 } : {}), ...(has.col ? { COL: 1 } : {}), ...(normal ? { BUMP: 1 } : {}), ...(s.neon ? { NEON: 1 } : {}), ...(mask ? { GLOW: 1 } : {}) },
    uniforms: { ...lights, tones, tone: { value: new Vector3(...(s.tone === "body" ? [1, 1, 1] as V3 : s.tone)) }, by: { value: new Vector3(...s.by) }, alpha: { value: s.alpha }, shine: { value: s.shine }, map: { value: map }, normalMap: { value: normal }, glowMap: { value: mask }, glow: { value: new Vector3(...(s.glow?.tint ?? [0, 0, 0])).multiplyScalar(s.glow?.power ?? 0) } } });
  return m;
}
