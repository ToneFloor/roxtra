// Adapted from RoAvatar (GPL-3.0) src/react/thumbnailAdjustment.tsx@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
// Your headshot and your full body picture: pose and camera. The 3D view shows it; dragging turns, the wheel moves closer.
import { h } from "../../../../../core";
import { item as itemRow } from "../../../../../core/lookups";
import { button } from "../../../../../ui";
import { segments, skeleton } from "../../../../../ui/flow.shared";
import { slider, textField } from "../../../../../ui/forms.shared";
import { send } from "../../../api/avatar.shared";
import { EMOTE_ASSET_TYPE } from "../../../look/emotes";
import { UnreadableError } from "../../../look/read";
import { parseRefs } from "../../../look/refs";
import { THUMB_READ_URL } from "../../../look/thumbcam";
import { isObj } from "../../../look/types";
import { read, type Life } from "../../../net";
import { moreEmotes, type Emotes } from "../../../tools/ownedPage";
import { failed, picture } from "../../../view.shared";
import { pictureStep, redrawStep } from "../../steps";
import type { Screen } from "../app";
import { cardEl, mark } from "../cards";
import { COVERED, sawIt, watchBar } from "../visible";

type Kind = "head" | "body";
export type Shot = { emote: number; camera: { fieldOfViewDeg: number; yRotDeg: number; distanceScale: number } };
export type Shots = Record<Kind, Shot>;
const TYPE = { head: 1, body: 2 } as const, FOV = 28.751935958862305;
/** Below 0 means Roblox's own camera. */
const PLAIN = (): Shot => ({ emote: 0, camera: { fieldOfViewDeg: FOV, yRotDeg: 0, distanceScale: -1 } });
/** Exactly what Roblox has. null: part of it can't be read, so nothing may be written. A picture that is not listed was never changed. */
export function readShots(raw: unknown): Shots | null {
  const cfg = isObj(raw) ? raw["avatarConfigurations"] : null, list = isObj(cfg) ? cfg["thumbnailCustomizations"] ?? [] : null;
  if (!Array.isArray(list)) return null;
  const out: Shots = { head: PLAIN(), body: PLAIN() };
  for (const k of ["head", "body"] as const) {
    const r: unknown = (list as unknown[]).find((x) => isObj(x) && x["thumbnailType"] === TYPE[k]);
    if (r === undefined) continue;
    const c = isObj(r) ? r["camera"] : null;
    if (!isObj(r) || !isObj(c) || typeof r["emoteAssetId"] !== "number" || ![c["fieldOfViewDeg"], c["yRotDeg"], c["distanceScale"]].every((n) => typeof n === "number" && Number.isFinite(n))) return null;
    out[k] = { emote: r["emoteAssetId"], camera: { fieldOfViewDeg: c["fieldOfViewDeg"] as number, yRotDeg: c["yRotDeg"] as number, distanceScale: c["distanceScale"] as number } };
  }
  return out;
}
const shotsNow = (life: Life): Promise<Shots> => read(life, THUMB_READ_URL, { fresh: true, private: true, retry: false, parse: (raw) => { const s = readShots(raw); if (!s) throw new UnreadableError("profile picture"); return s; } });
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v)), same = (a: Shot, b: Shot) => JSON.stringify(a) === JSON.stringify(b), old = (s: Shot) => s.camera.distanceScale < 0;

