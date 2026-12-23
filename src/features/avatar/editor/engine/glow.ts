// The shine around neon and glowing surfaces: they are drawn alone and small, made soft twice, and laid over the picture. Only with "effects" on.
import { AddEquation, BufferAttribute, BufferGeometry, CustomBlending, HalfFloatType, Mesh, OneFactor, type PerspectiveCamera, type Scene, ShaderMaterial, Vector2, type WebGLRenderer, WebGLRenderTarget } from "three";

const SMALL = 4, POWER = 0.9;
const VERTEX = "varying vec2 vAt; void main() { vAt = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }";
const SOFT = `uniform sampler2D map; uniform vec2 way; varying vec2 vAt;
void main() { vec4 c = vec4(0.); float all = 0.; for (int i = -6; i <= 6; i++) { float k = exp(-float(i * i) / 14.); c += texture2D(map, vAt + way * float(i)) * k; all += k; } gl_FragColor = c / all; }`;
const OVER = `uniform sampler2D map; varying vec2 vAt; void main() { vec3 c = texture2D(map, vAt).rgb * ${POWER.toFixed(2)}; gl_FragColor = vec4(c, max(c.r, max(c.g, c.b))); }`;

export function makeGlow(gl: WebGLRenderer) {
  const make = () => new WebGLRenderTarget(1, 1, { type: HalfFloatType }), a = make(), b = make(), sheet = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)), size = new Vector2();
  const soft = new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: SOFT, depthTest: false, depthWrite: false, uniforms: { map: { value: a.texture }, way: { value: new Vector2() } } });
  const over = new ShaderMaterial({ vertexShader: VERTEX, fragmentShader: OVER, depthTest: false, depthWrite: false, transparent: true, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, uniforms: { map: { value: a.texture } } });
  const plane = new Mesh(sheet, soft); plane.frustumCulled = false;
  return {
    /** `alone` hides what doesn't belong in it and gives back a way to undo that. */
    draw(scene: Scene, camera: PerspectiveCamera, alone: () => () => void) {
      gl.getDrawingBufferSize(size); const w = Math.max(1, Math.round(size.x / SMALL)), h = Math.max(1, Math.round(size.y / SMALL)); a.setSize(w, h); b.setSize(w, h); const auto = gl.autoClear, back = alone();
      try {
        gl.setRenderTarget(a); gl.render(scene, camera); plane.material = soft;
        for (const wide of [1, 2]) for (const [from, to, x, y] of [[a, b, wide / w, 0], [b, a, 0, wide / h]] as const) { soft.uniforms["map"]!.value = from.texture; (soft.uniforms["way"]!.value as Vector2).set(x, y); gl.setRenderTarget(to); gl.render(plane, camera); }
      } finally { back(); gl.setRenderTarget(null); }
      plane.material = over; gl.autoClear = false; gl.render(plane, camera); gl.autoClear = auto;
    },
    free() { a.dispose(); b.dispose(); soft.dispose(); over.dispose(); sheet.dispose(); },
  };
}
