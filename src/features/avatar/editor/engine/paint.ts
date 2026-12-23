// Paints clothes and body textures into one picture per body, on flat helper meshes from Roblox's installation: the same steps Roblox takes. The
// picture is see-through where the body's own colour shows. Everything is mixed in the colours of the files (sRGB), as Roblox does.
import { CAP } from "./caps";
import type { Mesh } from "./mesh";
import type { Pixels } from "./files";

/** Dots of the canvas a mesh is laid on: left, top, width and height at size 1. */
export type Area = [number, number, number, number];
/** Roblox's own layout for the R15 body. */
export const ATLAS15 = { w: 916, h: 568, torso: [0, 0, 388, 272] as Area, leftArm: [388, 0, 264, 284] as Area, rightArm: [652, 0, 264, 284] as Area, leftLeg: [388, 284, 264, 284] as Area, rightLeg: [652, 284, 264, 284] as Area };
export const ATLAS6 = { w: 1024, h: 512 };
/** Colour times alpha, four floats' worth of bytes per dot. */
export type Canvas = { w: number; h: number; scale: number; data: Uint8ClampedArray };
export const canvas = (w: number, h: number, scale: number): Canvas => ({ w: w * scale, h: h * scale, scale, data: new Uint8ClampedArray(w * h * scale * scale * 4) });

