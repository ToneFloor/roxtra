// The animated thumbnail contains world-space transforms for every part. Use those
// directly on a neutral R15 body, without downloading a mesh for each limb.
import { hashUrl } from "../shared/avatar3d";

type Part = [name: string, width: number, height: number, depth: number];
const parts: Part[] = [["Head", 1.16, 1.16, 1.16], ["UpperTorso", 1.9, 1.65, .96], ["LowerTorso", 1.9, .55, .96]];
for (const side of ["Left", "Right"]) {
  parts.push([side + "UpperArm", .9, 1.04, .94], [side + "LowerArm", .86, .88, .9], [side + "Hand", .8, .47, .82],
    [side + "UpperLeg", .95, 1, .94], [side + "LowerLeg", .9, .95, .9], [side + "Foot", .9, .45, 1.04]);
}

// Animated thumbnail manifests omit timestamps. Match a 30 Hz preview clock.
const fps = 30;
const stride = parts.length * 12; // center and three half-axes per oriented box
type Clip = { poses: Float32Array; x: number; y: number; size: number };
const cache = new Map<number, Clip>();

function prepare(frames: unknown): Clip | null {
  if (!Array.isArray(frames) || frames.length < 2 || frames.length > 1800) return null;
  const poses = new Float32Array(frames.length * stride);
  let loX = Infinity, loY = Infinity, hiX = -Infinity, hiY = -Infinity, moving = false;
  let i = 0;
  // Orthographic front view angled slightly from above and to one side.
  const project = (x: number, y: number, z: number, scale: number) => {
    const away = .342 * x + .94 * z;
    poses[i++] = scale * (.342 * z - .94 * x);
    poses[i++] = scale * (.985 * y + .174 * away);
    poses[i++] = scale * (.174 * y - .985 * away);
  };
  for (const frame of frames) {
    for (const [name, width, height, depth] of parts) {
      const { Position: p, Rotation: q } = frame?.[name] ?? {};
      if (!p || !q) return null;
      const { x, y, z, w } = q;
      if (![p.x, p.y, p.z, x, y, z, w].every(Number.isFinite)) return null;
      if (Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) > 1e5) return null;
      const norm = x * x + y * y + z * z + w * w;
      if (Math.abs(norm - 1) > .01) return null;
      const k = 2 / norm;
      const start = i;
      project(p.x, p.y, p.z, 1);
      // Columns of the rotation matrix from the thumbnail's quaternion.
      project(1 - k * (y * y + z * z), k * (x * y + z * w), k * (x * z - y * w), width / 2);
      project(k * (x * y - z * w), 1 - k * (x * x + z * z), k * (y * z + x * w), height / 2);
      project(k * (x * z + y * w), k * (y * z - x * w), 1 - k * (x * x + y * y), depth / 2);
      if (start >= stride && !moving) {
        for (let j = start; j < i; j++) if (poses[j] !== poses[j % stride]) moving = true;
      }
      // One fit for the whole clip prevents zooming as the pose changes.
      const dx = Math.abs(poses[start + 3]) + Math.abs(poses[start + 6]) + Math.abs(poses[start + 9]);
      const dy = Math.abs(poses[start + 4]) + Math.abs(poses[start + 7]) + Math.abs(poses[start + 10]);
      loX = Math.min(loX, poses[start] - dx); hiX = Math.max(hiX, poses[start] + dx);
      loY = Math.min(loY, poses[start + 1] - dy); hiY = Math.max(hiY, poses[start + 1] + dy);
    }
  }
  const size = Math.max(hiX - loX, hiY - loY);
  if (!moving || !(size > 0 && size <= 50)) return null;
  return { poses, x: (hiX + loX) / 2, y: (hiY + loY) / 2, size };
}

