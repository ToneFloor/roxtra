// Adapted from RoAvatar (GPL-3.0) src/main.tsx, src/react/avatarPreview.tsx, src/react/gpose.tsx, src/react/localThumb.ts and src/react/generic/lookAnimation.ts
// @18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
// The only file that touches the 3D engine (roavatar-renderer with its own three.js). Everything else hands it a look and gets a canvas. It draws only
// while something moves: after 20 quiet seconds, in a hidden tab and with reduced motion it stands still.
import { AllHeadShapes, API, Asset, AttachmentWrapper, Authentication, CFrame, FindFirstMatchingAttachment, FLAGS, FullBodyColors, generateOutfitThumbnail, getCameraCFrameForAvatarCustomized, getCameraCFrameForHeadshotCustomized, getCameraCFrameForHeadshotNonCustomized,
  getThumbnailCameraCFrame, HumanoidDescriptionWrapper, lerpCFrame, lerpVec3, LocalOutfit, multiply, normalize, dot, Outfit, OutfitModel, OutfitRenderer, RBXRenderer, RegularBodyColors, specialClamp, Vector3 as Vec, type AnimatorWrapper, type BasePartWrapper, type Instance } from "roavatar-renderer";
import { Color, Matrix4, Quaternion, Vector3 } from "three";
import { isStill } from "../../../../ui";
import { asking } from "../../../../ui/window.shared";
import { readOutfitLook } from "../../look/read";
import type { Look, WAsset } from "../../look/types";
import type { Doc } from "./state";
import { patient } from "./wire";

type V3 = [number, number, number];
export type Options = { effects: boolean; muted: boolean; exact: boolean; dark: boolean };
/** Roblox's two pictures, with our camera or with Roblox's own ("old"). */
export type Pose = { kind: "head" | "body"; old: boolean; fov: number; turn: number; distance: number };
export type LocalJson = { name: string; id: number; creator?: number; date: number; image?: string; buffer: string; bg?: number };
export type Place = { x: number; y: number };
/** One moment of an animation: Roblox's own pictures are taken at one. */
export type Moment = { seconds?: number; keyframe?: number };
/** Where the handles go on screen: the middle, and the end of each arrow. */
export type Handles = { origin: Place; X: Place; Y: Place; Z: Place; ring(axis: "X" | "Y" | "Z"): Place[]; /** How far the ends are from the middle, in studs. */ long: number };
export type Studio = { fov: number; sun: { color: string; power: number }; moon: { color: string; power: number }; ambient: boolean; shadow: boolean; clear: boolean; back: string };
export type Said = { state: "loading" | "ready" | "error"; text?: string };

export const SKIN = RegularBodyColors, ALL_COLORS = FullBodyColors, HEAD_SHAPES = AllHeadShapes;
const QUIET_MS = 20_000, GRAVITY = 196.2, JUMP = 50, LOOK_S = 10, LOOK_IN = 0.08, FOV = 70;
export const SUN = 3.5342917352885173, MOON = 0.3, BACK = { dark: "#2b2d33", light: "#f2f2f3" };
const file = (path: string) => chrome.runtime.getURL(`avatar/${path}`);
const smooth = (x: number) => 6 * x ** 5 - 15 * x ** 4 + 10 * x ** 3;

/** The engine asks for `DracoDecoderModule()` when the first packed mesh comes. Only then is the 720 KB decoder loaded. */
function lazyDraco(): void {
  const g = globalThis as { DracoDecoderModule?: (o?: object) => Promise<unknown> };
  let real: Promise<unknown> | undefined;
  g.DracoDecoderModule = (o) => real ??= new Promise((ok, no) => {
    const s = document.createElement("script"), mine = g.DracoDecoderModule;
    s.src = file("page/draco.js");
    s.onload = () => { const m = g.DracoDecoderModule; if (!m || m === mine) return no(new Error("The mesh decoder did not load")); g.DracoDecoderModule = mine!; void Promise.resolve(m(o)).then(ok, no); };
    s.onerror = () => { real = undefined; no(new Error("The mesh decoder did not load")); };
    document.head.append(s);
  });
}