/** Half as wide and high, so that a much bigger picture doesn't flicker when it is drawn small. */
function half(p: Pixels): Pixels {
  const w = p.w >> 1, h = p.h >> 1, data = new Uint8ClampedArray(w * h * 4), s = p.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = (y * 2 * p.w + x * 2) * 4, four = [a, a + 4, a + p.w * 4, a + p.w * 4 + 4], sum = four.reduce((n, i) => n + s[i + 3]!, 0), o = (y * w + x) * 4;
    for (let k = 0; k < 3; k++) data[o + k] = sum ? four.reduce((n, i) => n + s[i + k]! * s[i + 3]!, 0) / sum : s[a + k]!;
    data[o + 3] = sum / 4;
  }
  return { w, h, data };
}
/** Three corners: place on the canvas (dots) and in the picture (0 to 1). Gives how many dots it looked at. */
function triangle(c: Canvas, p: Pixels, P: number[], U: number[], clip: Area): number {
  const [x0, y0, x1, y1, x2, y2] = P as [number, number, number, number, number, number], det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0); if (!(Math.abs(det) >= 1e-6)) return 0;
  const left = Math.max(clip[0], Math.floor(Math.min(x0, x1, x2))), right = Math.min(clip[0] + clip[2], Math.ceil(Math.max(x0, x1, x2))), top = Math.max(clip[1], Math.floor(Math.min(y0, y1, y2))), bottom = Math.min(clip[1] + clip[3], Math.ceil(Math.max(y0, y1, y2))), e = -1e-4, s = p.data, d = c.data;
  for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
    const X = x + 0.5 - x0, Y = y + 0.5 - y0, b = (X * (y2 - y0) - (x2 - x0) * Y) / det, g = ((x1 - x0) * Y - X * (y1 - y0)) / det, a = 1 - b - g; if (a < e || b < e || g < e) continue;
    const u = Math.max(0, Math.min(p.w - 1, (a * U[0]! + b * U[2]! + g * U[4]!) * p.w - 0.5)), v = Math.max(0, Math.min(p.h - 1, (a * U[1]! + b * U[3]! + g * U[5]!) * p.h - 0.5));
    const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, q = (j * p.w + i) * 4, r = i + 1 < p.w ? 4 : 0, n = j + 1 < p.h ? p.w * 4 : 0;
    const w0 = (1 - fu) * (1 - fv) * s[q + 3]!, w1 = fu * (1 - fv) * s[q + r + 3]!, w2 = (1 - fu) * fv * s[q + n + 3]!, w3 = fu * fv * s[q + n + r + 3]!, al = w0 + w1 + w2 + w3; if (al < 0.5) continue;
    const o = (y * c.w + x) * 4, rest = 1 - al / 255;
    for (let k = 0; k < 3; k++) d[o + k] = d[o + k]! * rest + (w0 * s[q + k]! + w1 * s[q + r + k]! + w2 * s[q + n + k]! + w3 * s[q + n + r + k]!) / 255;
    d[o + 3] = d[o + 3]! * rest + al;
  }
  return Math.max(0, right - left) * Math.max(0, bottom - top);
}
/** Lays a picture over an area by a helper mesh: its places are dots from the bottom left of the area. */
export function lay(c: Canvas, area: Area, m: Mesh, p: Pixels): void {
  const [ax, ay, w, h] = area.map((v) => v * c.scale) as Area, k = c.scale;
  while (p.w > 585 * 2 * k && p.h > 1) p = half(p);
  for (let i = 0; i < m.idx.length; i += 3) { const v = [m.idx[i]!, m.idx[i + 1]!, m.idx[i + 2]!]; triangle(c, p, v.flatMap((n) => [ax + m.pos[n * 3]! * k, ay + h - m.pos[n * 3 + 1]! * k]), v.flatMap((n) => [m.uv[n * 2]!, m.uv[n * 2 + 1]!]), [ax, ay, w, h]); }
}
/** Lays a picture over a rectangle. `turned`: a quarter turn, as R6 has its torso. */
export function sheet(c: Canvas, area: Area, p: Pixels, turned = false): void {
  const [x, y, w, h] = area.map((v) => v * c.scale) as Area; while (p.w > w * 2 && p.h > h * 2) p = half(p);
  const P = [x, y, x + w, y, x + w, y + h, x, y + h], U = turned ? [0, 1, 0, 0, 1, 0, 1, 1] : [0, 0, 1, 0, 1, 1, 0, 1];
  for (const t of [[0, 1, 2], [0, 2, 3]]) triangle(c, p, t.flatMap((n) => [P[n * 2]!, P[n * 2 + 1]!]), t.flatMap((n) => [U[n * 2]!, U[n * 2 + 1]!]), [x, y, w, h]);
}
/** Lays a body part's own picture over the dots its triangles use, a little wider so no seam shows. False when its triangles lie on each other so often that it isn't worth the time. */
export function over(c: Canvas, area: Area, m: Mesh, p: Pixels): boolean {
  const [ax, ay, w, h] = area.map((v) => v * c.scale) as Area, W = area[2] * c.scale, H = area[3] * c.scale, touched = new Uint8Array(W * H);
  const mark: Canvas = { w: W, h: H, scale: 1, data: new Uint8ClampedArray(W * H * 4) }, dot: Pixels = { w: 1, h: 1, data: Uint8ClampedArray.of(255, 255, 255, 255) };
  let work = 0;
  for (let i = 0; i < m.idx.length; i += 3) { const P = [0, 1, 2].flatMap((k) => { const n = m.idx[i + k]!; return [m.uv[n * 2]! * W, m.uv[n * 2 + 1]! * H]; }); work += triangle(mark, dot, P, [0, 0, 0, 0, 0, 0], [0, 0, W, H]); if (work > CAP.painted * W * H) return false; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mark.data[(y * W + x) * 4 + 3]) for (let b = Math.max(0, y - 2); b <= Math.min(H - 1, y + 2); b++) touched.fill(1, b * W + Math.max(0, x - 2), b * W + Math.min(W, x + 3));
  while (p.w > W * 2 && p.h > H * 2) p = half(p);
  const full = canvas(W, H, 1); sheet(full, [0, 0, W, H], p);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (touched[y * W + x]) { const s = (y * W + x) * 4, o = ((ay + y) * c.w + ax + x) * 4, rest = 1 - full.data[s + 3]! / 255; for (let k = 0; k < 4; k++) c.data[o + k] = c.data[o + k]! * rest + full.data[s + k]!; }
  return true;
}

/** Two sRGB colours, how different they look (CIE 1976). */
export function difference(a: number[], b: number[]): number {
  const lab = (c: number[]) => { const [r, g, l] = c.map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) as [number, number, number], f = (t: number) => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * l) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * l), z = f((0.0193 * r + 0.1192 * g + 0.9505 * l) / 1.08883); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
  const p = lab(a), q = lab(b); return Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!);
}
