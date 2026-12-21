// The 3D preview: one avatar, one camera, drawn only while something moves. It takes orders over one port and has no buttons of its own.
// Adapted from RoAvatar (GPL-3.0) src/main.tsx and src/react/avatarPreview.tsx, https://github.com/steinann/RoAvatar. Modified for Roxtra.
import { Authentication, FLAGS, generateOutfitThumbnail, OutfitModel, OutfitRenderer, RBXRenderer, type Instance, type Vec3 } from "roavatar-renderer";
import type { Drawing, FromFrame, Kind, Options, ToFrame } from "../wire";
import { makeCamera } from "./camera";
import { getFile } from "./files";
import { makeLines } from "./lines";
import { lookAt } from "./pose";
import { makeScene } from "./scene";

const IDLE_MS = 20_000, FACE_MS = 10_000, GRAVITY = 196.2, JUMP = 50;
const ROBLOX = "https://www.roblox.com";
let port: MessagePort | null = null, options: Options = { effects: false, quality: false, mute: false, still: false, light: false };
const say = (m: FromFrame) => port?.postMessage(m);
const file = (p: string) => chrome.runtime.getURL(p);

// Firefox hands out buffers of its own world
const read = Response.prototype.arrayBuffer;
Response.prototype.arrayBuffer = async function () { return structuredClone(await read.call(this)); };
// every sound context is kept, so mute also stops a hat that is already playing
const sounds = new Set<AudioContext>(), Sound = window.AudioContext;
window.AudioContext = class extends Sound { constructor(o?: AudioContextOptions) { super(o); sounds.add(this); if (options.mute) void this.suspend(); } };
function mute(on: boolean): void {
  FLAGS.AUDIO_ENABLED = !on;
  for (const c of sounds) { if (c.state === "closed") sounds.delete(c); else void (on ? c.suspend() : c.resume()).catch(() => {}); }
}
// Draco (720 KB) unpacks some heads. The renderer waits for this function, so the file loads the first time one needs it.
type Draco = (o?: unknown) => Promise<unknown>;
const world = globalThis as { DracoDecoderModule?: Draco };
let draco: Promise<Draco> | null = null;
const lazyDraco: Draco = async (o) => (await (draco ??= new Promise<Draco>((ok, no) => {
  const s = document.createElement("script");
  s.src = "draco_decoder.js"; s.onerror = () => { draco = null; no(new Error("Draco did not load")); };
  s.onload = () => { const real = world.DracoDecoderModule!; world.DracoDecoderModule = lazyDraco; ok(real); };
  document.head.append(s);
})))(o);
world.DracoDecoderModule = lazyDraco;

function flags(o: Options): void {
  Object.assign(FLAGS, {
    UPDATE_SKELETON: true, ANIMATE_SKELETON: true, SHOW_SKELETON_HELPER: false, ENABLE_API_MESH_CACHE: true, ENABLE_API_RBX_CACHE: false, HIDE_LAYERED_CLOTHING: false, ENABLE_HSR: true, CACHE_HSR_HITS: true,
    ONLINE_ASSETS: false, ASSETS_PATH: file("avatar/assets/rbxasset/"), RIG_PATH: file("avatar/assets/"), USE_WORKERS: true, GET_WORKER_FUNC: () => new Worker(file("avatar/page/worker.js")), // its own blob: worker is not allowed here
    VERBOSE_LOGGING: false, LAYERED_CLOTHING_COOLDOWN: 0.25, FETCH_FUNC: getFile, API_REQUEST_RETRY: false, USE_POST_PROCESSING: o.effects, POST_PROCESSING_IS_DOUBLE_SIZE: o.effects, RBF_PATCH_ENABLED: !o.quality,
  });
}
const toModel = (l: Drawing): OutfitModel => {
  const m = new OutfitModel();
  m.fromJson({ avatarModel: { playerAvatarType: l.type, bodyColor3s: l.colors, scales: l.scales, assets: l.assets },
    avatarConfigurations: l.background ? { background: { backgroundAsset: { id: l.background, name: "Background", assetType: { id: 0, name: "Background" } } } } : undefined } as unknown as Parameters<OutfitModel["fromJson"]>[0]);
  return m;
};