/** Item sounds: all of them through contexts we know, so muting also stops one that is playing. */
function soundSwitch(muted: boolean): (m: boolean) => void {
  const all: AudioContext[] = [], Native = window.AudioContext;
  window.AudioContext = class extends Native { constructor(o?: AudioContextOptions) { super(o); all.push(this); if (!FLAGS.AUDIO_ENABLED) void this.suspend(); } } as typeof AudioContext;
  const set = (m: boolean) => { FLAGS.AUDIO_ENABLED = !m; for (const c of all) void (m ? c.suspend() : c.resume()).catch(() => {}); };
  set(muted);
  return set;
}

export function toModel(d: Doc): OutfitModel {
  const m = new OutfitModel(), { look } = d;
  m.outfit.fromJson({ name: "Avatar", playerAvatarType: look.type ?? "R15", assets: structuredClone(look.assets), ...(look.colors ? { bodyColor3s: look.colors } : {}), ...(look.scales ? { scale: look.scales } : {}) } as never);
  if (d.bg) { const a = new Asset(); a.fromJson(structuredClone(d.bg) as never); m.background = a; }
  return m;
}
const toLook = (o: Outfit): Look => readOutfitLook(JSON.parse(JSON.stringify(o.toJson())));
const toItem = (a: Asset): WAsset => ({ id: Number(a.id), name: a.name, assetType: { id: Number(a.assetType.id), name: String(a.assetType.name) } });

