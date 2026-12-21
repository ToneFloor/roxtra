// 3D on the item's picture: worn by your own avatar, or by itself. Only a preview: nothing about your avatar changes. The viewer is the avatar area's.
// The 2D picture stays until the first 3D frame is drawn, and the 3D view lies exactly on it, so nothing on the page moves.
import { h, report, type Feature, type Start } from "../../core";
import { button, enter, exit, mount } from "../../ui";
import { progress, segments } from "../../ui/flow.shared";
import { asAvatar3dError, buildItemAvatar, loadViewer, lookToV2, outfitLook, plainNote, playEmote, previewable, renderBody, wornLook, type V2Avatar, type ViewerHandle, type ViewerSource } from "../avatar/public.shared";
import { asker, statusOf, viewer } from "./ask";
import { detailsOf } from "./data";
import { itemOf } from "./page.shared";
import { modeOf, needsBody, outfitIn, parseModelState, stages, type Mode, type Stage } from "./stages";

const PICTURE = ".item-details-thumbnail-container", NATIVE = "button.enable-three-dee";
const CSS = `
:host{position:absolute;inset:0;z-index:6;pointer-events:none;border-radius:inherit}
.open3d{position:absolute;left:8px;top:8px;pointer-events:auto}.wait{position:absolute;left:12px;top:12px;width:96px}
.view{position:absolute;inset:0;overflow:hidden;pointer-events:auto;border-radius:inherit;background:var(--rx-surface-1)}
.view.behind{opacity:0;pointer-events:none}
.stage{position:absolute;inset:0}.stage.behind{opacity:0;pointer-events:none}
.bar{position:absolute;inset:8px 8px auto;display:flex;align-items:center;gap:8px;pointer-events:none}.bar>*{pointer-events:auto}.bar>.k-sg{margin-left:auto;background:var(--rx-surface-2)}.bar>.k-sg>button{height:26px;padding:0 10px;font-size:13px}.bar>.k-btn{background:var(--rx-surface-2)}
.busy{width:56px;transition:opacity var(--rx-dur-1) var(--rx-ease)}.busy.off{opacity:0}
.say{position:absolute;inset:48px 12px auto;text-align:right;pointer-events:none}
.stop{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:12px;padding:56px 24px 24px;text-align:center}.emote{position:absolute;inset:48px 24px 24px}`;

type Kind = { is: "asset"; type: number } | { is: "emote" | "bundle" | "none" };
const NONE = "3D preview is not available for this kind of item.";
class Cannot extends Error {}

