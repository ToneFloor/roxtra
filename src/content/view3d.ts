// Roxtra 3D avatar viewer, built as its own ES module bundle (content/view3d.js) and imported on demand by the
// content scripts that need it (see shared/view3dLoader.ts). One export that matters: mountViewer(container, source).
//   source = a render body (POST avatar.roblox.com/v1/avatar/render, thumbnailType "3d", needs the viewer's session)
//            or a ready thumbnail-3d JSON URL / hash (camera, aabb, obj, mtl, textures).
// Small hand-written WebGL viewer, no three.js. Route notes: docs/port/specs/avatar3d.md.
// Rendering rules: no idle GPU use (the loop runs only while something moves AND the view is on screen AND the tab is
// visible), DPR capped at 2, context loss recovers, sessions cache one render per avatar definition.
import { renderAvatar, failWhy } from "../shared/avatarRender";
import { h, injectStyle } from "../shared/dom";
import {
  Avatar3dError, definitionKey, fitDistance, hashUrl, initialOrbit, parseMtl, parseObj,
  type Material, type Mesh, type RenderBody, type Thumb3d,
} from "../shared/avatar3d";
import type { PreviewCam } from "../shared/thumbcam";

export { Avatar3dError };
export type ViewerSource = RenderBody | string;
export type ViewerOpts = {
  /** Passive card thumbnail with no toolbar or focus target. */
  preview?: boolean;
  /** Turn slowly while idle. Default: on, off when the system asks for reduced motion. */
  autoRotate?: boolean;
  /** On Roblox's 429: show a countdown and a "Try again" button inside the container (default) instead of failing `ready`. */
  rateLimitUi?: boolean;
  /** Fixed thumbnail-style camera (the profile thumbnail "camera creator"): replaces the orbit until set to null. */
  camera?: PreviewCam | null;
  /** Avatar editor: keep the OBJ groups apart (handle.parts / setPartMatrix / setHighlight). */
  parts?: boolean;
  /** No toolbar under the model (the caller draws its own); the canvas stays focusable. */
  bare?: boolean;
  /** Start from this orbit (a re-built model keeps the angle the user had). */
  orbit?: Orbit | null;
};
export type Orbit = { yaw: number; pitch: number; zoom: number };
export type PartInfo = { name: string; min: [number, number, number]; max: [number, number, number]; center: [number, number, number]; tris: number };
export type ViewerHandle = {
  /** OBJ groups of the model (only with opts.parts; empty until ready). */
  parts(): PartInfo[];
  /** World transform (4x4 column-major) applied to one group when drawn; null = as Roblox built it. Redraws once. */
  setPartMatrix(name: string, m: ArrayLike<number> | null): void;
  /** Lighten one group a little (the selected accessory); null = none. */
  setHighlight(name: string | null): void;
  /** World point -> CSS px inside the canvas [x, y, depth -1..1]; null behind the camera or before the first frame. */
  project(x: number, y: number, z: number): [number, number, number] | null;
  /** Roblox's thumbnail camera position (the avatar faces it), if the model had one. */
  cameraPos(): [number, number, number] | null;
  orbit(): Orbit;
  /** Called after every drawn frame (overlays such as a gizmo follow the model). */
  onDraw: (() => void) | null;
  /** A click / tap on the canvas that did not turn the model (CSS px inside the canvas). */
  onTap: ((x: number, y: number) => void) | null;
  /** Resolves with the first drawn frame; rejects with Avatar3dError (login / nowebgl / rate / error). */
  ready: Promise<void>;
  resetView(): void;
  /** Switch the fixed camera (null = back to the free orbit). Redraws once; no render request. */
  setCamera(cam: PreviewCam | null): void;
  destroy(): void;
};

const CSS = `
.rx-v3d{position:relative;overflow:hidden;color:var(--rx-text);
 background:var(--rx-surface-3)}
.rx-v3d canvas{display:block;width:100%;height:100%;cursor:grab;touch-action:none;outline:none}
.rx-v3d canvas:active{cursor:grabbing}
.rx-v3d canvas:focus-visible{box-shadow:inset 0 0 0 2px var(--rx-emph)}
.rx-v3d .rx-3d-bar{position:absolute;left:10px;right:10px;bottom:10px;display:flex;gap:8px;align-items:center;pointer-events:none}
.rx-v3d .rx-3d-bar>*{pointer-events:auto}
.rx-v3d .rx-3d-hint{font:12px var(--rx-font);color:var(--rx-text-muted);flex:1}
.rx-v3d:is(.rx-stage,.rx-i3d-stage){container-type:inline-size}
@container (width < 440px){
 .rx-v3d:is(.rx-stage,.rx-i3d-stage) canvas{height:calc(100% - 42px)}
 .rx-v3d .rx-3d-bar{justify-content:center}
 .rx-v3d .rx-3d-hint{display:none}
}
.rx-v3d .rx-3d-msg{position:absolute;inset:0;display:flex;flex-direction:column;gap:10px;align-items:center;justify-content:center;opacity:.8;text-align:center;padding:12px;font:13px var(--rx-font)}
.rx-v3d .rx-v3d-btn{cursor:pointer;border:1px solid var(--rx-line-strong);background:var(--rx-surface-2);color:inherit;border-radius:var(--rx-r3);padding:4px 11px;font:600 12px var(--rx-font)}
.rx-v3d .rx-v3d-btn:hover:not(:disabled){border-color:var(--rx-emph)}
.rx-v3d .rx-v3d-btn:disabled{opacity:.5;cursor:default}
.rx-v3d .rx-v3d-btn[aria-pressed=true]{border-color:var(--rx-emph)}
`;

