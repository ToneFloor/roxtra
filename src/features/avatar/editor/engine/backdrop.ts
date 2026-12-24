// The background item: its picture on a studio backdrop, a floor that curves up into the wall, behind and under the figure.
// The shape was measured on the template Roblox gives to makers of backgrounds (create.roblox.com/docs/avatar/backgrounds).
import { BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, Group, Mesh, OneFactor, OneMinusSrcAlphaFactor, type Texture, Vector3 } from "three";
import { shader } from "./material";
import { clamp, type V3 } from "./math";

/** Front to back: how far up the picture, height, depth behind the figure, half the width. In studs. */
const ROWS = [[0, 0, -5.918, 9.093], [0.039, 0, -4.685, 9.889], [0.074, 0, -3.452, 10.685], [0.103, 0, -2.219, 11.481], [0.129, 0, -0.986, 12.277], [0.151, 0, 0.247, 13.073], [0.169, 0, 1.312, 13.761], [0.184, 0.003, 2.295, 14.395], [0.198, 0.028, 3.278, 15.03], [0.215, 0.096, 4.258, 15.663],
  [0.233, 0.235, 5.231, 16.292], [0.255, 0.471, 6.185, 16.908], [0.282, 0.833, 7.099, 17.498], [0.314, 1.341, 7.939, 18.04], [0.35, 2, 8.667, 18.51], [0.39, 2.789, 9.252, 18.888], [0.433, 3.671, 9.685, 19.167], [0.476, 4.608, 9.981, 19.357], [0.52, 5.574, 10.165, 19.473], [0.565, 6.552, 10.265, 19.528], [0.609, 7.534, 10.309, 19.539], [0.654, 8.517, 10.32, 19.486],
  [0.703, 9.603, 10.32, 19.366], [0.757, 10.793, 10.32, 19.098], [0.811, 11.983, 10.32, 18.58], [0.865, 13.172, 10.32, 17.642], [0.919, 14.362, 10.32, 16.032], [0.973, 15.545, 10.32, 13.389], [1, 16.146, 10.32, 11.529]] as const;
const COLS = 24, LOW = -0.01, /** degrees off the front: whole up to here, gone from there */ WHOLE = 50, GONE = 80;
const VERTEX = "in vec3 position; in vec2 uv; uniform mat4 projectionMatrix, modelViewMatrix; out vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }";
/** All of the screen, behind everything. */
const FAR = "in vec3 position; void main() { gl_Position = vec4(position.xy, 1., 1.); }", FLAT = "uniform vec3 tint; uniform float shown; void main() { color = vec4(tint, 1.) * shown; }";
// the picture's edge fades as in the template: a box with round corners
const FRAGMENT = `uniform sampler2D map; uniform float shown; in vec2 vUv;
void main() { vec2 q = max(abs(vUv - .5) * vec2(640., 360.) - vec2(228., 97.), 0.); color = texture(map, vUv) * (1. - smoothstep(28., 60., length(q))) * shown; }`;

function shape(): BufferGeometry {
  const g = new BufferGeometry(), pos: number[] = [], uv: number[] = [], idx: number[] = [];
  ROWS.forEach(([v, y, z, w], r) => { for (let c = 0; c <= COLS; c++) { const u = c / COLS; pos.push(w * (1 - 2 * u), y + LOW, z); uv.push(u, 1 - v); const i = r * (COLS + 1) + c; if (r && c) idx.push(i - COLS - 2, i - COLS - 1, i - 1, i - 1, i - COLS - 1, i); } });
  g.setAttribute("position", new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute("uv", new BufferAttribute(Float32Array.from(uv), 2)); g.setIndex(idx); return g;
}
/** Always there, with nothing to see until a picture hangs in it: so its programs are ready before the first one comes. */
export function makeBackdrop() {
  const root = new Group(), shown = { value: 1 }, map: { value: Texture | null } = { value: null }, tint = { value: new Vector3() }, blend = { transparent: true, depthWrite: false, side: DoubleSide, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor } as const; let colour: V3 | null = null;
  const sheet = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), around = new Mesh(sheet, shader({ ...blend, vertexShader: FAR, fragmentShader: FLAT, uniforms: { tint, shown } }));
  const wall = new Mesh(shape(), shader({ ...blend, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { map, shown } }));
  // before everything see-through, so the shadow lies on it
  around.renderOrder = -11; wall.renderOrder = -10; around.frustumCulled = wall.frustumCulled = false; root.add(around, wall); root.visible = false;
  return {
    root, /** around the picture, null: nothing hangs */ get colour() { return colour; },
    /** null: takes down what hangs. `texture`: multiplied by alpha, flipY off. Without a `tint` the wall around it has its mean colour. */
    hang(texture: Texture | null, own: V3 | null = null) { map.value = texture; colour = texture && (own ?? texture.userData["mean"] as V3); if (colour) tint.value.set(...colour); },
    /** Camera place, what it looks at; `fixed`: a picture or studio view, where the backdrop turns with the camera. */
    step(eye: Vector3, at: Vector3, fixed: boolean) {
      const turn = Math.atan2(at.x - eye.x, at.z - eye.z); root.rotation.y = fixed ? turn : 0;
      const off = Math.abs(turn) * 180 / Math.PI, k = fixed ? 1 : clamp((GONE - off) / (GONE - WHOLE), 0, 1) * clamp(1 + eye.y, 0, 1); /* gone when the camera is a stud under the floor */ shown.value = k * k * (3 - 2 * k); root.visible = !!map.value && k > 0;
    },
    free() { root.removeFromParent(); for (const m of [around, wall]) { m.geometry.dispose(); m.material.dispose(); } },
  };
}
