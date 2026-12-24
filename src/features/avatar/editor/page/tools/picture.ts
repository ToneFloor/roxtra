// The pose and camera of your two Roblox profile pictures. The 3D view shows what Roblox will draw. Only "Use this picture" sends something, and only for the picture in view.
import { h } from "../../../../../core";
import { item as itemRow } from "../../../../../core/lookups";
import { button } from "../../../../../ui";
import { segments, skeleton } from "../../../../../ui/flow.shared";
import { slider, textField } from "../../../../../ui/forms.shared";
import { send } from "../../../api/avatar.shared";
import { EMOTE_ASSET_TYPE, type Emote } from "../../../look/emotes";
import { UnreadableError } from "../../../look/read";
import { parseRefs } from "../../../look/refs";
import { BODY_DISTANCE, CAM_RANGE, OFF_DISTANCE, THUMB_READ_URL } from "../../../look/thumbcam";
import { isObj } from "../../../look/types";
import { read, type Life } from "../../../net";
import { moreEmotes, type Emotes } from "../../../tools/ownedPage";
import { failed, picture } from "../../../view.shared";
import { pictureStep, redrawStep } from "../../steps";
import type { Editor, Screen } from "../app";
import { cardEl, mark } from "../cards";
import type { Moment } from "../engine";
import { COVERED, sawIt, watchBar } from "../visible";

type Kind = "head" | "body";
type Camera = { fieldOfViewDeg: number; yRotDeg: number; distanceScale: number };
/** `emote` 0: none. A distance below 0: Roblox's own camera. */
export type Shot = { emote: number; camera: Camera };
export type Shots = Record<Kind, Shot>;
const NUMBER = { head: 1, body: 2 } as const, { fieldOfView: LENS, yaw: TURN, distanceScale: FAR } = CAM_RANGE;

/** null: something in it can't be trusted. Then nothing may be written, or we would put our guess over what the user has. */
export function readShots(raw: unknown): Shots | null {
  const conf = isObj(raw) ? raw["avatarConfigurations"] : null;
  if (!isObj(conf)) return null;
  const list = conf["thumbnailCustomizations"] ?? [], got: Partial<Shots> = {}, number = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  if (!Array.isArray(list)) return null;
  for (const row of list as unknown[]) {
    if (!isObj(row) || !number(row["thumbnailType"])) return null;
    const cam = row["camera"], emote = row["emoteAssetId"], kind = row["thumbnailType"] === 1 ? "head" : row["thumbnailType"] === 2 ? "body" : null;
    if (!kind) continue; // a picture of a kind we don't know, and never write
    if (got[kind] || !isObj(cam) || !Number.isSafeInteger(emote) || (emote as number) < 0) return null;
    const { fieldOfViewDeg, yRotDeg, distanceScale } = cam;
    if (!number(fieldOfViewDeg) || !number(yRotDeg) || !number(distanceScale)) return null;
    got[kind] = { emote: emote as number, camera: { fieldOfViewDeg, yRotDeg, distanceScale } };
  }
  const never = (): Shot => ({ emote: 0, camera: { fieldOfViewDeg: LENS.usual, yRotDeg: TURN.usual, distanceScale: OFF_DISTANCE } });
  return { head: got.head ?? never(), body: got.body ?? never() };
}
const shotsNow = (life: Life): Promise<Shots> => read(life, THUMB_READ_URL, { fresh: true, private: true, retry: false, hidden: true, parse: (raw) => { const s = readShots(raw); if (!s) throw new UnreadableError("profile picture"); return s; } });

const robloxs = (s: Shot): boolean => s.camera.distanceScale < 0, size = (s: Shot): number => Math.abs(s.camera.distanceScale) || 1;
const near = (a: number, b: number): boolean => Math.abs(a - b) < 0.001; // Roblox gives 1.35 back as 1.3500000238
/** The same picture. What the camera doesn't use doesn't count. */
const same = (k: Kind, a: Shot, b: Shot): boolean => a.emote === b.emote && robloxs(a) === robloxs(b)
  && (robloxs(a) || near(a.camera.fieldOfViewDeg, b.camera.fieldOfViewDeg) && near(a.camera.yRotDeg, b.camera.yRotDeg) && (k === "body" || near(a.camera.distanceScale, b.camera.distanceScale)));
