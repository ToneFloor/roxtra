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
function half({ w: W, h: H, data: s }: Pixels): Pixels {
  const w = W >> 1, h = H >> 1, d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
    const a = (y * 2 * W + x * 2) * 4, b = a + 4, c = a + W * 4, e = c + 4, p = s[a + 3]!, q = s[b + 3]!, r = s[c + 3]!, t = s[e + 3]!, sum = p + q + r + t;
    for (let k = 0; k < 3; k++) d[o + k] = sum ? (s[a + k]! * p + s[b + k]! * q + s[c + k]! * r + s[e + k]! * t) / sum : s[a + k]!;
    d[o + 3] = sum / 4;
  }
  return { w, h, data: d };
}
/** Lays one point of a picture (in its dots) over a dot of the canvas, mixed from the four around it. The last four: how far it may reach. */
function dab(d: Uint8ClampedArray, o: number, { w, h, data: s }: Pixels, u: number, v: number, u1 = 0, u2 = w - 1, v1 = 0, v2 = h - 1): void {
  u = u < u1 ? u1 : u > u2 ? u2 : u; v = v < v1 ? v1 : v > v2 ? v2 : v; const i = u | 0, j = v | 0, x = u - i, y = v - j, a = (j * w + i) * 4, b = i + 1 < w ? a + 4 : a, down = j + 1 < h ? w * 4 : 0, c = a + down, e = b + down;
  const p = (1 - x) * (1 - y) * s[a + 3]!, q = x * (1 - y) * s[b + 3]!, r = (1 - x) * y * s[c + 3]!, t = x * y * s[e + 3]!, al = p + q + r + t; if (al < 0.5) return; const rest = 1 - al / 255;
  d[o] = d[o]! * rest + (p * s[a]! + q * s[b]! + r * s[c]! + t * s[e]!) / 255; d[o + 1] = d[o + 1]! * rest + (p * s[a + 1]! + q * s[b + 1]! + r * s[c + 1]! + t * s[e + 1]!) / 255;
  d[o + 2] = d[o + 2]! * rest + (p * s[a + 2]! + q * s[b + 2]! + r * s[c + 2]! + t * s[e + 2]!) / 255; d[o + 3] = d[o + 3]! * rest + al;
}
/** The rows of dots a triangle covers: its three corners on the canvas, and for each row the first and the last dot. Gives how many dots the box around it has. */
function rows([x0, y0, x1, y1, x2, y2]: number[], clip: Area, row: (y: number, from: number, to: number) => void): number {
  const det = (x1! - x0!) * (y2! - y0!) - (x2! - x0!) * (y1! - y0!); if (!(Math.abs(det) >= 1e-6)) return 0;
  const left = Math.max(clip[0], Math.floor(Math.min(x0!, x1!, x2!))), right = Math.min(clip[0] + clip[2], Math.ceil(Math.max(x0!, x1!, x2!))), top = Math.max(clip[1], Math.floor(Math.min(y0!, y1!, y2!))), bottom = Math.min(clip[1] + clip[3], Math.ceil(Math.max(y0!, y1!, y2!)));
  const bx = (y2! - y0!) / det, by = (x0! - x2!) / det, gx = (y0! - y1!) / det, gy = (x1! - x0!) / det;
  for (let y = top; y < bottom; y++) {
    let from = left, to = right - 1; const Y = y + 0.5 - y0!, X = 0.5 - x0!, b = X * bx + Y * by, g = X * gx + Y * gy;
    // where each corner's share, `at` in dot 0 and `by` more in each next one, is not below nothing. A hair more, so that no seam shows
    for (const [at, by] of [[b, bx], [g, gx], [1 - b - g, -bx - gx]] as const) { const x = (-1e-4 - at) / by; if (by > 0) from = Math.max(from, Math.ceil(x)); else if (by < 0) to = Math.min(to, Math.floor(x)); else if (at < -1e-4) to = -1; }
    if (from <= to) row(y, from, to);
  }
  return Math.max(0, right - left) * Math.max(0, bottom - top);
}
/** Three corners: place on the canvas (dots) and in the picture (0 to 1). `inset`: stay this many dots away from the edge of the picture's piece. */
function triangle(c: Canvas, p: Pixels, P: number[], U: number[], clip: Area, inset = 0): void {
  const [x0, y0, x1, y1, x2, y2] = P as [number, number, number, number, number, number], det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0), way = (k: 0 | 1, n: number) => { const b = (U[2 + k]! - U[k]!) * n / det, g = (U[4 + k]! - U[k]!) * n / det, x = b * (y2 - y0) - g * (y1 - y0), y = g * (x1 - x0) - b * (x2 - x0); return [x, y, U[k]! * n - 0.5 + (0.5 - x0) * x + (0.5 - y0) * y] as const; };
  const [ux, uy, u0] = way(0, p.w), [vx, vy, v0] = way(1, p.h), d = c.data;
  const ends = (k: 0 | 1, n: number, step: number) => { const a = U[k]! * n - 0.5, b = U[2 + k]! * n - 0.5, e = U[4 + k]! * n - 0.5; return inset ? [Math.max(0, Math.min(a, b, e) + step * inset), Math.min(n - 1, Math.max(a, b, e) - step * inset)] as const : [0, n - 1] as const; }, [u1, u2] = ends(0, p.w, Math.abs(ux) + Math.abs(uy)), [v1, v2] = ends(1, p.h, Math.abs(vx) + Math.abs(vy));
  rows(P, clip, (y, from, to) => { const u = u0 + uy * y, v = v0 + vy * y; for (let x = from, o = (y * c.w + x) * 4; x <= to; x++, o += 4) dab(d, o, p, u + ux * x, v + vx * x, u1, u2, v1, v2); });
}
/** Lays a picture over an area by a helper mesh: its places are dots from the bottom left of the area. */
export function lay(c: Canvas, area: Area, m: Mesh, p: Pixels): void {
  const [ax, ay, w, h] = area.map((v) => v * c.scale) as Area, k = c.scale;
  while (p.w > 585 * 2 * k && p.h > 1) p = half(p);
  // the templates have dark lines around their pieces: a finer canvas would reach into them where Roblox, with one dot for two of ours, does not
  for (let i = 0; i < m.idx.length; i += 3) { const v = [m.idx[i]!, m.idx[i + 1]!, m.idx[i + 2]!]; triangle(c, p, v.flatMap((n) => [ax + m.pos[n * 3]! * k, ay + h - m.pos[n * 3 + 1]! * k]), v.flatMap((n) => [m.uv[n * 2]!, m.uv[n * 2 + 1]!]), [ax, ay, w, h], k > 1 ? k / 2 : 0); }
}
/** Lays a picture over a rectangle. `turned`: a quarter turn, as R6 has its torso. */
export function sheet(c: Canvas, area: Area, p: Pixels, turned = false): void {
  const [x, y, w, h] = area.map((v) => v * c.scale) as Area; while (p.w > w * 2 && p.h > h * 2) p = half(p);
  const P = [x, y, x + w, y, x + w, y + h, x, y + h], U = turned ? [0, 1, 0, 0, 1, 0, 1, 1] : [0, 0, 1, 0, 1, 1, 0, 1];
  for (const t of [[0, 1, 2], [0, 2, 3]]) triangle(c, p, t.flatMap((n) => [P[n * 2]!, P[n * 2 + 1]!]), t.flatMap((n) => [U[n * 2]!, U[n * 2 + 1]!]), [x, y, w, h]);
}
/** Lays a body part's own picture over the dots its triangles use, a little wider so no seam shows. False when its triangles lie on each other so often that it isn't worth the time. */
export function over(c: Canvas, area: Area, m: Mesh, p: Pixels): boolean {
  const [ax, ay, W, H] = area.map((v) => v * c.scale) as Area, touched = new Uint8Array(W * H), wide = 2; let work = 0, top = H, bottom = -1;
  for (let i = 0; i < m.idx.length; i += 3) {
    work += rows([0, 1, 2].flatMap((k) => { const n = m.idx[i + k]!; return [m.uv[n * 2]! * W, m.uv[n * 2 + 1]! * H]; }), [0, 0, W, H], (y, from, to) => {
      const a = Math.max(0, y - wide), b = Math.min(H - 1, y + wide), l = Math.max(0, from - wide), r = Math.min(W - 1, to + wide); top = Math.min(top, a); bottom = Math.max(bottom, b); for (let j = a; j <= b; j++) for (let o = j * W + l, e = j * W + r; o <= e; o++) touched[o] = 1;
    }); if (work > CAP.painted * W * H) return false;
  }
  while (p.w > W * 2 && p.h > H * 2) p = half(p);
  for (let y = top; y <= bottom; y++) for (let x = 0; x < W; x++) if (touched[y * W + x]) dab(c.data, ((ay + y) * c.w + ax + x) * 4, p, (x + 0.5) / W * p.w - 0.5, (y + 0.5) / H * p.h - 0.5);
  return true;
}

/** Two sRGB colours, how different they look (CIE 1976). */
export function difference(a: number[], b: number[]): number {
  const lab = (c: number[]) => { const [r, g, l] = c.map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) as [number, number, number], f = (t: number) => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    const x = f((0.4124 * r + 0.3576 * g + 0.1805 * l) / 0.95047), y = f(0.2126 * r + 0.7152 * g + 0.0722 * l), z = f((0.0193 * r + 0.1192 * g + 0.9505 * l) / 1.08883); return [116 * y - 16, 500 * (x - y), 200 * (y - z)]; };
  const p = lab(a), q = lab(b); return Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!);
}