export const feature: Feature = { on: "item3d.enabled", pages: ["item", "bundle"], when: { near: PICTURE } };
export const start: Start = async (ctx) => {
  const item = itemOf(ctx), ask = asker(ctx), picture = ctx.hit;
  if (!item || !(picture instanceof HTMLElement)) return;
  let mode: Mode = modeOf(ctx.get("item3d.on")), open = false, kind: Promise<Kind> | null = null;

  const host = h("div", { id: "rx-item-3d" }), root = mount(host, { signal: ctx.signal, css: CSS });
  const pill = button({ label: "3D", size: "s", onPress: () => show(false) }); pill.el.classList.add("open3d"); pill.el.title = "See this item in 3D, on your avatar";
  const back = button({ label: "2D", size: "s", onPress: () => close() }); back.el.title = "Back to the picture";
  const which = segments<Mode>({ label: "Show this item", value: mode, choices: [{ value: "me", label: "On my avatar" }, { value: "item", label: "Item only" }], onChange: (m) => { mode = m; void draw(false); } });
  const busy = h("div", { class: "busy off" }, progress({ label: "Building the 3D model", value: null }).el), wait = h("div", { class: "wait", hidden: true }, progress({ label: "Loading 3D", value: null }).el);
  const line = h("p", { class: "small muted say", role: "status" }), floor = h("div"), view = h("div", { class: "view", hidden: true }, floor, h("div", { class: "bar" }, back.el, busy, which.el), line);
  root.box.append(pill.el, wait, view);
  ctx.place(host, { at: () => document.querySelector(PICTURE), where: "last" });
  ctx.style(`${PICTURE}:has(>#rx-item-3d){position:relative}`);

  // signed in, Roblox has a 3D button of its own: it opens this view, and ours steps aside
  const native = () => document.querySelector<HTMLElement>(`${PICTURE} ${NATIVE}`);
  const paintPill = () => { pill.el.hidden = open || !!native(); };
  ctx.each(`${PICTURE} ${NATIVE}`, () => { paintPill(); return paintPill; });
  ctx.on(document, "click", (e) => {
    const b = (e.target as Element | null)?.closest?.<HTMLElement>(NATIVE);
    if (!b?.closest(PICTURE) || open || !e.isTrusted) return;
    e.preventDefault(); e.stopImmediatePropagation();
    show(false);
  }, { capture: true });
  paintPill();

  const kindNow = () => (kind ??= (async (): Promise<Kind> => {
    if (item.type === "Bundle") return { is: "bundle" };
    const drawn = Number(document.querySelector<HTMLElement>("#asset-resale-data-container[data-is-bundle=false]")?.dataset.assetType), type = drawn > 0 ? drawn : (await detailsOf(ask, item)).assetType ?? 0;
    return type === 61 ? { is: "emote" } : previewable(type) ? { is: "asset", type } : { is: "none" };
  })().catch((e: unknown) => { kind = null; throw e; })); // asked again next time

  const me = async (): Promise<V2Avatar> => { const id = await viewer(); if (!id) throw Object.assign(new Error("signed out"), { status: 401 }); return lookToV2(await wornLook(ctx, id)); };
  /** Roblox's own 3D model of one item. null: it has none, or it is not ready after 9 seconds. */
  const model = async (signal: AbortSignal): Promise<string | null> => {
    for (let i = 0; i < 6; i++) {
      const r = await ask(`https://thumbnails.roblox.com/v1/assets-thumbnail-3d?assetId=${item.id}`, { parse: parseModelState, private: true, fresh: i > 0, retry: false }).catch((e: unknown) => { if ([401, 403, 429].includes(statusOf(e))) throw e; return null; });
      signal.throwIfAborted();
      if (r !== "wait") return r;
      await new Promise((done) => { const t = setTimeout(done, 1500); signal.addEventListener("abort", () => { clearTimeout(t); done(null); }, { once: true }); });
      signal.throwIfAborted();
    }
    return null;
  };
  const source = async (k: Kind, signal: AbortSignal): Promise<{ src: ViewerSource; note: string }> => {
    if (k.is === "bundle") {
      const outfit = await ask(`https://catalog.roblox.com/v1/bundles/${item.id}/details`, { parse: outfitIn, ttl: 300_000 }), own = outfit ? lookToV2((await outfitLook(ctx, outfit)).look) : null;
      const parts = (own?.assets ?? []).filter((a) => previewable(a.assetType?.id));
      if (!own || !parts.length) throw new Cannot(NONE);
      if (mode === "item") return { src: renderBody(own), note: "" };
      const on = parts.reduce<V2Avatar>((av, a) => buildItemAvatar(av, { id: a.id, assetTypeId: a.assetType!.id }) ?? av, await me());
      return { src: renderBody(on), note: "The bundle on your avatar. Your body colours stay." };
    }
    if (k.is !== "asset") throw new Cannot(NONE);
    if (mode === "me") {
      const mine = await me(), on = buildItemAvatar(mine, { id: item.id, assetTypeId: k.type });
      if (!on) throw new Cannot(NONE);
      return { src: renderBody(on), note: mine.assets?.some((a) => a.id === item.id) ? "You are already wearing this item." : "" };
    }
    const own = needsBody(k.type) ? null : await model(signal);
    if (own) return { src: own, note: "" };
    const on = buildItemAvatar(null, { id: item.id, assetTypeId: k.type });
    if (!on) throw new Cannot(NONE);
    return { src: renderBody(on), note: "" };
  };

  const s = stages();
  /** Builds what is asked for behind what is shown. `auto`: it opened by itself, so on a failure the picture just stays. */
  async function draw(auto: boolean): Promise<void> {
    const box = h("div", { class: "stage behind" }), stop = new AbortController(), signal = AbortSignal.any([ctx.signal, stop.signal]);
    let v: ViewerHandle | null = null;
    const stage: Stage = { end: (gently) => { stop.abort(); if (gently) void exit(box, { to: "fade" }).then(() => v?.destroy()); else { v?.destroy(); box.remove(); } } };
    s.build(stage);
    floor.append(box); busy.classList.remove("off");
    const live = () => { // the first frame, or a message: now it may be seen
      if (!s.ready(stage)) return false;
      box.classList.remove("behind"); busy.classList.add("off"); void enter(box, { from: "fade" });
      if (view.classList.contains("behind")) { view.classList.remove("behind"); void enter(view, { from: "fade" }); }
      wait.hidden = true;
      return true;
    };
    const fail = (text: string, again: boolean) => {
      if (signal.aborted) return;
      if (auto) return close(false);
      line.textContent = "";
      box.replaceChildren(h("div", { class: "stop" }, h("p", null, text), again ? button({ label: "Try again", size: "s", onPress: () => void draw(false) }).el : null));
      live(); v?.destroy();
    };
    try {
      const k = await kindNow();
      signal.throwIfAborted();
      which.el.hidden = k.is === "emote";
      if (k.is === "emote") {
        const e = h("div", { class: "emote" }); box.append(e);
        if (!await playEmote(e, item!.id, signal)) return fail("This emote has no preview.", false);
        if (live()) line.textContent = "Emotes play on a stand-in body.";
        return;
      }
      const { src, note } = await source(k, signal), api = await loadViewer();
      signal.throwIfAborted();
      // the viewer's own countdown needs a stage people can see: only the first one of an opened view has that
      const first = !auto && !s.shown();
      v = api.mountViewer({ signal }, box, src, { rateLimitUi: first });
      if (first) live();
      await v.ready;
      signal.throwIfAborted();
      if (!first) live();
      busy.classList.add("off"); line.textContent = note;
    } catch (e) {
      if (signal.aborted) return;
      if (e instanceof Cannot) return fail(e.message, false);
      const status = statusOf(e), err = asAvatar3dError(e), retryAfter = err.retryAfter || Number((e as { retryAfter?: unknown }).retryAfter) || 0, why = status === 401 || status === 403 ? "login" : status === 429 ? "rate" : err.kind;
      if (why === "error") report(ctx.name, e);
      fail(plainNote(why, retryAfter), why === "rate" || why === "error");
    }
  }
  function show(auto: boolean): void {
    if (open) return;
    open = true; paintPill();
    view.hidden = false; view.classList.toggle("behind", auto); wait.hidden = !auto;
    if (!auto) { void enter(view, { from: "fade" }); back.el.focus({ preventScroll: true }); }
    void draw(auto);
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
  if (ctx.get("item3d.on") !== "click" && await viewer() && !ctx.signal.aborted && (await kindNow()).is !== "none") show(true);
};