async function start(first: Options): Promise<void> {
  options = first;
  flags(first); mute(first.mute);
  if (!await RBXRenderer.fullSetup(true, true, false)) throw new Error("This browser can't draw 3D (WebGL is off).");
  const scene = RBXRenderer.firstScene, canvas = RBXRenderer.getRendererElement();
  scene.wellLitDirectionalLightIntensity *= 2.25;
  if (!first.effects) { if (scene.directionalLight2) scene.directionalLight2.visible = false; scene.msaa = 0; }
  document.body.append(canvas);

  const auth = new Authentication(), camera = makeCamera(() => options.still), light = makeScene(() => options), lines = makeLines(scene.scene);
  let body: OutfitRenderer | null = null, anim = "idle", hold: number | null = null, until = 0, last = 0, asked = 0, drawn = false, locked = true, line: { id: number; kind: Kind } = { id: 0, kind: "position" };
  let up = -1, speed = 0, face = { since: -Infinity, at: [0, 0, 0] as Vec3 };
  const rig = (): Instance | undefined => body?.currentRig;
  light.set(null);

  /** Something moves for at least `ms` more. */
  function wake(ms: number): void { until = Math.max(until, performance.now() + ms); if (!asked && !document.hidden) asked = requestAnimationFrame(frame); }
  function jump(dt: number): void {
    const root = rig()?.FindFirstChild("HumanoidRootPart");
    if (up < 0 || !root) return;
    const before = up;
    up = Math.max(0, up + speed * dt); speed -= GRAVITY * dt;
    const place = (root.Prop("CFrame") as { clone(): { Position: Vec3 } }).clone();
    place.Position[1] += up - before;
    root.setProperty("CFrame", place);
    if (up === 0 && speed < 0) { up = -1; void body?.setMainAnimation(anim); } else if (speed < 0) void body?.setMainAnimation("fall");
  }
  /** Turn to the camera for ten seconds, in and out within a third of one. */
  const facing = (now: number): number => { const t = now - face.since; return t < 0 || t > FACE_MS || camera.now.view !== "free" ? 0 : Math.min(1, t / 350, (FACE_MS - t) / 350); };
  function frame(now: number): void {
    asked = 0;
    const dt = Math.min(0.1, last ? (now - last) / 1000 : 0), r = rig();
    last = now;
    const [w, h] = [window.innerWidth, window.innerHeight];
    if (w && h && (RBXRenderer.resolution[0] !== w || RBXRenderer.resolution[1] !== h)) RBXRenderer.setRendererSize(w, h);
    if (body && r) {
      const plain = camera.now.view === "free", moving = now < until && !(options.still && anim === "idle");
      body.backgroundRenderer.cameraAffectsRotation = !plain; body.backgroundRenderer.cameraAffectsTransparency = plain;
      if (locked && camera.byHand) body.centerCamera();
      jump(dt);
      const track = body.animatorW?.getCurrentAnimationTrack();
      if (hold !== null && track) track.setTime(Math.max(0, Math.min(0.999, hold)) * track.length);
      body.animateOnce(hold !== null || !moving ? 0 : dt);
      const eye = scene.camera.position.toArray() as Vec3;
      lookAt(r, face.at, facing(now));
      if (camera.now.view === "photo") lookAt(r, eye, light.face);
      if (facing(now) || light.face) { r.preRender(); RBXRenderer.addInstance(r, auth); }
      if (camera.tick(r)) until = Math.max(until, now + 50);
      lines(r, line.id, line.kind);
    }
    RBXRenderer.animateAll(false);
    if (now < until && !document.hidden) asked = requestAnimationFrame(frame); else last = 0;
  }

  function look(l: Drawing): void {
    const m = toModel(l);
    if (body) { body.setOutfitModel(m); wake(IDLE_MS); return; }
    body = new OutfitRenderer(auth, m);
    body.doCameraUpdate = body.doCameraUpdateOnLoad = false;
    body.backgroundRenderer.affectSceneLighting = options.effects;
    body.onSuccess.Connect(() => { void body?.setMainAnimation(anim); say({ t: "trouble", text: null }); wake(IDLE_MS); });
    body.onError.Connect(() => { say({ t: "trouble", text: "Some items could not be drawn. They may be deleted." }); wake(1000); });
    body.onRenderSuccess.Connect(() => { if (!drawn) { drawn = true; wake(500); requestAnimationFrame(() => say({ t: "drawn" })); } });
    // one broken item never keeps the whole preview away
    setTimeout(() => { if (!drawn && rig()) { drawn = true; wake(500); say({ t: "drawn" }); } }, 8000);
  }
  scene.compiledRenderDesc.Connect(() => wake(500));

  async function shot(n: number, size: number, type: string): Promise<void> {
    const [w, h] = RBXRenderer.resolution, half = options.effects ? 2 : 1, el = RBXRenderer.getRendererDom();
    let blob: Blob | null = null;
    if (el) {
      try {
        RBXRenderer.setRendererSize(Math.ceil(size / half), Math.ceil(size / half)); RBXRenderer.animateAll(false);
        blob = await new Promise<Blob | null>((ok) => el.toBlob(ok, `image/${type}`, 0.95)); // reads the picture before it returns
      } finally { RBXRenderer.setRendererSize(w, h); wake(200); }
    }
    say({ t: "file", n, file: blob });
  }
  let line2: Promise<unknown> = Promise.resolve(); // each picture needs a scene of its own: one at a time
  const picture = (n: number, l: Drawing, size: number) => line2 = line2.then(async () => {
    const r = await Promise.race([generateOutfitThumbnail(auth, toModel(l), [size, size], "webp", 0.8), new Promise<undefined>((ok) => { setTimeout(ok, 30_000); })]).catch(() => undefined);
    say({ t: "file", n, file: typeof r === "string" && r.startsWith("data:image/") ? await (await fetch(r)).blob() : null });
    wake(200);
  }).catch(() => say({ t: "file", n, file: null }));

  const away = (on: boolean) => { if (locked === on) { locked = !on; say({ t: "off", on }); } };
  // ── the user's hand ──
  let drag: number | null = null;
  canvas.addEventListener("pointerdown", (e) => { wake(IDLE_MS); if (e.button === 2 && camera.byHand) away(true); if (!camera.byHand && e.button === 0) { drag = e.clientX; canvas.setPointerCapture(e.pointerId); } });
  canvas.addEventListener("pointermove", (e) => { wake(IDLE_MS); if (drag !== null) { say({ t: "turn", yaw: (e.clientX - drag) * 0.4, distance: 0 }); drag = e.clientX; } }, { passive: true });
  for (const end of ["pointerup", "pointercancel"]) canvas.addEventListener(end, () => { drag = null; });
  canvas.addEventListener("wheel", (e) => { wake(2000); if (!camera.byHand) { e.preventDefault(); say({ t: "turn", yaw: 0, distance: Math.sign(e.deltaY) * 0.05 }); } }, { passive: false });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  const turnToYou = () => { face = { since: performance.now(), at: scene.camera.position.toArray() as Vec3 }; wake(FACE_MS + 100); };
  const hop = () => { if (up < 0 && camera.now.view === "free" && !options.still) { up = 0; speed = JUMP; void body?.setMainAnimation("jump"); wake(1500); } };
  canvas.addEventListener("dblclick", turnToYou);
  window.addEventListener("keydown", (e) => { if (e.key === " ") { e.preventDefault(); hop(); } });
  window.addEventListener("resize", () => wake(200));
  document.addEventListener("visibilitychange", () => { last = 0; wake(IDLE_MS); });

  handle = (m) => {
    switch (m.t) {
      case "look": look(m.look); break;
      case "anim": anim = m.name; hold = null; void body?.setMainAnimation(m.name); break;
      case "hold": hold = m.at; break;
      case "camera": camera.set(m.camera); break;
      case "lines": line = { id: m.id, kind: m.kind }; break;
      case "scene": light.set(m.scene); break;
      case "sunHere": light.here(m.which); break;
      case "center": away(false); break;
      case "jump": hop(); break;
      case "face": turnToYou(); break;
      case "options": {
        const worse = m.options.quality !== options.quality;
        options = m.options; mute(options.mute); FLAGS.RBF_PATCH_ENABLED = !options.quality; light.set(light.now);
        if (worse) for (const d of scene.renderDescs.values()) { const mesh = (d as { meshDesc?: { layerDesc?: unknown } }).meshDesc; if (mesh && "layerDesc" in mesh) mesh.layerDesc = undefined; } // fitted again
        break;
      }
      case "shot": void shot(m.n, m.size, m.type); break;
      case "picture": void picture(m.n, m.look, m.size); break;
    }
    wake(m.t === "camera" || m.t === "scene" || m.t === "lines" ? 1500 : IDLE_MS);
  };
}

let handle: ((m: ToFrame) => void) | null = null;
const early: ToFrame[] = [];
// The page around us hands over the port once, right after we loaded. Only roblox.com, only our parent.
window.addEventListener("message", (e) => {
  if (port || e.source !== window.parent || e.origin !== ROBLOX || e.data !== "rx-avatar" || !e.ports[0]) return;
  port = e.ports[0];
  port.onmessage = ({ data }: MessageEvent<ToFrame>) => {
    if (data.t === "start") void start(data.options).then(() => { for (const m of early.splice(0)) handle?.(m); }, (x: unknown) => say({ t: "fail", why: x instanceof Error ? x.message : "The 3D preview did not start." }));
    else if (handle) handle(data); else early.push(data);
  };
});
