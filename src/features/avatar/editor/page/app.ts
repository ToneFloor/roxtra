// The editor's frame: 3D on the left, lists or a tool on the right, Save at the bottom. Every tool is a file of its own that loads when it is opened.
import { h, report, type Ctx } from "../../../../core";
import { many } from "../../../../core/format";
import { button, focused, iconButton, mount } from "../../../../ui";
import { skeleton, swap } from "../../../../ui/flow.shared";
import { openMenu, tooltip } from "../../../../ui/float.shared";
import { iBolt, iCamera, iCart, iGear, iLayers, iLeft, iMove, iPerson, iPlay, iRedo, iUndo } from "../../../../ui/icons";
import { toast, undoable } from "../../../../ui/toast.shared";
import type { Rules } from "../../look/types";
import { failed, VIEW_CSS, waitText } from "../../view.shared";
import type { Hello, Say } from "../link";
import { browse, firstSpot } from "./browse";
import { part } from "./life";
import { rulesNow } from "./now";
import { reader } from "./reads";
import { makeStage, readPrefs, type Prefs, type Stage } from "./stage";
import { changeCount, issues, makeStore, onto, type Doc, type Issue, type Store } from "./state";
import { CSS } from "./style";
import { watchBar } from "./visible";
import { wornList } from "./worn";

export type Editor = {
  readonly ctx: Ctx; readonly me: number; readonly hello: Hello; readonly store: Store; readonly stage: Stage;
  rules: Rules | null; prefs: Prefs | null;
  /** The avatar is here. Before that nothing can be taken from the editor or put on it, and this says so. */
  loaded(): boolean;
  issues(): Issue[];
  say(text: string, kind?: "info" | "good" | "bad"): void;
  oops(what: string, e: unknown): void;
  /** Opens a tool on the right. */
  view(name: ViewName, arg?: unknown): void;
  /** Back to the lists. */
  home(): void;
  /** Tell the page around us. */
  host(s: Say): void;
  onPrefs(run: () => void): void;
  setPref(k: keyof Prefs, v: boolean): Promise<void>;
};
export type Screen = (e: Editor, ctx: Ctx, arg?: unknown) => HTMLElement;
const VIEWS = {
  adjust: ["Move, turn, resize", () => import("./tools/adjust")], layers: ["Layer order", () => import("./tools/layers")], picture: ["Profile picture", () => import("./tools/picture")],
  shot: ["Screenshot", () => import("./tools/shot")], render: ["Roblox's picture", () => import("./tools/render")], settings: ["Settings", () => import("./tools/settings")], cart: ["What you don't own", () => import("./tools/cart")],
  tools: ["Tools", () => import("./tools/more")],
} as const satisfies Record<string, readonly [string, () => Promise<{ screen: Screen }>]>;
export type ViewName = keyof typeof VIEWS;
const EMPTY = { look: { type: null, assets: [], colors: null, scales: null }, bg: undefined } as const;