const stepFor = (k: Kind, s: Shot) => pictureStep(NUMBER[k], s.emote, { ...s.camera, distanceScale: robloxs(s) ? OFF_DISTANCE : k === "body" ? BODY_DISTANCE : s.camera.distanceScale });
const within = (v: number, r: { low: number; high: number }): number => Math.min(r.high, Math.max(r.low, v));
/** What was chosen and not sent yet, for when the user comes back to this panel. */
const unsent = new WeakMap<Editor, { base: Shots; mine: Shots }>();

export const screen: Screen = (e, ctx) => {
  const { store, stage } = e, root = h("div", { class: "form", style: { maxWidth: "none" } }, skeleton("box", { height: 320 }));
  let kind: Kind = "head", base: Shots | null = null, mine: Shots, busy = false, posed = "";
  const edit = (k: Kind, p: Partial<Camera> & { emote?: number }) => { const { emote = mine[k].emote, ...cam } = p; mine = { ...mine, [k]: { emote, camera: { ...mine[k].camera, ...cam } } }; draw(); };

  // ── the panel ──
  const camera = segments<"own" | "roblox">({ label: "Camera", value: "roblox", choices: [{ value: "own", label: "Your own camera" }, { value: "roblox", label: "Roblox's camera" }], onChange: (v) => edit(kind, { distanceScale: v === "roblox" ? -size(mine[kind]) : within(size(mine[kind]), FAR) }) });
  const which = segments<Kind>({ label: "Picture", value: kind, choices: [{ value: "head", label: "Headshot" }, { value: "body", label: "Full body" }], onChange: (v) => { kind = v; note.textContent = ""; draw(); } });
  const turn = slider({ label: "Turn", min: TURN.low, max: TURN.high, step: TURN.step, value: 0, format: (v) => `${v}°`, onInput: (v) => edit(kind, { yRotDeg: v }) });
  const far = slider({ label: "Distance", min: FAR.low, max: FAR.high, step: 0.01, value: 1, format: (v) => `${v}x`, onInput: (v) => edit(kind, { distanceScale: v }) }); // hundredths, or small moves of a touchpad would be lost
  const lens = slider({ label: "Zoom of the lens", min: LENS.low, max: LENS.high, step: LENS.step, value: LENS.usual, format: (v) => `${v}°`, onInput: (v) => edit(kind, { fieldOfViewDeg: v }) });
  const advice = h("p", { class: "small muted" }), note = h("p", { class: "small", role: "status" });
  const use = button({ label: "Use this picture", disabled: true, onPress: () => put() }), over = button({ label: "Start over", kind: "quiet", onPress: () => { if (base) { mine = { ...mine, [kind]: base[kind] }; note.textContent = ""; draw(); } } });
  const bar = watchBar(h("div", { class: "savebox" }, use.el), ctx.signal); // not the whole row: its other end can lie under Roblox's chat bar
  const none = button({ label: "No emote", pressed: true, onPress: () => edit(kind, { emote: 0 }) }), grid = h("div", { class: "items" }), foot = h("div"), cards = new Map<number, HTMLElement>(), owned: Emotes = { rows: [], next: "" };
  const link = textField({ label: "Emote by link or ID", placeholder: "roblox.com/catalog/…", onSubmit: (v) => void byLink(v) });
  const card = (x: Emote) => { const c = cardEl(e, { name: x.name, pic: picture(ctx, "assets", x.assetId), on: mine[kind].emote === x.assetId, press: () => edit(kind, { emote: mine[kind].emote === x.assetId ? 0 : x.assetId }) }); cards.set(x.assetId, c); return c; };

  function draw(): void {
    if (!base || ctx.signal.aborted) return;
    const s = mine[kind], own = !robloxs(s);
    camera.set({ value: own ? "own" : "roblox" });
    turn.set({ value: s.camera.yRotDeg, disabled: !own }); lens.set({ value: s.camera.fieldOfViewDeg, disabled: !own });
    far.set({ value: kind === "body" ? BODY_DISTANCE : size(s), disabled: !own || kind === "body" });
    advice.textContent = store.dirty.length ? "Roblox draws the avatar you have saved. Save your changes first if they should be in the picture."
      : !own ? kind === "head" && s.emote ? "Roblox's camera shows the headshot without the emote." : 'Pick "Your own camera" to turn the avatar.'
      : `Drag the avatar to turn it.${kind === "head" ? " The mouse wheel moves the camera." : ""}`;
    const changed = !same(kind, s, base[kind]);
    use.set({ disabled: !store.ready || !changed, busy }); over.set({ disabled: !changed });
    none.set({ pressed: !s.emote });
    for (const [id, c] of cards) mark(c, id === s.emote);
    show();
  }

  // ── the 3D view ──
  function show(): void {
    const engine = stage.engine, s = mine[kind], old = robloxs(s), r6 = store.look.type === "R6";
    if (!engine) return;
    engine.pose({ kind, old, fov: s.camera.fieldOfViewDeg, turn: s.camera.yRotDeg, distance: kind === "body" ? BODY_DISTANCE : size(s) });
    const emote = r6 || kind === "head" && old ? 0 : s.emote, now = `${kind} ${emote} ${r6}`;
    if (now === posed) return;
    posed = now;
    engine.play(emote ? { emote } : kind === "head" ? null : { move: "pose" });
    if (!emote) return engine.freeze(null);
    const still = (at: Moment | null) => { if (posed === now && !ctx.signal.aborted) engine.freeze(at); };
    engine.moment(emote).then(still, () => still(null));
  }
  let drag: { id: number; x: number; from: number } | null = null;
  ctx.on(stage.box, "pointerdown", (ev) => { if (ev.isTrusted && ev.button === 0 && base && !robloxs(mine[kind])) { drag = { id: ev.pointerId, x: ev.clientX, from: mine[kind].camera.yRotDeg }; stage.box.setPointerCapture(ev.pointerId); } });
  ctx.on(stage.box, "pointermove", (ev) => {
    if (!drag || !ev.isTrusted || ev.pointerId !== drag.id) return;
    if (!(ev.buttons & 1) || robloxs(mine[kind])) { drag = null; return; }
    edit(kind, { yRotDeg: within(Math.round(drag.from - (ev.clientX - drag.x) * 0.4), TURN) }); // the figure follows the mouse, the whole range in one drag of 300 pixels
  });
  for (const type of ["pointerup", "pointercancel"] as const) ctx.on(stage.box, type, () => { drag = null; });
  ctx.on(stage.box, "wheel", (ev) => {
    ev.preventDefault();
    if (!ev.isTrusted || !base || kind !== "head" || robloxs(mine[kind])) return;
    const notch = within(ev.deltaY / (ev.deltaMode ? 3 : 100), { low: -1, high: 1 }); // a wheel counts in pixels or in lines
    edit(kind, { distanceScale: within(Math.round((size(mine[kind]) + notch * 0.1) * 100) / 100, FAR) });
  }, { passive: false });

  // ── sending ──
  /** After the panel is gone the user still has to hear how it ended. */
  const tell = (text: string, good = false) => { if (ctx.signal.aborted) e.say(text, good ? "good" : "bad"); else note.textContent = text; };
  /** Roblox has `now`. What the user has not touched follows, what they chose stays. */
  const follow = (now: Shots) => { for (const k of ["head", "body"] as const) if (same(k, mine[k], base![k])) mine = { ...mine, [k]: now[k] }; base = now; };
  async function put(): Promise<void> {
    if (busy || !base || !store.ready || same(kind, mine[kind], base[kind])) return;
    const k = kind, want = mine[k], life = e.ctx; // the editor's: what was begun is finished, also when the user leaves this panel
    busy = true; draw();
    try {
      if (!await sawIt(bar)) return tell(COVERED);
      note.textContent = "Saving…";
      let there = false;
      const r = await send(life, e.me, async () => {
        const now = await shotsNow(life), moved = !same(k, now[k], base![k]);
        there = same(k, now[k], want);
        if (there || moved) follow(now);
        return there ? { error: "Roblox already has this picture" } : moved ? { error: "This picture was changed somewhere else, so nothing was sent. Press again to use yours." } : stepFor(k, want);
      });
      if (r.state !== "refused") e.host({ rxEditor: "saved" });
      if (r.state === "unknown") { const now = await shotsNow(life).catch(() => null); if (now) { there = same(k, now[k], want); follow(now); } } // looked at once, never sent again
      if (r.state !== "done" && !(r.state === "unknown" && there)) return tell(r.why, there);
      base = { ...base, [k]: want };
      const drawn = (await send(life, e.me, () => Promise.resolve(redrawStep()))).state === "done";
      tell(drawn ? "Roblox draws your new picture now. That can take a minute." : "Your picture is set. Roblox shows it the next time it draws your avatar.", true);
    } catch (x) { tell(x instanceof Error && x.message || "Nothing was sent. Try again."); } finally { busy = false; draw(); }
  }

  // ── loading ──
  async function byLink(v: string): Promise<void> {
    const k = kind, ref = parseRefs(v)[0]; let row: Awaited<ReturnType<typeof itemRow>> = null; // the other picture may be in view when Roblox answers
    try { if (ref?.kind === "asset") row = await itemRow(ctx, `Asset:${ref.id}`); } catch { return link.set({ error: "That couldn't be looked up. Try again." }); }
    if (!ref || row?.["assetType"] !== EMOTE_ASSET_TYPE) return link.set({ error: "That is not an emote" });
    link.set({ error: null, ...(link.input.value === v ? { value: "" } : {}) });
    edit(k, { emote: ref.id });
  }
  async function more(): Promise<void> {
    foot.replaceChildren(skeleton("box", { height: 120 }));
    try {
      const n = owned.rows.length;
      await moreEmotes(ctx, owned);
      grid.append(...owned.rows.slice(n).map(card));
      foot.replaceChildren(...(owned.next ? [button({ label: "Load more", onPress: () => void more() }).el] : []));
    } catch (x) { if (!ctx.signal.aborted) foot.replaceChildren(failed("Couldn't load your emotes.", x, () => void more())); }
  }
  async function load(): Promise<void> {
    let now: Shots;
    try { now = await shotsNow(ctx); } catch (x) { if (!ctx.signal.aborted) root.replaceChildren(failed("Couldn't load your profile picture, so it can't be changed.", x, () => { root.replaceChildren(skeleton("box", { height: 320 })); void load(); })); return; }
    if (ctx.signal.aborted) return;
    ({ base, mine } = unsent.get(e) ?? { base: now, mine: now }); follow(now);
    root.replaceChildren(h("div", { class: "form" }, which.el, camera.el, far.el, lens.el, turn.el, advice), h("h3", null, "Pose"), h("div", { class: "actions" }, none.el), grid, foot, link.el, h("div", { class: "actions keep" }, note, bar, over.el));
    draw(); void more();
  }
  void load();
  store.on(draw, ctx.signal);
  stage.on3D(() => { posed = ""; draw(); }, ctx.signal); // without 3D the panel works, only the preview is missing
  ctx.undo(() => { if (base) unsent.set(e, { base, mine }); if (e.ctx.signal.aborted) return; stage.engine?.pose(null); stage.act({ move: "idle" }, store.look.type); });
  return root;
};
