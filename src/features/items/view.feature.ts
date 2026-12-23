// 3D on the item's picture: worn by your own avatar, or by itself. Only a preview: nothing about your avatar changes. The viewer is the avatar area's.
// The 2D picture stays until the first 3D frame is drawn, and the 3D view lies exactly on it, so nothing on the page moves.
import { h, report, type Feature, type Start } from "../../core";
import { button, enter, exit, mount, isStill } from "../../ui";
import { failed, progress, segments } from "../../ui/flow.shared";
import { openTester } from "../catalog-buying/public";
import { asAvatar3dError, loadViewer, plainNote, playEmote, type ViewerHandle } from "../avatar/public";
import { viewer } from "../../core/net";
import { statusOf } from "./ask";
import { itemOf } from "./page.shared";
import { Cannot, kindOf, sourceOf, type Kind } from "./source";
import { modeOf, stages, type Mode, type Stage } from "./stages";

const PICTURE = ".item-details-thumbnail-container", NATIVE = "button.enable-three-dee";
const CSS = `
:host{position:absolute;inset:0;z-index:6;pointer-events:none;border-radius:inherit}
.open3d{position:absolute;right:8px;bottom:8px;pointer-events:auto;background:var(--rx-surface-2)}.wait{position:absolute;left:12px;top:12px;width:96px}
.view{position:absolute;inset:0;overflow:hidden;pointer-events:auto;border-radius:inherit;background:var(--rx-surface-1)}
.view.behind{opacity:0;pointer-events:none}
.stage{position:absolute;inset:0}.stage.behind{opacity:0;pointer-events:none}
.bar{position:absolute;inset:8px 8px auto;display:flex;align-items:center;gap:8px;pointer-events:none}.bar>*{pointer-events:auto}.bar>.k-sg{margin-left:auto;background:var(--rx-surface-2)}.bar>.k-btn{flex:none;background:var(--rx-surface-2)}
.busy{width:56px;min-width:0;transition:opacity var(--rx-dur-1) var(--rx-ease)}.busy.off{opacity:0}
.under{position:absolute;inset:48px 8px auto;display:flex;align-items:start;gap:8px;pointer-events:none}.under>.k-btn{flex:none;pointer-events:auto;background:var(--rx-surface-2)}.say{flex:1;text-align:right}
.stop{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:12px;padding:56px 24px 24px;text-align:center}.stop .k-fa{justify-items:center}.emote{position:absolute;inset:48px 24px 24px}`;

