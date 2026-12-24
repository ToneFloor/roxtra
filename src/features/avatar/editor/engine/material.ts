// How a surface looks. Roblox lights its avatar pictures in the colours of the screen (sRGB), with one light from behind and above and a weak one from the other
// side; the numbers were fitted to its own pictures of five people (hats, hair, clothes, skin), where they are right to one or two steps in 255.
// One program draws every surface of every figure: what a surface has is a number it is given, not a program of its own. So all of it can be compiled while the
// first files are still on their way, and nothing is compiled when a figure is there.
import { DoubleSide, FrontSide, GLSL3, Matrix3, RawShaderMaterial, type ShaderMaterialParameters, type Texture, Vector3, Vector4 } from "three";
import type { Surface } from "./kinds";
import type { V3 } from "./math";

/** Where the lights come from, how strong they are, and the light from everywhere. */
export const LIGHT = { from: [-0.4966, 0.8167, 0.2938] as V3, sun: 0.666, moon: 0.319, all: 0.517, gleam: 0.0367, rough: 0.63 };
/** In Roblox's headshots everything is brighter, and the weak light comes from the front (fitted on a bare grey head, right to about 2 steps in 255). */
export const HEADSHOT = { fill: [-0.249, 0.028, -0.968] as V3, sun: 0.774, moon: 0.194, all: 0.698 };
/** How many lamps of worn items light the figure at once. */
export const LAMPS = 4;
/** Shared by every surface of the figure: a change of light is one write. */
export type Lights = { sunFrom: { value: Vector3 }; moonFrom: { value: Vector3 }; sun: { value: Vector3 }; moon: { value: Vector3 }; all: { value: Vector3 }; toView: { value: Matrix3 }; /** lamps of worn items, seen from the camera: place and range, colour, way and cone */ lampAt: { value: Vector4[] }; lampTone: { value: Vector3[] }; lampWay: { value: Vector4[] }; lamps: { value: number }; /** 1: draw what shines and nothing else */ only: { value: number } };
export const makeLights = (): Lights => ({ sunFrom: { value: new Vector3(...LIGHT.from) }, moonFrom: { value: new Vector3(...LIGHT.from).negate() }, sun: { value: new Vector3().setScalar(LIGHT.sun) }, moon: { value: new Vector3().setScalar(LIGHT.moon) }, all: { value: new Vector3().setScalar(LIGHT.all) }, toView: { value: new Matrix3() }, only: { value: 0 }, lamps: { value: 0 }, lampAt: { value: Array.from({ length: LAMPS }, () => new Vector4()) }, lampTone: { value: Array.from({ length: LAMPS }, () => new Vector3()) }, lampWay: { value: Array.from({ length: LAMPS }, () => new Vector4()) } });

/** A shader written out in full: it is the same program in every scene and on every target, so it can be compiled before it is needed. */
export const shader = ({ vertexShader, fragmentShader, ...o }: ShaderMaterialParameters & { vertexShader: string; fragmentShader: string }) => { const all = "precision highp float; precision highp int; precision highp sampler2D;\n"; return new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: all + vertexShader, fragmentShader: `${all}out vec4 color;\n${fragmentShader}`, ...o }); };

