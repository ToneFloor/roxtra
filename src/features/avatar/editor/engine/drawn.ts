// The pictures of the ready-made effects, drawn by us at first use. White on nothing: the effect brings the colour. Multiplied by alpha, like every picture here.
import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat } from "three";
import { clamp } from "./math";

const SIZE = 128, soft = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** 0 to 1, always the same for two whole numbers. The large ones are odd numbers drawn by chance. */
export const dot = (x: number, y: number) => { let h = Math.imul(x, 964377995) + Math.imul(y, 683690741) | 0; h = Math.imul(h ^ h >>> 14, 615571161); h = Math.imul(h ^ h >>> 17, 588466689); return ((h ^ h >>> 13) >>> 0) / 2 ** 32; };
function noise(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y), u = soft(0, 1, x - i), v = soft(0, 1, y - j), a = dot(i, j), b = dot(i, j + 1);
  return a + (dot(i + 1, j) - a) * u + (b + (dot(i + 1, j + 1) - b) * u - a - (dot(i + 1, j) - a) * u) * v;
}
const cloud = (x: number, y: number) => noise(x, y) * 0.5 + noise(x * 2 + 7, y * 2 + 3) * 0.27 + noise(x * 4 + 1, y * 4 + 9) * 0.15 + noise(x * 8, y * 8) * 0.08;
/** How bright a dot is; x and y from -1 to 1, r from the middle. */
const LOOKS = {
  // thin bright threads that curl: where two bent clouds are near their middle value
  fire: (x: number, y: number, r: number) => { const a = cloud(x * 3 + 20, y * 3 + 20) * 3, b = cloud(x * 3 + 50, y * 3 + 9) * 3, t = 1 - Math.abs(cloud(x * 5 + a + 9, y * 5 + b + 9) - 0.5) * 7; return (Math.max(0, t) ** 2 * 0.8 + 0.12) * soft(0.3, 0.6, cloud(x * 2.5 + 70, y * 2.5 + 70)) * (1 - soft(0.55, 0.98, r + (cloud(x * 4, y * 4) - 0.5) * 0.5)); },
  smoke: (x: number, y: number, r: number) => (1 - soft(0.35, 0.95, r + (cloud(x * 2.5 + 9, y * 2.5 + 9) - 0.5) * 0.7)) * (0.5 + 0.5 * cloud(x * 4, y * 4)),
  sparkle: (x: number, y: number, r: number) => { const d = Math.SQRT1_2, ray = (p: number, q: number, l: number) => Math.max(0, 1 - Math.abs(q) * (18 + 40 * Math.abs(p))) * Math.max(0, 1 - Math.abs(p) / l); return Math.min(1, ray(x, y, 1) + ray(y, x, 1) + ray((x + y) * d, (x - y) * d, 0.9) + ray((x - y) * d, (x + y) * d, 0.9) + (1 - soft(0, 0.5, r)) * 0.7); },
  spark: (_x: number, _y: number, r: number) => (1 - soft(0.1, 0.5, r)),
  glow: (_x: number, _y: number, r: number) => (1 - soft(0, 0.95, r)),
  ring: (_x: number, _y: number, r: number) => Math.exp(-(((r - 0.84) / 0.045) ** 2)) + 0.12 * soft(0.2, 0.84, r) * (1 - soft(0.84, 0.95, r)),
  square: () => 1,
};
export type Drawn = keyof typeof LOOKS;
/** Ours for one of Roblox's own files ("textures/particles/..."), or null when the name is none of those. */
export function drawnFor(ref: string): Drawn | null {
  const own = /^drawn\/(\w+)$/.exec(ref)?.[1]; if (own && own in LOOKS) return own as Drawn; if (!/^textures\/+particles\//.test(ref)) return null;
  return /spark(?!le)/.test(ref) ? "spark" : /smoke/.test(ref) ? "smoke" : /glow|implosion/.test(ref) ? "glow" : /vortex|shockwave|forcefield/.test(ref) ? "ring" : /fire|explosion/.test(ref) ? "fire" : /square/.test(ref) ? "square" : "sparkle";
}
export function draw(name: Drawn): DataTexture {
  const n = name === "square" ? 1 : SIZE, d = new Uint8Array(n * n * 4), f = LOOKS[name];
  for (let i = 0; i < n * n; i++) { const x = (i % n + 0.5) / n * 2 - 1, y = (Math.floor(i / n) + 0.5) / n * 2 - 1; d.fill(Math.round(clamp(f(x, y, Math.hypot(x, y)), 0, 1) * 255), i * 4, i * 4 + 4); }
  const t = new DataTexture(d, n, n, RGBAFormat); t.colorSpace = NoColorSpace; t.wrapS = t.wrapT = ClampToEdgeWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