// ── Roblox side: render route + CDN ──────────────────────────────────────────

async function cdnText(hash: string): Promise<string> {
  const r = await fetch(hashUrl(hash), { credentials: "omit" });
  if (!r.ok) throw new Avatar3dError("error", `cdn ${r.status}`);
  return r.text();
}
async function loadImage(hash: string): Promise<HTMLImageElement | null> {
  try {
    const r = await fetch(hashUrl(hash), { credentials: "omit" });
    if (!r.ok) return null;
    const url = URL.createObjectURL(await r.blob());
    const img = new Image();
    img.src = url;
    await img.decode().finally(() => URL.revokeObjectURL(url));
    return img;
  } catch { return null; }
}

/** Session cache, one entry per avatar definition: shared by every viewer in this page, so re-opening costs nothing. */
type Entry<T> = { p: Promise<T>; users: number; cancelled: boolean; done: boolean };
const manifests = new Map<string, Entry<Thumb3d>>();
type Scene = { mesh: Mesh; mats: Map<string, Material>; imgs: Map<string, HTMLImageElement | null>; camera?: Thumb3d["camera"] };
const scenes = new Map<string, Promise<Scene>>();
const MAX_SCENES = 6;
/** Render requests go one at a time (a double click or a quick source switch never fires two at once). */
let renderChain: Promise<unknown> = Promise.resolve();

// Finished render -> model JSON URL, per tab (sessionStorage), so a reload or the next item page with the same look asks Roblox nothing.
const TAB = "rx.v3d.done";
const tabCache = (): Record<string, string> => { try { return JSON.parse(sessionStorage.getItem(TAB) ?? "{}") ?? {}; } catch { return {}; } };
function remember(key: string, url: string) {
  try { const c = tabCache(); delete c[key]; c[key] = url; const ks = Object.keys(c); for (const k of ks.slice(0, Math.max(0, ks.length - 40))) delete c[k]; sessionStorage.setItem(TAB, JSON.stringify(c)); } catch { /* storage blocked */ }
}
const manifestJson = async (url: string): Promise<Thumb3d> => { const j = JSON.parse(await cdnText(url)) as Thumb3d; if (!j?.obj) throw new Avatar3dError("error", "no obj"); return j; };

async function renderThumb(body: RenderBody, e: { cancelled: boolean }): Promise<Thumb3d> {
  const dk = definitionKey(body), hit = tabCache()[dk];
  if (hit) { try { return await manifestJson(hit); } catch { /* expired: build it again */ } }
  const r = await renderAvatar(body, () => e.cancelled); // shared/avatarRender.ts: one render call for every ROXTRA picture
  if (!("url" in r)) {
    if (r.fail === "login") throw new Avatar3dError("login");
    if (r.fail === "rate") throw new Avatar3dError("rate", "rate limited", r.retryAfter || 30);
    throw new Avatar3dError("error", `render ${failWhy(r)}`);
  }
  if (e.cancelled) throw new Avatar3dError("error", "cancelled");
  const j = await manifestJson(r.url);
  remember(dk, r.url);
  return j;
}

function manifestFor(source: ViewerSource): { entry: Entry<Thumb3d>; release: () => void } {
  const key = typeof source === "string" ? `url:${source}` : `def:${definitionKey(source)}`;
  let entry = manifests.get(key);
  if (!entry || entry.cancelled) {
    const e: Entry<Thumb3d> = { p: null as unknown as Promise<Thumb3d>, users: 0, cancelled: false, done: false };
    e.p = typeof source === "string"
      ? manifestJson(source)
      : (() => { const p = renderChain.catch(() => {}).then(() => renderThumb(source, e)); renderChain = p; return p; })();
    e.p.then(() => { e.done = true; }, () => { if (manifests.get(key) === e) manifests.delete(key); });
    manifests.set(key, e);
    entry = e;
  }
  entry.users++;
  const e = entry;
  let released = false;
  // the poll loop stops when nobody is waiting for this render any more (closing the viewer must not burn the rate limit)
  return { entry: e, release: () => { if (released) return; released = true; if (--e.users <= 0 && !e.done) { e.cancelled = true; if (manifests.get(key) === e) manifests.delete(key); } } }; // a finished render stays cached for the visit
}

async function buildScene(t: Thumb3d, byGroup = false): Promise<Scene> {
  const [objText, mtlText] = await Promise.all([cdnText(t.obj), t.mtl ? cdnText(t.mtl) : Promise.resolve("")]);
  const mesh = parseObj(objText, undefined, byGroup);
  if (!mesh.tris) throw new Avatar3dError("error", "empty mesh");
  const mats = parseMtl(mtlText);
  const maps = [...new Set([...mats.values()].map((m) => m.map).filter((x): x is string => !!x))];
  const imgs = new Map(await Promise.all(maps.map(async (m) => [m, await loadImage(m)] as const)));
  return { mesh, mats, imgs, camera: t.camera };
}
function sceneFor(t: Thumb3d, byGroup = false): Promise<Scene> {
  const key = byGroup ? t.obj + "#g" : t.obj;
  let p = scenes.get(key);
  if (p) { scenes.delete(key); scenes.set(key, p); return p; } // refresh LRU order
  p = buildScene(t, byGroup);
  scenes.set(key, p);
  p.catch(() => { if (scenes.get(key) === p) scenes.delete(key); });
  while (scenes.size > MAX_SCENES) scenes.delete(scenes.keys().next().value!);
  return p;
}