/** Where a point is, seen from the camera: bent by the bones (`soft`), or stiff. */
const PLACE = `in vec3 position; in vec4 skinIndex, skinWeight; uniform mat4 projectionMatrix, viewMatrix, modelViewMatrix; uniform bool soft;
#define USE_SKINNING
#include <skinning_pars_vertex>
mat4 place() { return soft ? viewMatrix * (getBoneMatrix(skinIndex.x) * skinWeight.x + getBoneMatrix(skinIndex.y) * skinWeight.y + getBoneMatrix(skinIndex.z) * skinWeight.z + getBoneMatrix(skinIndex.w) * skinWeight.w) : modelViewMatrix; }
`;
/** A stiff thing says that it has no bones, or the card finds there what was used last and complains. */
const bent = (soft: boolean) => ({ soft: { value: soft }, ...(soft ? {} : { boneTexture: { value: null } }) });
const VERTEX = `${PLACE}in vec3 normal; in vec2 uv; in vec4 col, tan4; in float area; uniform mat3 normalMatrix; uniform vec3 tones[6]; uniform bool dyed;
out vec2 vUv; out vec3 vNor, vEye, vTone, vCol; out vec4 vTan;
void main() {
  mat4 to = place(); vec4 at = to * vec4(position, 1.); vUv = uv; vTone = tones[int(area + .5)]; vCol = dyed ? col.rgb : vec3(1.);
  vNor = soft ? mat3(to) * normal : normalMatrix * normal; vTan = vec4(mat3(to) * tan4.xyz, tan4.w); vEye = -at.xyz; gl_Position = projectionMatrix * at;
}`;
// a picture that isn't there reads as nothing at all, 0 0 0 0
const FRAGMENT = `uniform vec4 lampAt[${LAMPS}], lampWay[${LAMPS}]; uniform vec3 lampTone[${LAMPS}]; uniform int lamps, mode; uniform float only, alpha; uniform bool neon, bump, rough;
uniform vec3 sunFrom, moonFrom, sun, moon, all, by, glow; uniform mat3 toView; uniform sampler2D map, normalMap, roughMap, metalMap, glowMap;
in vec2 vUv; in vec3 vNor, vEye, vTone, vCol; in vec4 vTan;
void main() {
  vec4 t = texture(map, vUv); float a = alpha; if (mode == 1) { if (t.a < .1) discard; a *= t.a; }
  vec3 base = vCol * (mode == 0 ? t.rgb * by + vTone * (1. - t.a) : mode == 1 ? t.rgb / t.a * by : mode == 2 ? t.rgb * by : t.rgb * mix(vec3(1.), vTone, t.a));
  if (neon) { color = vec4(base, a); return; }
  vec3 shine = pow(base, vec3(2.2)) * texture(glowMap, vUv).r * glow; // it shines in its own colour
  if (only > .5) { color = vec4(min(shine * .04, 1.), a); return; } // Roblox shows a halo around candles of power 40, none around glasses of power 10
  vec3 n = normalize(vNor), m = texture(normalMap, vUv).xyz * 2. - 1.; if (!gl_FrontFacing) n = -n;
  if (bump) { vec3 u = normalize(vTan.xyz - n * dot(n, vTan.xyz)); n = normalize(m.x * u + m.y * cross(n, u) * vTan.w + m.z * n); }
  vec3 s = toView * sunFrom, w = toView * moonFrom, e = normalize(vEye); float d = dot(n, s);
  vec3 light = all + sun * max(d, 0.) + moon * max(dot(n, w), 0.);
  for (int i = 0; i < ${LAMPS}; i++) {
    if (i >= lamps) break; vec3 g = lampAt[i].xyz + vEye; float far = length(g); g /= max(far, .01);
    light += lampTone[i] * pow(max(1. - far / lampAt[i].w, 0.), 2.) * max(dot(n, g), 0.) * smoothstep(lampWay[i].w - .05, lampWay[i].w + .05, dot(-g, lampWay[i].xyz));
  }
  // the highlight is added in real light, not in the colours of the screen: strong on dark things, hardly there on light ones
  float h = max(dot(n, normalize(s + e)), 0.), r = rough ? max(texture(roughMap, vUv).r, .4) : ${LIGHT.rough}, k = r * r * r * r, q = h * h * (k - 1.) + 1.;
  vec3 gleam = pow(sun, vec3(2.2)) * ${LIGHT.gleam} * max(d, 0.) * k / (q * q) * mix(vec3(1.), base * 2.5, texture(metalMap, vUv).r);
  vec3 c = pow(pow(max(base * light, 0.), vec3(2.2)) + gleam + shine, vec3(1. / 2.2));
  color = vec4(c, a);
}`;
const MODES = { over: 0, holes: 1, opaque: 2, tint: 3 };
/** `image` gives the texture of a key, or null when it could not be had. */
export function material(s: Surface, image: (key: string | null) => Texture | null, lights: Lights, tones: Vector3[], has: { soft: boolean; col: boolean; tan: boolean }): RawShaderMaterial {
  const map = image(s.map), normal = has.tan ? image(s.normal) : null, mask = s.glow && image(s.glow.mask), rough = image(s.rough), metal = image(s.metal), clear = s.alpha < 1, own = s.tone === "body" ? tones : new Array<Vector3>(6).fill(new Vector3(...s.tone));
  return shader({ vertexShader: VERTEX, fragmentShader: FRAGMENT, side: s.double ? DoubleSide : FrontSide, transparent: clear || s.mode === "holes" && !!map, depthWrite: !clear,
    uniforms: { ...lights, ...bent(has.soft), dyed: { value: has.col }, tones: { value: own }, by: { value: new Vector3(...s.by) }, alpha: { value: s.alpha }, mode: { value: map ? MODES[s.mode] : 0 }, neon: { value: s.neon }, map: { value: map }, bump: { value: !!normal }, normalMap: { value: normal },
      rough: { value: !!rough }, roughMap: { value: rough }, metalMap: { value: metal }, glowMap: { value: mask }, glow: { value: new Vector3(...(s.glow?.tint ?? [0, 0, 0])).multiplyScalar(s.glow?.power ?? 0) } } });
}
/** What stands between the light and the floor: only where it is counts. */
export const shadow = (soft: boolean) => shader({ vertexShader: `${PLACE}void main() { gl_Position = projectionMatrix * place() * vec4(position, 1.); }`, fragmentShader: "void main() { color = vec4(1.); }", uniforms: bent(soft) });