export async function startEngine(box: HTMLElement, o: Options, say: (s: Said) => void, signal: AbortSignal) {
  if (/firefox/i.test(navigator.userAgent)) { // its buffers belong to another world there; a copy is ours
    const native = Response.prototype.arrayBuffer;
    Response.prototype.arrayBuffer = async function () { return structuredClone(await native.call(this)); };
  }
  lazyDraco();
  Object.assign(FLAGS, { ENABLE_API_RBX_CACHE: false, ASSETS_PATH: file("assets/rbxasset/"), RIG_PATH: file("assets/"), GET_WORKER_FUNC: () => new Worker(file("page/worker.js")), FETCH_FUNC: patient,
    API_REQUEST_RETRY: false, USE_POST_PROCESSING: o.effects, POST_PROCESSING_IS_DOUBLE_SIZE: o.effects, RBF_PATCH_ENABLED: !o.exact });
  const mute = soundSwitch(o.muted);
  if (o.effects) (await import("rx:effects")).install();
  signal.throwIfAborted();
  RBXRenderer.createLoadingIcon = false;
  if (!await RBXRenderer.fullSetup(true, true, false) || !RBXRenderer.renderer) throw new Error("This browser couldn't start 3D");
  const scene = RBXRenderer.firstScene, auth = new Authentication();
  RBXRenderer.wellLitDirectionalLightIntensity *= 2.25;
  if (!o.effects) { if (scene.directionalLight2) scene.directionalLight2.visible = false; scene.msaa = 0; }
  const back = () => o.dark ? BACK.dark : BACK.light;
  RBXRenderer.setBackgroundColor(back());
  const holder = RBXRenderer.getRendererElement(), canvas = () => RBXRenderer.getRendererDom()!;
  box.append(holder);

  // ── the figure ──
  let doc: Doc | null = null, fresh = false, main = "idle", held = false, frozen: Moment | null = null, outfit: OutfitRenderer | null = null;
  const rig = (): Instance | undefined => outfit?.currentRig, root = () => rig()?.FindFirstChild("HumanoidRootPart"), animator = (): AnimatorWrapper | undefined => outfit?.animatorW;
  /** The same look without the items Roblox no longer serves, or serves broken. null: all are fine. */
  const served = async (d: Doc): Promise<{ doc: Doc; gone: WAsset[] } | null> => {
    const files = await Promise.all(d.look.assets.map((a) => API.Asset.GetRBX(`rbxassetid://${a.id}`).catch(() => null))), gone = d.look.assets.filter((_, i) => !files[i] || files[i] instanceof Response);
    return gone.length ? { doc: { ...d, look: { ...d.look, assets: d.look.assets.filter((a) => !gone.includes(a)) } }, gone } : null;
  };
  let missing = "", tried: Doc | null = null;
  /** One item that can't be loaded stops the engine: show the rest. */
  async function without(d: Doc): Promise<void> {
    tried = d;
    const rest = await served(d).catch(() => null);
    if (doc !== d || signal.aborted) return;
    if (!rest) return say({ state: "error", text: "Couldn't load an item. It may be deleted, or the connection is bad." });
    missing = `Not shown, because we couldn't load the file: ${rest.gone.map((a) => a.name).join(", ")}.`;
    outfit?.setOutfitModel(toModel(rest.doc)); wake();
  }
  const apply = () => {
    fresh = false; missing = ""; tried = null;
    if (!doc) return;
    say({ state: "loading" });
    const m = toModel(doc);
    if (outfit) return outfit.setOutfitModel(m);
    outfit = new OutfitRenderer(auth, m);
    outfit.doCameraUpdate = false; outfit.doCameraUpdateOnLoad = false;
    outfit.backgroundRenderer.affectSceneLighting = o.effects;
    outfit.onSuccess.Connect(() => { void outfit?.setMainAnimation(main); recentre(); wake(); });
    outfit.onRenderSuccess.Connect(() => { say({ state: "ready", ...(missing ? { text: missing } : {}) }); wake(); });
    outfit.onError.Connect((kind: unknown) => {
      if (kind === "humanoidDescription" && doc && tried !== doc) return void without(doc);
      say({ state: "error", text: kind === "rig" ? "Couldn't load the body." : "Couldn't load an item. It may be deleted, or the connection is bad." });
    });
    outfit.setOutfitModel(m);
  };
  API.Events.OnLoadingAssets.Connect(() => wake());

  // ── camera ──
  let locked = true, pose: Pose | null = null, studio: Studio | null = null, change: { from: CFrame; fov: number; at: number; to?: CFrame } | null = null, fov = FOV, before: Vector3 | null = null;
  const centre = (): Vector3 | null => { const p = root()?.Prop("Position") as Vec | undefined; return p ? new Vector3(p.X, p.Y + 0.5, p.Z) : null; };
  const recentre = () => { const c = centre(), { controls, camera } = scene; if (!c || !controls) return; camera.position.sub(controls.target).add(c); controls.target.copy(c); controls.update(); };
  const glide = () => { if (!isStill()) change = { from: RBXRenderer.getCameraCFrame(), fov, at: performance.now() }; wake(); };
  function cameraNow(): { cf: CFrame | null; fov: number } {
    const r = rig();
    if (!pose || !r) return { cf: null, fov: studio?.fov ?? FOV };
    if (!pose.old) return { cf: (pose.kind === "head" ? getCameraCFrameForHeadshotCustomized(r, pose.fov, pose.turn, pose.distance) : getCameraCFrameForAvatarCustomized(r, pose.fov, pose.turn)) ?? null, fov: pose.fov };
    if (pose.kind === "body") return { cf: getThumbnailCameraCFrame(r, FOV) ?? null, fov: FOV };
    const c = getCameraCFrameForHeadshotNonCustomized(r);
    return { cf: c.cframe, fov: c.fov };
  }
  function moveCamera(now: number): boolean {
    const { controls } = scene;
    if (locked && !pose) recentre();
    if (controls) { controls.maxDistance = pose ? 8 : 25; controls.enabled = !pose; controls.update(); }
    const to = cameraNow();
    fov = to.fov;
    if (change) {
      const t = Math.min(1, (now - change.at) / 250), target = to.cf ?? change.to ?? RBXRenderer.getCameraCFrame();
      RBXRenderer.setCameraCFrame(lerpCFrame(change.from, target, smooth(t))); fov = change.fov + (to.fov - change.fov) * smooth(t);
      if (t === 1) change = null;
    } else if (to.cf) RBXRenderer.setCameraCFrame(to.cf);
    RBXRenderer.setCameraFov(fov);
    return !!change;
  }

  // ── looking at the camera ──
  let lookAt: { at: number; pos: V3 } | null = null, stare: V3 | null = null;
  function face(target: V3, weight: number): void {
    const r = rig(), head = r?.Child("Head"), chest = r?.Child("UpperTorso");
    if (!head || !chest || weight <= 0) return;
    const hn = (head.w as BasePartWrapper).GetAssemblyNode(), a = hn.getParentConnector(), b = (chest.w as BasePartWrapper).GetAssemblyNode().getParentConnector();
    if (!a?.HasProperty("Transform") || !b?.HasProperty("Transform")) return;
    const from = hn.traversedRestCFrame.lookVector(), want = normalize(multiply(CFrame.lookAt((head.Prop("CFrame") as CFrame).Position, target).rotationOnly().lookVector(), [1, 1, 1]));
    const far = specialClamp(dot(from, want), 0, 0.3) / 0.3, to = CFrame.lookAt([0, 0, 0], normalize(lerpVec3(new Vec(...from), new Vec(...want), far).toVec3())).inverse();
    a.setProperty("Transform", lerpCFrame(a.Prop("Transform") as CFrame, to, weight * 0.6));
    b.setProperty("Transform", lerpCFrame(b.Prop("Transform") as CFrame, to, weight * 0.4));
  }
  const cameraAt = (): V3 => scene.camera.position.toArray();

  // ── jumping ──
  let up = -1, push = 0, air = 0;
  function fly(dt: number): void {
    if (up < 0) return;
    let step = push * dt;
    push -= GRAVITY * dt; air += dt; up += step;
    if (up < 0) step -= up;
    const part = root();
    if (part && step) { const cf = (part.Prop("CFrame") as CFrame).clone(); cf.Position[1] += step; part.setProperty("CFrame", cf); }
    void outfit?.setMainAnimation(up < 0 ? main : step > 0 && air <= 0.31 ? "jump" : "fall");
  }

  // ── drawing ──
  let last = 0, until = 0, asked = 0, stopped = false;
  const frames = new Set<() => void>();
  const wake = (ms = 1000) => { until = Math.max(until, performance.now() + ms); if (!asked && !stopped && !document.hidden) { last = performance.now(); asked = requestAnimationFrame(frame); } };
  const fit = () => { const w = box.clientWidth, h = box.clientHeight; if (w && h && (RBXRenderer.resolution[0] !== w || RBXRenderer.resolution[1] !== h)) RBXRenderer.setRendererSize(w, h); };
  function draw(now: number, dt: number): boolean {
    if (fresh) apply();
    fit();
    fly(dt);
    outfit?.animateOnce(held ? 0 : dt, frozen?.seconds, frozen?.keyframe);
    if (outfit) { outfit.backgroundRenderer.cameraAffectsRotation = !!pose || !!studio; outfit.backgroundRenderer.cameraAffectsTransparency = !pose && !studio; }
    const gliding = moveCamera(now), r = rig();
    if (r && (lookAt || stare)) {
      if (lookAt && !pose) { const t = (now - lookAt.at) / 1000 / LOOK_S; face(lookAt.pos, t < LOOK_IN ? smooth(t / LOOK_IN) : t > 1 - LOOK_IN ? 1 - smooth((t - 1 + LOOK_IN) / LOOK_IN) : 1); if (t >= 1) lookAt = null; }
      if (stare && studio) face(stare, 1);
      r.preRender(); RBXRenderer.addInstance(r, auth);
    }
    RBXRenderer.animateAll(false);
    for (const f of frames) f();
    return gliding || up >= 0 || !!lookAt;
  }
  function frame(now: number): void {
    asked = 0;
    if (stopped || document.hidden) return;
    if (asking()) { last = now; asked = requestAnimationFrame(frame); return; } // the picture stands still behind the question
    const busy = draw(now, Math.min(0.1, Math.max(0, now - last) / 1000)) || API.Misc.getCurrentlyLoading() || !!outfit?.currentlyUpdating || !scene.isFullyCompiled();
    last = now;
    if (busy || now < until) asked = requestAnimationFrame(frame);
  }
  /** Someone is here: play on for a while. With reduced motion only what was asked for moves. */
  const attend = () => wake(isStill() ? 1500 : QUIET_MS);
  const opt = { signal, passive: true } as const;
  for (const t of ["pointermove", "pointerdown", "wheel", "keydown"] as const) window.addEventListener(t, attend, opt);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) attend(); }, { signal });
  new ResizeObserver(() => wake()).observe(box);

  // ── the mouse ── the engine's own controls turn and zoom. As in Blender the middle button turns too; Shift and drag, or the right button, moves the camera off the figure
  const free = new Set<(on: boolean) => void>(), unlock = (on: boolean) => { if (locked === !on) return; locked = !on; for (const f of free) f(on); if (!on) glide(); };
  let tapped = 0;
  if (scene.controls) scene.controls.mouseButtons.MIDDLE = scene.controls.mouseButtons.LEFT;
  holder.addEventListener("contextmenu", (e) => e.preventDefault(), { signal });
  holder.addEventListener("pointerdown", (e) => { if ((e.button === 2 || e.shiftKey || e.ctrlKey || e.metaKey) && !pose) unlock(true); }, { signal });
  holder.addEventListener("mousedown", (e) => { if (e.button === 1) e.preventDefault(); }, { signal }); // no scroll mark
  holder.addEventListener("click", (e) => {
    if (e.timeStamp - tapped < 300 && !pose) { const now = performance.now(); if (!lookAt) lookAt = { at: now, pos: cameraAt() }; else if (now - lookAt.at > LOOK_IN * LOOK_S * 1000) lookAt = { at: Math.min(lookAt.at, now - (1 - LOOK_IN) * LOOK_S * 1000), pos: lookAt.pos }; wake(LOOK_S * 1000); }
    tapped = e.timeStamp;
  }, { signal });

  // ── an accessory's place on screen ──
  const toScreen = (v: Vector3): Place => { const p = v.clone().project(scene.camera); return { x: (p.x + 1) / 2 * box.clientWidth, y: (1 - p.y) / 2 * box.clientHeight }; };
  function handles(id: number): Handles | null {
    const r = rig(), hd = r?.FindFirstChildOfClass("Humanoid")?.FindFirstChildOfClass("HumanoidDescription");
    if (!r || !hd) return null;
    const it = new HumanoidDescriptionWrapper(hd).getAccessoryDescriptionWithId(BigInt(id))?.Prop("Instance") as Instance | undefined, handle = it?.FindFirstChild("Handle");
    if (!handle?.className.includes("Part")) return null;
    const cf = (handle.Prop("CFrame") as CFrame).clone(), size = handle.Prop("Size") as Vec, long = Math.max(1, (size.X + size.Y + size.Z) / 3);
    cf.Orientation = [0, 0, 0];
    for (const c of handle.GetChildren()) if (c.className === "Attachment") { const on = FindFirstMatchingAttachment(c.Prop("Name") as string, r); if (on) { cf.Orientation = new AttachmentWrapper(on).getWorldCFrame().Orientation; break; } }
    const pos = new Vector3(), turn = new Quaternion(), s = new Vector3();
    (cf.getTHREEMatrix() as unknown as Matrix4).decompose(pos, turn, s);
    const at = (x: number, y: number, z: number) => toScreen(new Vector3(x, y, z).multiplyScalar(long).applyQuaternion(turn).add(pos));
    // Roblox counts X and Z the other way round
    return { origin: toScreen(pos), X: at(-1, 0, 0), Y: at(0, 1, 0), Z: at(0, 0, -1), long,
      ring: (axis) => Array.from({ length: 33 }, (_, i) => { const a = i / 32 * Math.PI * 2, c = Math.cos(a), d = Math.sin(a); return axis === "X" ? at(0, d, c) : axis === "Y" ? at(c, 0, d) : at(c, d, 0); }) };
  }

  // ── screenshot studio ──
  const light = (l: typeof scene.directionalLight, s: { color: string; power: number }) => { if (l) { l.color.set(s.color); l.intensity = s.power; } };
  const DEFAULTS = { SUN: [-5, 15, -8] as V3, MOON: [5, -7, 5] as V3 };
  const lightsBefore = { sun: scene.directionalLight ? { c: `#${scene.directionalLight.color.getHexString()}`, p: scene.directionalLight.intensity } : null, moon: scene.directionalLight2?.visible };
  function setStudio(s: Studio | null): void {
    if (!!s !== !!studio) glide();
    studio = s;
    const on = s ?? { sun: { color: lightsBefore.sun?.c ?? "#ffffff", power: lightsBefore.sun?.p ?? SUN }, moon: { color: "#ffffff", power: MOON }, ambient: true, shadow: true, clear: false, back: back() };
    light(scene.directionalLight, on.sun); light(scene.directionalLight2, on.moon);
    if (scene.directionalLight2) scene.directionalLight2.visible = s ? true : lightsBefore.moon ?? false;
    if (scene.ambientLight) scene.ambientLight.visible = on.ambient;
    if (scene.shadowPlane) scene.shadowPlane.visible = on.shadow;
    if (outfit) outfit.backgroundRenderer.affectSceneLighting = o.effects && on.ambient;
    RBXRenderer.setBackgroundTransparent(on.clear);
    if (!on.clear) RBXRenderer.setBackgroundColor(on.back);
    if (!s) { stare = null; scene.directionalLight?.position.set(...DEFAULTS.SUN); scene.directionalLight2?.position.set(...DEFAULTS.MOON); }
    wake();
  }

  const drawn = new Map<string, Promise<string | null>>();
  let queue: Promise<unknown> = Promise.resolve();
  const small = async (m: OutfitModel, quality: number): Promise<string | null> => { const r = await generateOutfitThumbnail(auth, m.outfit, [150, 150], "webp", quality).catch(() => undefined); return typeof r === "string" && r.startsWith("data:image/") ? r : null; };
  const track = () => animator()?.getCurrentAnimationTrack();

  attend();
  const engine = {
    show(d: Doc): void { doc = d; fresh = true; attend(); },
    play(name: string): void { main = name; held = false; frozen = null; void outfit?.setMainAnimation(name); attend(); },
    get playing() { return main; },
    /** Animations this body really has. */
    has: (name: string): boolean => !!outfit?.hasAnimationSetAnimation(name),
    jump(): void { if (up >= 0 || pose || !root()) return; up = 0; push = JUMP; air = 0; wake(2000); },
    recentre(): void { unlock(false); }, onFree(f: (on: boolean) => void): void { free.add(f); },
    /** Called after each drawn frame, for things that sit on top of the figure. */
    onFrame(f: () => void): () => void { frames.add(f); wake(); return () => { frames.delete(f); }; },
    handles,
    pose(p: Pose | null): void { if (!!p !== !!pose || p?.kind !== pose?.kind || p?.old !== pose?.old) glide();
      const { camera, controls } = scene;
      if (controls && p && !pose) before = camera.position.clone().sub(controls.target);
      if (controls && !p && before) { // back to where the camera stood before the picture, not to a close-up without a head
        controls.maxDistance = 25; camera.position.copy(controls.target).add(before); controls.update(); before = null;
        if (change) change.to = RBXRenderer.getCameraCFrame();
      }
      pose = p; wake();
    },
    studio: setStudio,
    stare(on: boolean): void { stare = on ? cameraAt() : null; wake(); },
    aim(which: "sun" | "moon", here: boolean): void { const l = which === "sun" ? scene.directionalLight : scene.directionalLight2, p = here ? new Vector3(0, 0, 15).applyQuaternion(scene.camera.quaternion).toArray() : which === "sun" ? DEFAULTS.SUN : DEFAULTS.MOON; l?.position.set(...p); wake(); },
    hold(on: boolean): void { held = on; if (!on) frozen = null; attend(); }, get held() { return held; },
    /** 0 to 1 through the animation that plays. */
    time: (): number => { const t = track(); return t?.length ? Math.min(1, t.timePosition / t.length) : 0; },
    seek(v: number): void { const t = track(); if (t) t.setTime(Math.max(0, v * t.length - 0.001)); held = true; frozen = null; wake(); },
    freeze(at: Moment): void { held = true; frozen = at; wake(); },
    /** The moment of an emote its maker chose for pictures. */
    async moment(id: number): Promise<Moment> {
      const r = await API.Asset.GetRBX(`rbxassetid://${id}`), a = r instanceof Response ? undefined : r.generateTree().FindFirstChildOfClass("Animation"), num = (n: string) => { const v = a?.FindFirstChild(n)?.PropOrDefault("Value", 0); return typeof v === "number" ? v : undefined; };
      const keyframe = num("ThumbnailKeyframe");
      return keyframe !== undefined ? { keyframe } : { seconds: num("ThumbnailTime") ?? -1 };
    },
    async shot(size: number, type: "png" | "jpeg" | "webp"): Promise<Blob> {
      const n = o.effects ? size / 2 : size, ratio = RBXRenderer.renderer!.getPixelRatio();
      stopped = true; cancelAnimationFrame(asked); asked = 0;
      try {
        RBXRenderer.renderer!.setPixelRatio(1); RBXRenderer.setRendererSize(n, n);
        moveCamera(performance.now()); RBXRenderer.animateAll(false);
        return await new Promise<Blob>((ok, no) => canvas().toBlob((b) => b ? ok(b) : no(new Error("The picture couldn't be made")), `image/${type}`, 0.95));
      } finally { RBXRenderer.renderer!.setPixelRatio(ratio); fit(); stopped = false; wake(); }
    },
    /** A small picture of a look, one at a time. Items Roblox no longer serves are left out. Kept while the editor is open. */
    picture(key: string, get: () => Promise<Doc>, quality = 0.7): Promise<string | null> {
      let p = drawn.get(key);
      if (p) return p;
      p = queue.then(async () => {
        const d = await get(), m = toModel(d), first = await small(m, quality);
        if (first) return first;
        const rest = await served(d);
        return rest ? small(toModel(rest.doc), quality) : null;
      }).catch(() => null);
      queue = p; drawn.set(key, p);
      void p.then((v) => { if (!v) drawn.delete(key); });
      return p;
    },
    /** To and from the shape device avatars have been stored in since 0.6. */
    pack(d: Doc, name: string, me: number): LocalJson { const m = toModel(d); m.outfit.name = name; m.outfit.creatorId = me; const l = new LocalOutfit(m.outfit); l.update(m); return JSON.parse(JSON.stringify(l.toJson())) as LocalJson; },
    async unpack(j: LocalJson): Promise<Doc> { const m = await new LocalOutfit(new Outfit()).fromJson(structuredClone(j) as never).toOutfitModel(auth); return { look: toLook(m.outfit), bg: m.background ? toItem(m.background) : null }; },
    options(next: Partial<Options>): void {
      Object.assign(o, next);
      if (next.muted !== undefined) mute(next.muted);
      if (next.exact !== undefined) { FLAGS.RBF_PATCH_ENABLED = !next.exact; for (const r of scene.renderDescs.values()) { const m = (r as { meshDesc?: { layerDesc?: unknown } }).meshDesc; if (m && "layerDesc" in m) m.layerDesc = undefined; } if (doc) fresh = true; }
      if (next.dark !== undefined && !studio) RBXRenderer.setBackgroundColor(new Color(back()));
      wake();
    },
    stop(): void { stopped = true; cancelAnimationFrame(asked); outfit?.destroy(); holder.remove(); RBXRenderer.renderer?.dispose(); },
  };
  signal.addEventListener("abort", engine.stop, { once: true });
  return engine;
}
export type Engine = Awaited<ReturnType<typeof startEngine>>;