export const feature: Feature = { on: "item3d.enabled", pages: ["item", "bundle"], when: { near: PICTURE } };
export const start: Start = async (ctx) => {
  const item = itemOf(ctx), picture = ctx.hit;
  if (!item || !(picture instanceof HTMLElement)) return;
  let mode: Mode = modeOf(ctx.get("item3d.on")), open = false, pressed = false, twice = false, kind: Kind | null = null;

  const host = h("div", { id: "rx-item-3d" }), root = mount(host, { signal: ctx.signal, css: CSS });
  const pill = button({ label: "3D", size: "s", onPress: () => show(false) }); pill.el.classList.add("open3d"); pill.el.title = "See this item in 3D, on your avatar";
  const back = button({ label: "2D", size: "s", onPress: () => close() }); back.el.title = "Back to the picture";
  const which = segments<Mode>({ label: "Show this item", size: "s", value: mode, choices: [{ value: "me", label: "On my avatar" }, { value: "item", label: "Item only" }], onChange: (m) => { mode = m; void draw(false); } });
  const test = button({ label: "Test on avatar", size: "s", onPress: () => { line.textContent = ""; openTester(ctx, [{ id: item.id, kind: item.type === "Bundle" ? "bundle" : "asset" }], test.el).catch(() => { line.textContent = "Couldn't open this. Try again."; }); } });
  test.el.title = "Try this item together with others in the UGC Tester. Nothing is worn or bought"; test.el.hidden = true;
  const paintTest = () => { test.el.hidden = !ctx.get("avatar.ugcTester") || (kind?.is !== "asset" && kind?.is !== "bundle"); };
  ctx.watch(["avatar.ugcTester"], paintTest);
  const busy = h("div", { class: "busy off" }, progress({ label: "Building the 3D model", value: null }).el), wait = h("div", { class: "wait", hidden: true }, progress({ label: "Loading 3D", value: null }).el);
  const line = h("p", { class: "small muted say", role: "status" }), floor = h("div"), view = h("div", { class: "view", hidden: true }, floor, h("div", { class: "bar" }, back.el, busy, which.el), h("div", { class: "under" }, test.el, line));
  root.box.append(pill.el, wait, view);
  ctx.place(host, { at: () => document.querySelector(PICTURE), where: "last" });
  ctx.style(`${PICTURE}:has(>#rx-item-3d){position:relative}`);

  // signed in, Roblox has a 3D button of its own: it opens this view, and ours steps aside
  const native = () => document.querySelector<HTMLElement>(`${PICTURE} ${NATIVE}`);
  const paintPill = () => { pill.el.hidden = open || !!native(); };
  ctx.each(`${PICTURE} ${NATIVE}`, () => { paintPill(); return paintPill; });
  ctx.on(document, "click", (e) => {
    const b = (e.target as Element | null)?.closest?.<HTMLElement>(NATIVE);
    if (!b?.closest(PICTURE) || !e.isTrusted) return;
    pressed = true;
    e.preventDefault(); e.stopImmediatePropagation();
    show(false);
  }, { capture: true });
  paintPill();

  /** Kept once known; `signal` is that of the one who asks, so closing the view ends it. */
  const kindNow = async (signal: AbortSignal): Promise<Kind> => (kind ??= await kindOf({ signal }, item, Number(document.querySelector<HTMLElement>("#asset-resale-data-container[data-is-bundle=false]")?.dataset.assetType) || 0));

  const s = stages();
  /** Only while the user pressed nothing: from then on it is theirs. */
  const byItself = () => { if (!pressed && ctx.get("item3d.on") !== "click") show(true); };
  /** Builds what is asked for behind what is shown. `auto`: it opened by itself, so on a failure the picture just stays, and it tries once more later. */
  async function draw(auto: boolean): Promise<void> {
    const box = h("div", { class: "stage behind" }), stop = new AbortController(), signal = AbortSignal.any([ctx.signal, stop.signal]);
    let v: ViewerHandle | null = null;
    const stage: Stage = { end: (gently) => { stop.abort(); if (gently) void exit(box, { to: "fade" }).then(() => v?.destroy()); else { v?.destroy(); box.remove(); } } };
    s.build(stage);
    floor.append(box); busy.classList.remove("off");
    const live = () => { // the first frame, or a message: now it may be seen
      if (!s.ready(stage)) return false;
      box.classList.remove("behind"); busy.classList.add("off"); void enter(box, { from: "fade" });
      if (view.classList.contains("behind")) { view.classList.remove("behind"); view.inert = false; void enter(view, { from: "fade" }); }
      wait.hidden = true;
      return true;
    };
    const fail = (text: string, again: unknown = null) => { // again: the error, when trying again can help
      if (signal.aborted) return;
      if (auto && !pressed) {
        close(false);
        if (again && !twice) { twice = true; ctx.after(((again as { retryAfter?: number }).retryAfter || 15) * 1000, byItself); }
        return;
      }
      line.textContent = "";
      box.replaceChildren(h("div", { class: "stop" }, again ? failed(text, again, () => void draw(false)) : h("p", { role: "alert" }, text)));
      live(); v?.destroy();
    };
    try {
      const k = await kindNow(signal);
      signal.throwIfAborted();
      which.el.hidden = k.is === "emote"; paintTest();
      if (k.is === "emote") {
        const e = h("div", { class: "emote" }); box.append(e);
        if (!await playEmote(e, item!.id, signal, isStill())) return fail("This emote has no preview.");
        if (live()) line.textContent = "Emotes play on a stand-in body.";
        return;
      }
      const { src, note } = await sourceOf({ signal }, item!, k, mode, viewer()), api = await loadViewer();
      signal.throwIfAborted();
      // the viewer's own countdown needs a stage people can see: only the first one of an opened view has that
      const first = (!auto || pressed) && !s.shown();
      v = api.mountViewer({ signal }, box, src, { rateLimitUi: first });
      if (first) live();
      await v.ready;
      signal.throwIfAborted();
      if (!first) live();
      busy.classList.add("off"); line.textContent = note;
    } catch (e) {
      if (signal.aborted) return;
      if (e instanceof Cannot) return fail(e.message);
      const status = statusOf(e), err = asAvatar3dError(e), retryAfter = err.retryAfter || Number((e as { retryAfter?: unknown }).retryAfter) || 0, why = status === 401 || status === 403 ? "login" : status === 429 ? "rate" : err.kind;
      if (why === "error") report(ctx.name, e);
      fail(plainNote(why, retryAfter), why === "rate" ? { retryAfter } : why === "error" ? e : null); // the note already says how long to wait
    }
  }
  /** A press while it still loads by itself behind the picture shows it now: from then on it is the user's. */
  function show(auto: boolean): void {
    const builds = open;
    if (builds && (auto || !view.classList.contains("behind"))) return;
    open = true; pressed ||= !auto; paintPill();
    view.hidden = false; view.inert = auto; view.classList.toggle("behind", auto); wait.hidden = !auto;
    if (!auto) { void enter(view, { from: "fade" }); back.el.focus({ preventScroll: true }); }
    if (!builds) void draw(auto);
  }
  function close(focus = true): void {
    if (!open) return;
    open = false; wait.hidden = true; line.textContent = "";
    paintPill();
    if (view.classList.contains("behind")) { view.hidden = true; s.close(false); } else void exit(view, { to: "fade", remove: false }).then((ended) => { if (ended) s.close(false); });
    s.stopBuilding(); // no request, poll or countdown goes on behind the picture
    if (focus) (native() ?? pill.el).focus({ preventScroll: true });
  }
  ctx.undo(() => s.close(false));

  // by itself: only signed in (Roblox builds models for nobody else), and only what can be shown
  if (ctx.get("item3d.on") !== "click" && viewer()) void ctx.again(async () => { if ((await kindNow(ctx.signal)).is !== "none" && !ctx.signal.aborted) byItself(); });
};