// ── tiny mat4 (column-major) ─────────────────────────────────────────────────
type M4 = Float32Array;
const persp = (fovy: number, asp: number, n: number, f: number): M4 => {
  const t = 1 / Math.tan(fovy / 2), m = new Float32Array(16);
  m[0] = t / asp; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = (2 * f * n) / (n - f);
  return m;
};
function lookAt(e: number[], c: number[]): M4 {
  let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2];
  const zl = Math.hypot(zx, zy, zz) || 1; zx /= zl; zy /= zl; zz /= zl;
  let xx = zz, xy = 0, xz = -zx; // up (0,1,0) × z
  const xl = Math.hypot(xx, xy, xz) || 1; xx /= xl; xy /= xl; xz /= xl;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
    -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
}

// ── shaders ──────────────────────────────────────────────────────────────────
// Lighting: a hemisphere term in WORLD space (sky above, warm ground below), a key light and a cool fill fixed to the
// CAMERA (so the side you look at is always lit while you turn the model), plus a faint rim. Two-sided: normals flip
// toward the viewer, so thin cloth lights correctly from both sides. Output is premultiplied alpha.
const VS = `attribute vec3 p;attribute vec3 n;attribute vec2 uv;attribute vec3 col;
uniform mat4 proj;uniform mat4 view;uniform mat4 model;
varying vec3 vnw;varying vec3 vnv;varying vec3 vpos;varying vec2 vuv;varying vec3 vcol;
void main(){vec4 vp=view*(model*vec4(p,1.));vec3 nw=mat3(model)*n;vpos=vp.xyz;vnw=nw;vnv=mat3(view)*nw;vuv=uv;vcol=col;gl_Position=proj*vp;}`;
const FS = `precision mediump float;
varying vec3 vnw;varying vec3 vnv;varying vec3 vpos;varying vec2 vuv;varying vec3 vcol;
uniform sampler2D tex;uniform float useTex;uniform vec3 kd;uniform float alpha;uniform float cutoff;uniform float hl;
void main(){
 vec4 b=useTex>.5?texture2D(tex,vuv):vec4(1.);
 float a=b.a*alpha;if(a<cutoff)discard;
 vec3 N=normalize(vnv),W=normalize(vnw),V=normalize(-vpos);
 if(dot(N,V)<0.){N=-N;W=-W;}
 vec3 amb=mix(vec3(.46,.42,.40),vec3(.74,.78,.86),W.y*.5+.5);
 float key=max(dot(N,normalize(vec3(-.45,.62,.75))),0.);
 float fill=max(dot(N,normalize(vec3(.85,.12,.35))),0.);
 // a textured part is Roblox's baked composite (clothing over body colour): use it as is, like Roblox's own viewer;
 // only untextured parts take the material colour (Kd) and vertex colour.
 float rim=pow(1.-max(dot(N,V),0.),3.);
 vec3 light=amb+vec3(1.,.96,.9)*key*.62+vec3(.5,.58,.8)*fill*.2+vec3(rim*.1);
 vec3 base=useTex>.5?b.rgb:kd*vcol;
 vec3 c=mix(min(base*light*.94,vec3(1.)),vec3(1.,.97,.92),hl*.18);
 gl_FragColor=vec4(c*a,a);}`;
const BVS = `attribute vec2 q;uniform mat4 proj;uniform mat4 view;uniform vec3 ctr;uniform vec2 rad;varying vec2 vq;
void main(){vq=q;gl_Position=proj*view*vec4(ctr.x+q.x*rad.x,ctr.y,ctr.z+q.y*rad.y,1.);}`;
const BFS = `precision mediump float;varying vec2 vq;uniform float strength;
void main(){float d=length(vq);float a=(1.-smoothstep(.1,1.,d));a*=a*strength;gl_FragColor=vec4(0.,0.,0.,a);}`;

type GL = WebGLRenderingContext;
function compile(gl: GL, vs: string, fs: string, attribs: string[]): WebGLProgram {
  const sh = (t: number, s: string) => { const x = gl.createShader(t)!; gl.shaderSource(x, s); gl.compileShader(x); return x; };
  const p = gl.createProgram()!;
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
  attribs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Avatar3dError("nowebgl", "shader link failed");
  return p;
}
const isPot = (n: number) => (n & (n - 1)) === 0;
const nextPot = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(1, n)));

type Draw = { buf: WebGLBuffer; col: WebGLBuffer | null; count: number; mat: Material; tex: WebGLTexture | null; ctr: [number, number, number]; blendIt: boolean; group: string };
const IDENT = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
type Res = {
  prog: WebGLProgram; bprog: WebGLProgram; quad: WebGLBuffer; draws: Draw[]; texs: WebGLTexture[];
  u: Record<string, WebGLUniformLocation | null>; bu: Record<string, WebGLUniformLocation | null>;
};