export function openEditor(ctx: Ctx, hello: Hello, host: (s: Say) => void): void {
  const root = h("div", { style: { height: "100%" } });
  document.body.append(root);
  const { box } = mount(root, { signal: ctx.signal, closed: true, css: VIEW_CSS + CSS });
  const prefs = readPrefs(), store = makeStore(structuredClone(EMPTY) as never), stage = makeStage(ctx, hello.me, prefs, hello.theme === "dark"), prefRuns = new Set<() => void>(), spot = firstSpot(!!new URLSearchParams(location.search).get("avatarHistory")), right = h("div", { class: "right" });
  let view = part(ctx);
  const e: Editor = {
    ctx, me: hello.me, hello, store, stage, rules: null, prefs: null, host,
    loaded() { if (!store.ready) e.say("Your avatar is still loading. Try again in a moment."); return store.ready; },
    issues: () => store.ready ? issues(store.look, e.rules?.wearableAssetTypes?.map((t) => t.id)) : [],
    say: (text, kind = "info") => { toast({ text, kind }); },
    oops: (what, x) => { if (ctx.signal.aborted || (x as Error | null)?.name === "AbortError") return; report("avatar editor", x); toast({ text: what + waitText(x), kind: "bad" }); },
    view(name, arg) {
      view.end(); view = part(ctx);
      const [title, load] = VIEWS[name], life = view.ctx, out = h("div", { class: "scroll" }, skeleton("box", { height: 240 }));
      const go = () => load().then((m) => { if (!life.signal.aborted) out.replaceChildren(m.screen(e, life, arg)); }, (x: unknown) => { if (!life.signal.aborted) out.replaceChildren(failed("Couldn't load this.", x, () => void go())); });
      const back = iconButton({ icon: iLeft, label: "Back to your items", kind: "quiet", onPress: () => e.home() });
      void swap(right, h("div", { class: "page", "data-view": name }, h("div", { class: "head" }, back.el, h("h2", null, title)), out), { from: "right" });
      box.scrollTop = box.scrollHeight; // one above the other, it is under what was pressed
      void go();
    },
    home() { view.end(); view = part(ctx); void swap(right, browse(e, view.ctx, spot), { from: "left" }); },
    onPrefs: (run) => { prefRuns.add(run); },
    async setPref(k, v) { const { EDITOR_KEYS } = await import("./stage"); await chrome.storage.local.set({ [EDITOR_KEYS[k]]: v }); e.prefs = { ...e.prefs!, [k]: v }; for (const r of prefRuns) r(); },
  };
  void prefs.then((p) => { e.prefs = p; for (const r of prefRuns) r(); });

  // ── on the 3D view ──
  const tool = (icon: string, label: string, open: () => void | Promise<unknown>) => iconButton({ icon, label, kind: "quiet", onPress: () => { if (e.loaded()) return open(); } });
  const play = tool(iPlay, "Play an animation", () => import("./tools/play").then((m) => m.playMenu(e, play.el)));
  const pics = tool(iCamera, "Pictures", () => { openMenu(pics.el, { label: "Pictures", items: [{ label: "Screenshot", onPress: () => e.view("shot") }, { label: "Roblox's picture", onPress: () => e.view("render") }] }); });
  stage.top.append(h("div", { class: "tools", role: "toolbar", "aria-label": "Tools" }, tool(iMove, "Move, turn, resize", () => e.view("adjust")).el, tool(iLayers, "Layer order", () => e.view("layers")).el, tool(iPerson, "Profile picture", () => e.view("picture")).el, pics.el, play.el),
    h("div", { class: "tools row" }, tool(iBolt, "Tools", () => e.view("tools")).el, iconButton({ icon: iGear, label: "Settings", kind: "quiet", onPress: () => e.view("settings") }).el));

  // ── the bar ──
  const undo = iconButton({ icon: iUndo, label: "Undo (Ctrl+Z)", kind: "quiet", disabled: true, onPress: () => store.undo() }), redo = iconButton({ icon: iRedo, label: "Redo (Ctrl+Y)", kind: "quiet", disabled: true, onPress: () => store.redo() });
  const line = h("div", { class: "say", role: "status" }, "Loading your avatar…"), cart = button({ label: "What it costs", icon: iCart, kind: "quiet", disabled: true, onPress: () => e.view("cart") }), drop = button({ label: "Discard", kind: "quiet", disabled: true, onPress: () => { const was = store.doc, from = store.saved; store.set(from, "undo"); undoable("Your changes are gone", () => store.set(onto(from, was, store.saved), "undo")); follow(from); } }); // follow: what stood against them may have hidden a newer avatar
  cart.el.classList.add("cost"); cart.el.setAttribute("aria-label", "What it costs"); tooltip(cart.el, () => cart.el.offsetWidth < 60 ? "What it costs" : ""); // in a narrow window only its icon is left
  const saveBox = watchBar(h("div", { class: "savebox" }), ctx.signal);
  const reads = reader(ctx, hello.me, store, host);
  let saving = false;
  const save = button({ label: "Save", kind: "primary", disabled: true, onPress: () => { if (saving) return; saving = true; reads.stale(); save.set({ busy: true }); void import("./save").then((m) => m.pressSave(e, saveBox)).catch((x: unknown) => e.oops("Nothing was sent.", x)).finally(() => { saving = false; save.set({ busy: false }); bar(); }); } });
  save.el.dataset["rx"] = "rxav-save";
  saveBox.append(save.el);
  const bar = () => {
    if (!store.ready) return;
    const n = changeCount(store.saved, store.doc), wrong = e.issues();
    undo.set({ disabled: !store.canUndo }); redo.set({ disabled: !store.canRedo }); drop.set({ disabled: !n }); cart.set({ disabled: false });
    save.set({ disabled: !n && !store.unsure || !!wrong.length });
    line.classList.toggle("warn", !!wrong.length);
    line.textContent = wrong.length ? wrong[0]!.text : n ? `${many(n, "change")} not saved` : store.unsure ? "The last Save got no answer. Save again to be sure." : "Everything is saved";
  };
  // Save is far left: Roblox's chat bar lies over the bottom right corner, our own messages over the middle, and a covered Save does nothing
  box.append(h("div", { class: "app" }, h("div", { class: "left" }, stage.el, wornList(e), h("div", { class: "bar" }, line, saveBox, drop.el, h("span", { class: "gap" }), undo.el, redo.el, cart.el)), right));
  e.home();

  // ── one change, three places to show it ──
  let due = 0;
  const show = () => { due ||= requestAnimationFrame(() => { due = 0; stage.show(store.doc); }); };
  store.on((_, why) => { show(); if (why !== "live") bar(); }, ctx.signal);
  ctx.on(window, "keydown", (k) => {
    if (!k.isTrusted || !(k.ctrlKey || k.metaKey) || k.altKey || k.target !== root && k.target !== document.body) return; // a window over the editor has keys of its own
    const at = focused(box), key = k.key.toLowerCase(), back = key === "z" && !k.shiftKey, forth = key === "y" || key === "z" && k.shiftKey;
    if (!back && !forth || at && !at.matches("button,a,[tabindex],[type=range],[type=checkbox]")) return; // a field, or a box of its own that may hold one: the event names only `root`
    k.preventDefault();
    if (back) store.undo(); else store.redo();
  });

  // ── the avatar ──
  let turn = 0;
  /** What Roblox has, read again until it says all of it: the background can be missing alone. A newer turn or a Save takes over. */
  const follow = (had?: Doc): void => { const mine = ++turn; void ctx.again(async () => { if (mine !== turn || saving || !store.ready) return; await reads.again(had); if (store.saved.bg === undefined) throw new Error("no word on the background"); }); };
  const begin = async (): Promise<void> => {
    const rules = () => rulesNow(ctx).then((r) => { e.rules = r; bar(); });
    if (!await reads.first(rules().catch(() => { void ctx.again(rules); }))) return;
    if (store.saved.bg === undefined) follow(store.saved);
    void import("./recovery").then((m) => m.offerRecovery(e)).catch((x: unknown) => report("avatar editor", x));
    // a tool of the Tools menu changed what is worn. The code that changes anything comes after the avatar, so it is there before Save is pressed
    const { onWorn } = await import("../../api/avatar.shared");
    onWorn(ctx, (look) => { host({ rxEditor: "saved" }); if (!saving) follow(look.assets.length ? store.saved : undefined); });
  };
  void begin().catch((x: unknown) => { if (!ctx.signal.aborted) report("avatar editor", x); });
  ctx.back(10_000, () => { if (!saving) follow(store.saved); }); // the avatar can have changed elsewhere
}