// Rasterize only the three visible faces of each part. Reuse color and depth
// buffers so a crossing arm can pass in front of the head without face-order pops.
function renderer(ctx: CanvasRenderingContext2D, clip: Clip) {
  const size = ctx.canvas.width, scale = size * .93 / clip.size;
  const image = ctx.createImageData(size, size), depth = new Float32Array(size * size);
  const v = clip.poses;
  return (index: number) => {
    image.data.fill(0);
    depth.fill(-Infinity);
    const start = index * stride;
    for (let i = start; i < start + stride; i += 12) {
      for (let axis = 0; axis < 3; axis++) {
        const n = i + 3 + axis * 3, sign = Math.sign(v[n + 2]);
        const a = i + 3 + ((axis + 1) % 3) * 3, b = i + 3 + ((axis + 2) % 3) * 3;
        const x = size / 2 + scale * (v[i] + sign * v[n] - clip.x);
        const y = size / 2 - scale * (v[i + 1] + sign * v[n + 1] - clip.y);
        const z = v[i + 2] + sign * v[n + 2];
        const ax = scale * v[a], ay = -scale * v[a + 1], bx = scale * v[b], by = -scale * v[b + 1];
        const det = ax * by - ay * bx;
        if (Math.abs(det) < .01) continue;
        const dx = Math.abs(ax) + Math.abs(bx), dy = Math.abs(ay) + Math.abs(by);
        const left = Math.ceil(x - dx), right = x + dx;
        const light = sign * (-.4 * v[n] + .6 * v[n + 1] + .7 * v[n + 2]) / Math.hypot(v[n], v[n + 1], v[n + 2]);
        const shade = Math.round((i === start + 12 || i === start + 24 ? 128 : 154) + 66 * light); // torso a step darker than limbs, stronger key light
        // Express each screen sample in the two local face axes, both in [-1, 1].
        for (let row = Math.ceil(y - dy); row <= y + dy; row++) {
          let u = ((left - x) * by - (row - y) * bx) / det;
          let w = ((row - y) * ax - (left - x) * ay) / det;
          for (let col = left; col <= right; col++, u += by / det, w -= ay / det) {
            if (Math.abs(u) > 1 || Math.abs(w) > 1) continue;
            const p = row * size + col, d = z + u * v[a + 2] + w * v[b + 2];
            if (d <= depth[p]) continue;
            depth[p] = d;
            image.data[p * 4] = shade;
            image.data[p * 4 + 1] = shade + 1;
            image.data[p * 4 + 2] = shade + 4;
            image.data[p * 4 + 3] = 255;
          }
        }
      }
    }
    ctx.putImageData(image, 0, 0);
  };
}

async function read(url: string, signal: AbortSignal, limit: number) {
  const res = await fetch(url, { signal, credentials: "omit", redirect: "error" });
  if (res.status === 429) throw res;
  if (!res.ok || !res.body) return null;
  const reader = res.body.getReader(), decoder = new TextDecoder();
  let text = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) return JSON.parse(text + decoder.decode());
    limit -= value.byteLength;
    if (limit < 0) { await reader.cancel(); return null; }
    text += decoder.decode(value, { stream: true });
  }
}

async function load(id: number, signal: AbortSignal) {
  const cached = cache.get(id);
  if (cached) return cached;
  const meta = await read(`https://thumbnails.roblox.com/v1/asset-thumbnail-animated?assetId=${id}`, signal, 8192);
  if (signal.aborted || meta?.targetId !== id || meta.state !== "Completed" || typeof meta.imageUrl !== "string") return null;
  const data = await read(hashUrl(meta.imageUrl), signal, 4 * 1024 * 1024);
  if (signal.aborted) return null;
  const clip = prepare(data?.frames);
  if (clip) {
    if (cache.size >= 4) cache.delete(cache.keys().next().value!);
    cache.set(id, clip);
  }
  return clip;
}

export async function playEmote(host: HTMLElement, assetId: number, signal: AbortSignal): Promise<boolean> {
  if (!Number.isSafeInteger(assetId) || assetId <= 0 || signal.aborted || !host.isConnected) return false;
  let clip;
  try { clip = await load(assetId, signal); }
  catch (error) {
    if (!signal.aborted && (error as Response)?.status === 429) throw error;
    return false;
  }
  if (!clip || signal.aborted || !host.isConnected) return false;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.min(420, Math.ceil(host.clientWidth * 2));
  canvas.style.cssText = "display:block;width:100%;height:100%;object-fit:contain;pointer-events:none";
  canvas.setAttribute("aria-hidden", "true");
  const ctx = canvas.getContext("2d");
  if (!canvas.width || !ctx) return false;
  const draw = renderer(ctx, clip);
  draw(0);
  host.append(canvas);
  const start = performance.now(), count = clip.poses.length / stride;
  let handle = 0, last = 0;
  const stop = () => {
    signal.removeEventListener("abort", stop);
    cancelAnimationFrame(handle);
    canvas.remove();
  };
  const tick = (now: number) => {
    if (signal.aborted || !canvas.isConnected) return stop();
    const index = Math.floor(Math.max(0, now - start) * fps / 1000) % count;
    if (index !== last) { draw(index); last = index; }
    handle = requestAnimationFrame(tick);
  };
  signal.addEventListener("abort", stop, { once: true });
  handle = requestAnimationFrame(tick);
  return true;
}