function buildRes(gl: GL, v2: boolean, scene: Scene): Res {
  const prog = compile(gl, VS, FS, ["p", "n", "uv", "col"]);
  const bprog = compile(gl, BVS, BFS, ["q"]);
  const loc = (pr: WebGLProgram, names: string[]) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(pr, n)]));
  const u = loc(prog, ["proj", "view", "model", "tex", "useTex", "kd", "alpha", "cutoff", "hl"]);
  const bu = loc(bprog, ["proj", "view", "ctr", "rad", "strength"]);
  gl.useProgram(prog);
  gl.uniform1i(u.tex, 0);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  const aniso = gl.getExtension("EXT_texture_filter_anisotropic") as { TEXTURE_MAX_ANISOTROPY_EXT: number; MAX_TEXTURE_MAX_ANISOTROPY_EXT: number } | null;
  const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  const texOf = new Map<string, WebGLTexture>(), texs: WebGLTexture[] = [];
  for (const [hash, img] of scene.imgs) {
    if (!img) continue;
    let src: TexImageSource = img;
    if (!v2 && !(isPot(img.naturalWidth) && isPot(img.naturalHeight))) { // WebGL1: mipmaps and repeat need power-of-two sizes
      const c = document.createElement("canvas");
      c.width = Math.min(maxTex, nextPot(img.naturalWidth)); c.height = Math.min(maxTex, nextPot(img.naturalHeight));
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      src = c;
    }
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number));
    texOf.set(hash, t); texs.push(t);
  }
  const draws: Draw[] = scene.mesh.batches.map((b) => {
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, b.data, gl.STATIC_DRAW);
    let col: WebGLBuffer | null = null;
    if (b.colors) { col = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, col); gl.bufferData(gl.ARRAY_BUFFER, b.colors, gl.STATIC_DRAW); }
    const mat = scene.mats.get(b.material) ?? { kd: [0.8, 0.8, 0.8] as [number, number, number], d: 1 };
    let cx = 0, cy = 0, cz = 0;
    for (let i = 0; i < b.count; i++) { cx += b.data[i * 8]; cy += b.data[i * 8 + 1]; cz += b.data[i * 8 + 2]; }
    return { buf, col, count: b.count, mat, tex: mat.map ? texOf.get(mat.map) ?? null : null, ctr: [cx / b.count, cy / b.count, cz / b.count], blendIt: mat.d < 0.99, group: b.group ?? "" };
  });
  const quad = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
  return { prog, bprog, quad, draws, texs, u, bu };
}

// ── the viewer ───────────────────────────────────────────────────────────────
const FOVY = (30 * Math.PI) / 180;
const PITCH_MIN = -0.45, PITCH_MAX = 1.25, ZOOM_MIN = 0.3, ZOOM_MAX = 3;
const AUTO_MS = 20_000; // auto-rotate stops by itself after this long (no endless GPU use)