export const screen: Screen = (e, ctx) => {
  const el = h("div", { class: "form" }, skeleton("box", { height: 240 }));
  let kind: Kind = "head", saved: Shots | null = null, draft: Shots | null = null, busy = false;
  const cur = () => draft![kind], set = (change: Partial<Shot["camera"]>, emote = cur().emote) => { draft = { ...draft!, [kind]: { emote, camera: { ...cur().camera, ...change } } }; draw(); };
  const note = h("p", { class: "small muted", role: "status" });
  const which = segments<Kind>({ label: "Picture", value: kind, choices: [{ value: "head", label: "Headshot" }, { value: "body", label: "Full body" }], onChange: (k) => { kind = k; pose(); draw(); } });
  const camera = segments<"own" | "roblox">({ label: "Camera", value: "own", choices: [{ value: "own", label: "Your own camera" }, { value: "roblox", label: "Roblox's camera" }], onChange: (v) => { set({ distanceScale: v === "own" ? Math.abs(cur().camera.distanceScale) || 1 : -1 }); pose(); } });
  const range = (label: string, min: number, max: number, step: number, unit: string, get: (s: Shot) => number, put: (v: number) => void, first: number) => { const s = slider({ label, min, max, step, value: first, format: (v) => `${Math.round(v * 100) / 100}${unit}`, onInput: put, onChange: put }); return { s, get }; };
  const turn = range("Turn", -60, 60, 1, "°", (s) => s.camera.yRotDeg, (v) => set({ yRotDeg: v }), 0), away = range("Distance", 0.5, 2.5, 0.05, "x", (s) => Math.abs(s.camera.distanceScale), (v) => set({ distanceScale: v }), 1), lens = range("Zoom of the lens", 15, 45, 0.5, "°", (s) => s.camera.fieldOfViewDeg, (v) => set({ fieldOfViewDeg: v }), FOV);
  const poses = h("div", { class: "items" }), more = h("div"), owned: Emotes = { rows: [], next: "" }, cards = new Map<number, HTMLElement>();
  const plain = button({ label: "No emote", onPress: () => { set({}, 0); pose(); } });
  const save = button({ label: "Use this picture", onPress: () => void send1() }), bar = watchBar(h("div", { class: "actions", style: { padding: "2px" } }, save.el, button({ label: "Start over", kind: "quiet", onPress: () => { if (!saved) return; draft = { ...draft!, [kind]: saved[kind] }; pose(); draw(); } }).el), ctx.signal);

  function draw(): void {
    if (!draft || !saved) return;
    const s = cur(), legacy = old(s), body = kind === "body";
    which.set({ value: kind }); camera.set({ value: legacy ? "roblox" : "own" });
    for (const r of [turn, away, lens]) r.s.set({ value: r === away && body ? 1 : r.get(s), disabled: legacy || r === away && body });
    save.set({ disabled: same(s, saved[kind]) || !e.store.ready });
    plain.set({ pressed: !s.emote });
    for (const [id, c] of cards) mark(c, id === s.emote);
    note.textContent = e.store.dirty.length ? "Roblox draws the avatar you have saved. Save your changes first if they should be in the picture." : legacy && s.emote && !body ? "Roblox's camera shows the headshot without the emote." : "Drag the avatar to turn it. The mouse wheel moves the camera.";
    e.stage.engine?.pose({ kind, old: legacy, fov: s.camera.fieldOfViewDeg, turn: s.camera.yRotDeg, distance: body ? 1 : Math.abs(s.camera.distanceScale) });
  }
  /** Stand the way Roblox will take the picture. */
  let posing = 0;
  function pose(): void {
    const g = e.stage.engine;
    if (!g || !draft) return;
    const s = cur(), mine = ++posing;
    if (s.emote && e.store.look.type !== "R6" && !(old(s) && kind === "head")) { g.play(`emote.${s.emote}`); void g.moment(s.emote).then((m) => { if (mine === posing && !ctx.signal.aborted) g.freeze(m); }, () => {}); }
    else { g.play(kind === "body" ? "pose" : ""); g.freeze({ seconds: -1 }); }
  }
  async function send1(): Promise<void> {
    if (busy || !draft || !saved) return;
    busy = true; save.set({ busy: true });
    const k = kind, want = cur(), base = saved[k];
    try {
      if (!await sawIt(bar)) { note.textContent = COVERED; return; }
      let other: Shots | null = null;
      const body = k === "body" && !old(want) ? { ...want.camera, distanceScale: 1 } : old(want) ? { ...want.camera, distanceScale: -1 } : want.camera;
      const r = await send(ctx, e.me, async () => { const now = await shotsNow(ctx); if (!same(now[k], base)) { other = now; return { error: "This picture was changed somewhere else, so nothing was sent. Press again to use yours." }; } return pictureStep(TYPE[k], want.emote, body); }, (id) => `emote #${id}`);
      if (r.state === "done") {
        saved = { ...saved!, [k]: { emote: want.emote, camera: body } }; draft = { ...draft!, [k]: saved[k] };
        const again = await send(ctx, e.me, () => Promise.resolve(redrawStep())).catch(() => null);
        e.host({ rxEditor: "saved" });
        e.say(again?.state === "done" ? "Roblox draws your new picture now. That can take a minute." : "Your picture is set. Roblox shows it the next time it draws your avatar.", "good");
      } else { e.say(r.why, "bad"); if (other) saved = other; else if (r.state === "unknown") saved = await shotsNow(ctx).catch(() => saved); }
    } catch (x) { e.oops(x instanceof Error ? x.message : "Nothing was sent. Try again.", x); } finally { busy = false; save.set({ busy: false }); draw(); }
  }
  const use = (id: number) => { set({}, cur().emote === id ? 0 : id); pose(); };
  const load = async (): Promise<void> => {
    more.replaceChildren(skeleton("box", { height: 100 }));
    try {
      const n = owned.rows.length;
      await moreEmotes(ctx, owned);
      for (const x of owned.rows.slice(n)) { const c = cardEl(e, { name: x.name, pic: picture(ctx, "assets", x.assetId), on: draft?.[kind].emote === x.assetId, press: () => use(x.assetId) }); cards.set(x.assetId, c); poses.append(c); }
      more.replaceChildren(...(owned.next ? [button({ label: "Load more", onPress: () => void load() }).el] : []));
    } catch (x) { if (!ctx.signal.aborted) more.replaceChildren(failed("Your emotes could not be loaded.", x, () => void load())); }
  };
  const link = textField({ label: "Emote by link or id", placeholder: "roblox.com/catalog/…", onSubmit: (v) => void (async () => { const ref = parseRefs(v)[0], row = ref ? await itemRow(ctx, `Asset:${ref.id}`).catch(() => undefined) : undefined; if (!ref || row?.["assetType"] !== EMOTE_ASSET_TYPE) return link.set({ error: "That is not an emote." }); link.set({ error: null, value: "" }); if (cur().emote !== ref.id) use(ref.id); })() });

  // the mouse on the 3D view
  ctx.on(e.stage.box, "pointermove", (m) => { if (draft && m.isTrusted && m.buttons & 1 && !old(cur())) set({ yRotDeg: Math.round(clamp(cur().camera.yRotDeg - m.movementX / 2.5, -60, 60) * 100) / 100 }); });
  ctx.on(e.stage.box, "wheel", (w) => { if (!draft || !w.isTrusted) return; w.preventDefault(); if (kind === "head" && !old(cur())) set({ distanceScale: Math.round(clamp(cur().camera.distanceScale + w.deltaY / 500, 0.5, 2.5) * 100) / 100 }); }, { passive: false });
  ctx.undo(() => { posing++; const g = e.stage.engine; g?.pose(null); g?.play("idle"); });
  e.store.on(() => draw(), ctx.signal);
  const start = (): void => void Promise.all([shotsNow(ctx), e.stage.started.catch(() => null)]).then(([s]) => {
    if (ctx.signal.aborted) return;
    saved = draft = s;
    el.replaceChildren(which.el, camera.el, turn.s.el, away.s.el, lens.s.el, note, bar, h("h3", null, "Pose"), h("div", { class: "actions" }, plain.el), poses, more, link.el);
    pose(); draw(); void load();
  }, (x: unknown) => { if (!ctx.signal.aborted) el.replaceChildren(failed("Your profile picture could not be read, so it can't be changed.", x, () => { el.replaceChildren(skeleton("box", { height: 240 })); start(); })); });
  start();
  return el;
};