export function mountViewer(box: HTMLElement, source: ViewerSource, opts: ViewerOpts = {}): ViewerHandle {
  injectStyle("rx-v3d-css", CSS);
  box.classList.add("rx-v3d");
  const ac = new AbortController();
  const sig = { signal: ac.signal };
  let destroyed = false, release: (() => void) | null = null;
  let raf = 0, cleanupGl: (() => void) | null = null, loseCtx = () => {};
  let pendingCam: PreviewCam | null = opts.camera ?? null; // set before the model is ready: applied on the first frame
  const msg = (text: string, ...extra: Node[]) => box.replaceChildren(h("div", { class: "rx-3d-msg", role: "status" }, text, ...extra));
  const partM = new Map<string, Float32Array>();
  let hl: string | null = null, pv: { proj: Float32Array; view: Float32Array; w: number; h: number } | null = null;
  let partList: PartInfo[] = [], redrawFn = () => {}, orbitFn = (): Orbit => ({ yaw: 0, pitch: 0, zoom: 1 }), camPos: [number, number, number] | null = null;
  const handle: ViewerHandle = {
    ready: null as unknown as Promise<void>,
    resetView: () => {},
    setCamera: (c) => { pendingCam = c; },
    parts: () => partList,
    setPartMatrix: (name, m) => { if (m) partM.set(name, new Float32Array(m)); else partM.delete(name); redrawFn(); },
    setHighlight: (name) => { hl = name; redrawFn(); },
    project: (x, y, z) => {
      if (!pv) return null;
      const P = pv.proj, V = pv.view, e = [x, y, z, 1], vw = [0, 0, 0, 0], c = [0, 0, 0, 0];
      for (let r = 0; r < 4; r++) vw[r] = V[r] * e[0] + V[4 + r] * e[1] + V[8 + r] * e[2] + V[12 + r];
      for (let r = 0; r < 4; r++) c[r] = P[r] * vw[0] + P[4 + r] * vw[1] + P[8 + r] * vw[2] + P[12 + r] * vw[3];
      if (c[3] <= 1e-6) return null;
      return [(c[0] / c[3] * 0.5 + 0.5) * pv.w, (0.5 - c[1] / c[3] * 0.5) * pv.h, c[2] / c[3]];
    },
    cameraPos: () => camPos,
    orbit: () => orbitFn(),
    onDraw: null,
    onTap: null,
    destroy: () => {
      if (destroyed) return;
      destroyed = true; ac.abort(); cancelAnimationFrame(raf); release?.(); cleanupGl?.(); loseCtx();
    },
  };
  handle.ready = (async () => {
    const canvas = h("canvas", { tabindex: "0", "aria-label": "3D avatar. Drag or use arrow keys to rotate, scroll or +/- to zoom, double-click to reset." }) as HTMLCanvasElement;
    const glOpts: WebGLContextAttributes = { antialias: true, alpha: true, premultipliedAlpha: true, depth: true };
    let v2 = true;
    let gl = canvas.getContext("webgl2", glOpts) as unknown as GL | null;
    if (!gl) { v2 = false; gl = canvas.getContext("webgl", glOpts) as GL | null; }
    if (!gl) throw new Avatar3dError("nowebgl");
    const GLX = gl;
    loseCtx = () => { try { GLX.getExtension("WEBGL_lose_context")?.loseContext(); } catch { /* already gone */ } };
    const rateUi = opts.rateLimitUi !== false;

    // 1) model data (cached per avatar definition); rate limits wait for a click when the UI is ours
    let scene: Scene;
    for (;;) {
      msg(typeof source === "string" ? "Loading 3D model…" : "Asking Roblox to build the 3D model…");
      const m = manifestFor(source);
      release = m.release;
      try {
        const manifest = await m.entry.p;
        if (destroyed) throw new Avatar3dError("error", "cancelled");
        scene = await sceneFor(manifest, !!opts.parts);
        break;
      } catch (e) {
        m.release(); release = null;
        if (destroyed) throw new Avatar3dError("error", "cancelled");
        if (e instanceof Avatar3dError && e.kind === "rate" && rateUi) { await rateWait(e.retryAfter); continue; }
        if (e instanceof Avatar3dError) throw e;
        throw new Avatar3dError("error", String((e as Error)?.message ?? e));
      }
    }
    if (destroyed) throw new Avatar3dError("error", "cancelled");

    // 2) GL resources (rebuilt after a context loss)
    let res = buildRes(GLX, v2, scene);
    GLX.enable(GLX.DEPTH_TEST);
    GLX.enable(GLX.BLEND);
    GLX.blendFunc(GLX.ONE, GLX.ONE_MINUS_SRC_ALPHA);
    GLX.clearColor(0, 0, 0, 0);

    const mesh = scene.mesh;
    const o0 = initialOrbit(mesh, scene.camera);
    const ext = { x: mesh.max.x - mesh.min.x, y: mesh.max.y - mesh.min.y, z: mesh.max.z - mesh.min.z };
    const st = { yaw: opts.orbit?.yaw ?? o0.yaw, pitch: opts.orbit?.pitch ?? o0.pitch, zoom: opts.orbit?.zoom ?? 1, vy: 0, vp: 0 };
    orbitFn = () => ({ yaw: st.yaw, pitch: st.pitch, zoom: st.zoom });
    const cp0 = scene.camera?.position;
    camPos = cp0 && Number.isFinite(cp0.x) ? [cp0.x, cp0.y, cp0.z] : null;
    if (opts.parts) {
      const by = new Map<string, PartInfo>();
      for (const b of mesh.batches) {
        const name = b.group ?? "";
        let p = by.get(name);
        if (!p) by.set(name, p = { name, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], center: [0, 0, 0], tris: 0 });
        p.tris += b.count / 3;
        for (let i = 0; i < b.count; i++) for (let k = 0; k < 3; k++) { const v = b.data[i * 8 + k]; if (v < p.min[k]) p.min[k] = v; if (v > p.max[k]) p.max[k] = v; }
      }
      partList = [...by.values()].map((p) => ({ ...p, center: [(p.min[0] + p.max[0]) / 2, (p.min[1] + p.max[1]) / 2, (p.min[2] + p.max[2]) / 2] }));
    }
    let frames = 0, lost = false, visible = true, dragging = false;
    type Anim = { t0: number; from: { yaw: number; pitch: number; zoom: number }; to: { yaw: number; pitch: number; zoom: number } };
    let anim: Anim | null = null;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let auto = opts.autoRotate ?? !reduce;
    let autoUntil = performance.now() + AUTO_MS;
    let last = 0;

    const draw = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const w = Math.min(2048, Math.max(1, Math.round(canvas.clientWidth * dpr))), hh = Math.min(2048, Math.max(1, Math.round(canvas.clientHeight * dpr)));
      if (canvas.width !== w || canvas.height !== hh) { canvas.width = w; canvas.height = hh; }
      GLX.viewport(0, 0, w, hh);
      GLX.clear(GLX.COLOR_BUFFER_BIT | GLX.DEPTH_BUFFER_BIT);
      const asp = w / hh;
      // a tilted camera (Roblox's thumbnail angle looks down a little) brings the top of the box nearer the lens, so the fit
      // margin grows with the tilt: otherwise the head is cut off at the top (seen live on item try-on, 2026-12-19)
      let fovy = FOVY, dist = fitDistance(mesh.min, mesh.max, FOVY, asp, 1.18 + Math.abs(st.pitch) * 0.9) * st.zoom, c = o0.center, yaw = st.yaw, pitch = st.pitch;
      const cam = pendingCam;
      if (cam) {
        // thumbnail framing (RoGold og): the bounding sphere of the body, or of the head for a headshot, filling the field of view
        const hh2 = ext.y * 0.22, hw = hh2 * 0.6;
        const box = cam.framing === "headshot"
          ? { min: { x: o0.center.x - hw, y: mesh.max.y - hh2, z: o0.center.z - hw }, max: { x: o0.center.x + hw, y: mesh.max.y, z: o0.center.z + hw } }
          : { min: mesh.min, max: mesh.max };
        c = { x: (box.min.x + box.max.x) / 2, y: (box.min.y + box.max.y) / 2, z: (box.min.z + box.max.z) / 2 };
        const radius = Math.hypot(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z) / 2;
        fovy = (cam.fov * Math.PI) / 180;
        dist = (radius / Math.max(1e-6, Math.sin(fovy / 2))) * cam.distanceScale;
        yaw = o0.yaw + (cam.yaw * Math.PI) / 180; pitch = (cam.pitch * Math.PI) / 180;
        canvas.dataset.fov = String(cam.fov); canvas.dataset.camYaw = String(cam.yaw); canvas.dataset.framing = cam.framing; canvas.dataset.camDist = String(cam.distanceScale);
      }
      const cp = Math.cos(pitch);
      const eye = [c.x + dist * cp * Math.sin(yaw), c.y + dist * Math.sin(pitch), c.z + dist * cp * Math.cos(yaw)];
      const view = lookAt(eye, [c.x, c.y, c.z]);
      const proj = persp(fovy, asp, o0.size * 0.05, o0.size * 30 + dist);

      // soft ground shadow under the model (drawn first, no depth write)
      const r = Math.min(Math.max(ext.x * 0.55, o0.size * 0.22), o0.size * 0.45);
      GLX.useProgram(res.bprog);
      GLX.uniformMatrix4fv(res.bu.proj, false, proj); GLX.uniformMatrix4fv(res.bu.view, false, view);
      GLX.uniform3f(res.bu.ctr, c.x, mesh.min.y + o0.size * 0.004, c.z);
      GLX.uniform2f(res.bu.rad, r, Math.max(ext.z * 0.9, r * 0.8));
      GLX.uniform1f(res.bu.strength, 0.4 * Math.max(0, Math.min(1, 1 + st.pitch * 4)));
      GLX.depthMask(false);
      GLX.bindBuffer(GLX.ARRAY_BUFFER, res.quad);
      for (let i = 1; i < 4; i++) GLX.disableVertexAttribArray(i);
      GLX.enableVertexAttribArray(0);
      GLX.vertexAttribPointer(0, 2, GLX.FLOAT, false, 0, 0);
      GLX.drawArrays(GLX.TRIANGLES, 0, 6);

      // model: opaque batches first, then see-through ones far to near
      GLX.useProgram(res.prog);
      GLX.uniformMatrix4fv(res.u.proj, false, proj); GLX.uniformMatrix4fv(res.u.view, false, view);
      for (let i = 0; i < 3; i++) GLX.enableVertexAttribArray(i);
      const depthOf = (d: Draw) => view[2] * d.ctr[0] + view[6] * d.ctr[1] + view[10] * d.ctr[2] + view[14]; // view-space z (more negative = farther)
      const opaque = res.draws.filter((d) => !d.blendIt);
      const clear = res.draws.filter((d) => d.blendIt).sort((a, b) => depthOf(a) - depthOf(b));
      for (const d of [...opaque, ...clear]) {
        GLX.bindBuffer(GLX.ARRAY_BUFFER, d.buf);
        GLX.vertexAttribPointer(0, 3, GLX.FLOAT, false, 32, 0);
        GLX.vertexAttribPointer(1, 3, GLX.FLOAT, false, 32, 12);
        GLX.vertexAttribPointer(2, 2, GLX.FLOAT, false, 32, 24);
        if (d.col) { GLX.enableVertexAttribArray(3); GLX.bindBuffer(GLX.ARRAY_BUFFER, d.col); GLX.vertexAttribPointer(3, 3, GLX.FLOAT, false, 0, 0); }
        else { GLX.disableVertexAttribArray(3); GLX.vertexAttrib3f(3, 1, 1, 1); }
        GLX.uniform3fv(res.u.kd, d.mat.kd);
        GLX.uniform1f(res.u.alpha, d.mat.d);
        GLX.uniform1f(res.u.cutoff, d.blendIt ? 0.02 : 0.5);
        GLX.uniform1f(res.u.useTex, d.tex ? 1 : 0);
        GLX.uniformMatrix4fv(res.u.model, false, partM.get(d.group) ?? IDENT);
        GLX.uniform1f(res.u.hl, hl !== null && d.group === hl ? 1 : 0);
        GLX.bindTexture(GLX.TEXTURE_2D, d.tex);
        GLX.depthMask(!d.blendIt);
        GLX.drawArrays(GLX.TRIANGLES, 0, d.count);
      }
      GLX.depthMask(true);
      canvas.dataset.frames = String(++frames);
      canvas.dataset.yaw = st.yaw.toFixed(3);
      canvas.dataset.pitch = st.pitch.toFixed(3);
      canvas.dataset.dist = dist.toFixed(3);
      canvas.dataset.zoom = st.zoom.toFixed(3);
      pv = { proj, view, w: canvas.clientWidth, h: canvas.clientHeight };
      try { handle.onDraw?.(); } catch { /* an overlay must never stop the viewer */ }
    };

    // render loop: runs only while something is moving AND the view is on screen AND the tab is visible
    // "Lighter visuals" (perf.lighter: content/lighter.css sets --rx-lite on :root, read once here): the idle turn only runs while the pointer is on the viewer
    const lite = getComputedStyle(document.documentElement).getPropertyValue("--rx-lite").trim() === "1";
    let pointed = false;
    if (lite) { box.addEventListener("pointerenter", () => { pointed = true; kick(); }, sig); box.addEventListener("pointerleave", () => { pointed = false; }, sig); }
    const moving = () => !pendingCam && (!!anim || Math.abs(st.vy) > 2e-5 || Math.abs(st.vp) > 2e-5 || (auto && !dragging && (!lite || pointed)));
    const canRun = () => visible && !document.hidden && !lost && !destroyed;
    const tick = (now: number) => {
      raf = 0;
      if (!canRun()) { last = 0; return; }
      const dt = last ? Math.min(now - last, 50) : 16;
      last = now;
      if (anim) {
        const k = Math.min(1, (now - anim.t0) / 320), e = 1 - (1 - k) ** 3;
        const dy = Math.atan2(Math.sin(anim.to.yaw - anim.from.yaw), Math.cos(anim.to.yaw - anim.from.yaw)); // shortest way round
        st.yaw = anim.from.yaw + dy * e; st.pitch = anim.from.pitch + (anim.to.pitch - anim.from.pitch) * e; st.zoom = anim.from.zoom + (anim.to.zoom - anim.from.zoom) * e;
        if (k >= 1) { st.yaw = anim.to.yaw; st.pitch = anim.to.pitch; st.zoom = anim.to.zoom; anim = null; }
      } else if (!dragging) {
        const f = Math.exp(-dt / 260);
        st.yaw += st.vy * dt; st.pitch += st.vp * dt; st.vy *= f; st.vp *= f;
        if (Math.abs(st.vy) < 2e-5) st.vy = 0;
        if (Math.abs(st.vp) < 2e-5) st.vp = 0;
        if (auto && !st.vy && !st.vp) {
          if (now > autoUntil) { auto = false; autoBtn.setAttribute("aria-pressed", "false"); autoBtn.textContent = "Auto-rotate"; }
          else st.yaw += 0.0005 * dt; // neutral idle turn (the pose is whatever Roblox rendered; only the camera moves)
        }
      }
      st.pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, st.pitch));
      draw();
      if (moving()) raf = requestAnimationFrame(tick);
      else last = 0;
    };
    const kick = () => { if (!raf && canRun() && (moving() || dirty)) { raf = requestAnimationFrame(tick); } };
    let dirty = false;
    const redraw = () => { dirty = true; if (!raf && canRun()) raf = requestAnimationFrame((t) => { dirty = false; tick(t); }); };
    redrawFn = redraw;

    const resetView = () => {
      st.vy = st.vp = 0;
      if (reduce) { st.yaw = o0.yaw; st.pitch = o0.pitch; st.zoom = 1; redraw(); }
      else { anim = { t0: performance.now(), from: { yaw: st.yaw, pitch: st.pitch, zoom: st.zoom }, to: { yaw: o0.yaw, pitch: o0.pitch, zoom: 1 } }; last = 0; if (!raf) raf = requestAnimationFrame(tick); }
    };
    handle.resetView = resetView;
    handle.setCamera = (cam) => { pendingCam = cam; st.vy = st.vp = 0; anim = null; redraw(); };

    // controls
    const autoBtn = h("button", { class: "rx-v3d-btn", type: "button", "aria-pressed": String(auto), onclick: () => {
      auto = !auto; autoUntil = performance.now() + AUTO_MS;
      autoBtn.setAttribute("aria-pressed", String(auto)); autoBtn.textContent = auto ? "Pause rotation" : "Auto-rotate";
      kick();
    } }, auto ? "Pause rotation" : "Auto-rotate");
    const resetBtn = h("button", { class: "rx-v3d-btn", type: "button", onclick: resetView }, "Reset view");

    const pts = new Map<number, { x: number; y: number }>();
    let pinch0 = 0, zoom0 = 1, lastMove = 0, lastTap = 0, tapMoved = false, downAt = 0, downX = 0, downY = 0;
    const clampZoom = (z: number) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));
    const pdist = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; };
    canvas.addEventListener("pointerdown", (e) => {
      canvas.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      anim = null; st.vy = st.vp = 0; lastMove = 0;
      if (pts.size === 1) { dragging = true; tapMoved = false; downAt = e.timeStamp; downX = e.clientX; downY = e.clientY; }
      else if (pts.size === 2) { pinch0 = pdist(); zoom0 = st.zoom; tapMoved = true; }
    }, sig);
    canvas.addEventListener("pointermove", (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (pts.size >= 2) { st.zoom = clampZoom(zoom0 * pinch0 / pdist()); redraw(); return; }
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 8) tapMoved = true;
      st.yaw -= dx * 0.01;
      st.pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, st.pitch + dy * 0.01));
      const dt = lastMove ? Math.max(1, e.timeStamp - lastMove) : 16;
      st.vy = 0.7 * st.vy + 0.3 * (-dx * 0.01 / dt); st.vp = 0.7 * st.vp + 0.3 * (dy * 0.01 / dt);
      lastMove = e.timeStamp;
      redraw();
    }, sig);
    const end = (e: PointerEvent) => {
      if (!pts.delete(e.pointerId)) return;
      if (pts.size === 0) {
        dragging = false;
        if (!lastMove || e.timeStamp - lastMove > 90) st.vy = st.vp = 0; // released after a pause: no fling
        autoUntil = performance.now() + AUTO_MS;
        // double tap (touch) resets; mouse uses dblclick
        if (e.pointerType === "touch" && e.type === "pointerup" && e.timeStamp - downAt < 300 && !tapMoved) {
          if (e.timeStamp - lastTap < 350) { lastTap = 0; resetView(); return; }
          lastTap = e.timeStamp;
        }
        if (handle.onTap && e.type === "pointerup" && !tapMoved && e.timeStamp - downAt < 500) {
          const r = canvas.getBoundingClientRect();
          try { handle.onTap(e.clientX - r.left, e.clientY - r.top); } catch { /* caller's problem */ }
        }
        last = 0; kick(); if (!raf) redraw();
      }
    };
    canvas.addEventListener("pointerup", end, sig);
    canvas.addEventListener("pointercancel", end, sig);
    canvas.addEventListener("dblclick", (e) => { e.preventDefault(); resetView(); }, sig);
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      st.zoom = clampZoom(st.zoom * Math.exp(e.deltaY * 0.0012));
      redraw();
    }, { passive: false, signal: ac.signal });
    canvas.addEventListener("keydown", (e) => {
      const k = e.key;
      if (k === "ArrowLeft") st.yaw += 0.15; else if (k === "ArrowRight") st.yaw -= 0.15;
      else if (k === "ArrowUp") st.pitch = Math.min(PITCH_MAX, st.pitch + 0.1); else if (k === "ArrowDown") st.pitch = Math.max(PITCH_MIN, st.pitch - 0.1);
      else if (k === "+" || k === "=") st.zoom = clampZoom(st.zoom / 1.15); else if (k === "-") st.zoom = clampZoom(st.zoom * 1.15);
      else if (k === "Home" || k === "0") { e.preventDefault(); resetView(); return; }
      else return;
      e.preventDefault(); redraw();
    }, sig);

    // context loss: recover the GPU resources from the CPU-side scene
    let lostTimer = 0;
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault(); lost = true; cancelAnimationFrame(raf); raf = 0;
      lostTimer = window.setTimeout(() => {
        if (!lost || destroyed) return;
        const again = h("button", { class: "rx-v3d-btn", type: "button", onclick: () => { handle.destroy(); const n = mountViewer(box, source, opts); handle.resetView = n.resetView; handle.destroy = n.destroy; } }, "Reload 3D view");
        box.replaceChildren(h("div", { class: "rx-3d-msg" }, "3D view paused (graphics context lost).", again));
      }, 5000);
    }, sig);
    canvas.addEventListener("webglcontextrestored", () => {
      clearTimeout(lostTimer);
      res = buildRes(GLX, v2, scene);
      GLX.enable(GLX.DEPTH_TEST); GLX.enable(GLX.BLEND); GLX.blendFunc(GLX.ONE, GLX.ONE_MINUS_SRC_ALPHA); GLX.clearColor(0, 0, 0, 0);
      lost = false; redraw(); kick();
    }, sig);

    // visibility
    const io = new IntersectionObserver(([en]) => {
      if (!box.isConnected) { handle.destroy(); return; }
      visible = en.isIntersecting; last = 0;
      if (visible) { redraw(); kick(); }
    });
    io.observe(box);
    const ro = new ResizeObserver(() => redraw()); // also covers "mounted before the card was in the page"
    ro.observe(canvas);
    document.addEventListener("visibilitychange", () => { last = 0; if (!document.hidden) { redraw(); kick(); } }, sig);
    cleanupGl = () => {
      io.disconnect(); ro.disconnect(); clearTimeout(lostTimer);
    };
    canvas.dataset.tris = String(mesh.tris);

    if (opts.preview) {
      canvas.tabIndex = -1;
      box.replaceChildren(canvas);
    } else if (opts.bare) box.replaceChildren(canvas);
    else box.replaceChildren(canvas, h("div", { class: "rx-3d-bar" },
      h("span", { class: "rx-3d-hint" }, "Drag to rotate, scroll or pinch to zoom, double-click to reset"), resetBtn, autoBtn));
    draw();
    kick();
  })();
  // a failed or cancelled mount frees what it took (the caller decides what to show)
  handle.ready.catch(handle.destroy);

  /** Countdown, then a "Try again" button; resolves on click. Never retries by itself (render calls are rate limited). */
  function rateWait(seconds: number): Promise<void> {
    return new Promise((resolve) => {
      let left = Math.max(1, Math.round(seconds || 30));
      const btn = h("button", { class: "rx-v3d-btn", type: "button", disabled: true, onclick: () => resolve() }, "Try again") as HTMLButtonElement;
      const line = h("span", null, "");
      const paint = () => { line.textContent = left > 0 ? `Roblox limits how often 3D models can be built. Try again in ${left} s.` : "Roblox is ready to build the 3D model again."; btn.disabled = left > 0; };
      paint();
      box.replaceChildren(h("div", { class: "rx-3d-msg", role: "status" }, line, btn));
      const t = window.setInterval(() => { left--; paint(); if (left <= 0 || destroyed) clearInterval(t); }, 1000);
      ac.signal.addEventListener("abort", () => { clearInterval(t); resolve(); });
    });
  }
  return handle;
}
