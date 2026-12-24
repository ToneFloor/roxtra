// The Tools menu: what the ROXTRA tab beside Roblox's editor has, inside this editor. Each one shows only while its own setting is on.
import { h, type Ctx, type SettingId } from "../../../../../core";
import { many } from "../../../../../core/format";
import { item as itemRow, text } from "../../../../../core/lookups";
import { button, mount } from "../../../../../ui";
import { chip, emptyState, skeleton } from "../../../../../ui/flow.shared";
import { textField } from "../../../../../ui/forms.shared";
import { iDice } from "../../../../../ui/icons";
import { decodeLook, encodeLook } from "../../../look/code";
import { rollSlots, applyRoll, type RollSlot } from "../../../look/owned";
import { cutText, parseRefs } from "../../../look/refs";
import type { WAsset } from "../../../look/types";
import { makeDesk } from "../../../tools/desk";
import { ownedPage } from "../../../tools/ownedPage";
import { copyButton, failed, VIEW_CSS } from "../../../view.shared";
import { addRefs, toItem, wearLater } from "../add";
import type { Editor, Screen } from "../app";
import { get, part } from "../life";

type Entry = { id: string; name: string; about: string; on: () => boolean; open: (e: Editor, ctx: Ctx) => HTMLElement };
const any = (...ids: SettingId[]) => () => ids.some((i) => get(i) === true);
const timed = (id: SettingId) => () => get("avatar.tools") === true && get(id) === true; // without the avatar tools nothing carries these out
/** The panes of the ROXTRA tab bring these class names. In a root of their own, so they don't meet ours. */
const PANE_CSS = `${VIEW_CSS}.entry{display:flex;align-items:center;gap:var(--rx-s3);min-height:64px;border-top:1px solid var(--rx-line)}.entry .pic{width:48px;height:48px;flex:none}.entry .what{flex:1;min-width:0}.fields{display:flex;flex-wrap:wrap;gap:var(--rx-s3);align-items:end}.fields>*{flex:1 1 180px;max-width:320px}
.slots{display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:var(--rx-s3)}.slot{position:relative;display:grid;gap:var(--rx-s1);align-content:start}.warn{color:var(--rx-warn)}.bad{color:var(--rx-neg)}`;
const pane = (load: () => Promise<{ pane: (ctx: Ctx, d: ReturnType<typeof makeDesk>) => HTMLElement }>) => (e: Editor, ctx: Ctx): HTMLElement => {
  const el = h("div"), { box } = mount(el, { signal: ctx.signal, closed: true, css: PANE_CSS }), desk = makeDesk(ctx, e.me, (t, tone) => e.say(t, tone ?? "info"));
  const go = () => { box.replaceChildren(skeleton("box", { height: 240 })); Promise.all([load(), desk.load()]).then(([m]) => { if (!ctx.signal.aborted) box.replaceChildren(m.pane(ctx, desk)); }, (x: unknown) => { if (!ctx.signal.aborted) box.replaceChildren(failed("Couldn't load this.", x, go)); }); };
  go();
  return el;
};

function code(e: Editor): HTMLElement {
  const field = textField({ label: "Paste a look code", placeholder: "RXA1~…", rows: 3 }), ok = button({ label: "Try it on", onPress: () => use() });
  async function use(): Promise<void> {
    const l = decodeLook(field.input.value);
    if (!l) return field.set({ error: "This is not a whole look code" });
    field.set({ error: null }); ok.set({ busy: true });
    try {
      let gone = 0;
      const on = await wearLater(e, true, async () => {
        const rows = await Promise.all(l.assets.map((a) => itemRow(e.ctx, `Asset:${a.id}`))); // a code has no names, and says itself what kind an item is: Roblox knows better
        const assets = l.assets.flatMap((a, i): WAsset[] => { const r = rows[i], t = r?.["assetType"]; return r && typeof t === "number" ? [toItem(a.id, text(r["name"]) ?? a.name, t)] : []; });
        gone = l.assets.length - assets.length; return { look: { ...l, assets }, kind: "own" };
      });
      if (on) e.say(gone ? `The look is on, without ${many(gone, "item")} Roblox does not have any more` : "The look is on. Save it if you like it.", "good");
    } catch (x) { e.oops("The items couldn't be looked up.", x); } finally { ok.set({ busy: false }); }
  }
  return h("div", { class: "form" }, h("section", null, h("h3", null, "Share this avatar"), h("p", { class: "muted small" }, "A short text with the items, colors and size. Whoever has ROXTRA can try it on."), h("div", { class: "actions" }, copyButton("Copy the look code", () => encodeLook(e.store.look)))), h("section", null, field.el, h("div", { class: "actions" }, ok.el)));
}
function byId(e: Editor): HTMLElement {
  const out = h("p", { class: "small", role: "status" }), field = textField({ label: "Item links or IDs", placeholder: "One or more, with spaces or on lines of their own", rows: 4 }), ok = button({ label: "Put on", onPress: async () => {
    const pasted = field.input.value, refs = parseRefs(pasted);
    if (!refs.length) return field.set({ error: "No link or ID in there" });
    field.set({ error: null }); ok.set({ busy: true });
    try { const r = await addRefs(e, refs); out.textContent = [r.on ? `${r.on} put on.` : "", cutText(pasted), ...r.failed].filter(Boolean).join(" "); } catch (x) { e.oops("The items couldn't be looked up.", x); } finally { ok.set({ busy: false }); }
  } });
  return h("div", { class: "form" }, h("p", { class: "muted small" }, "This tries them on. Save only works for items you own."), field.el, h("div", { class: "actions" }, ok.el), out);
}
function tester(e: Editor): HTMLElement {
  const out = h("p", { class: "small", role: "status" }), field = textField({ label: "Item or bundle links (you can leave this empty)", rows: 3 }); // no toast: the window would cover it
  return h("div", { class: "form" }, h("p", { class: "muted" }, "The UGC Tester shows any items on an avatar in 3D, in a window over this page. Nothing is worn or bought."), field.el, h("div", { class: "actions" }, button({ label: "Open the UGC Tester", onPress: () => { out.textContent = cutText(field.input.value); e.host({ rxEditor: "tester", items: parseRefs(field.input.value) }); } }).el), out);
}
const KINDS: readonly [number, string][] = [[41, "Hair"], [8, "Hats"], [42, "Face"], [43, "Neck"], [44, "Shoulder"], [45, "Front"], [46, "Back"], [47, "Waist"], [11, "Shirts"], [12, "Pants"], [2, "T-Shirts"], [67, "Jackets"], [66, "3D pants"], [65, "3D shirts"]];
/** A random look from what you own, tried on here. Save keeps it, Undo brings back the last one. */
function roller(e: Editor): HTMLElement {
  const use = new Set([41, 8, 11, 12]), pools = new Map<number, WAsset[]>(), locked = new Set<number>(), note = h("p", { class: "small muted", role: "status" }), locks = h("div", { class: "actions" });
  const go = button({ label: "Roll", icon: iDice, onPress: () => roll() });
  async function roll(): Promise<void> {
    const want = [...use]; // the kinds at the press: more of them can be chosen while these load
    if (!want.length) { note.textContent = "Choose what to roll first"; return; }
    go.set({ busy: true });
    try {
      const on = await wearLater(e, true, async () => {
        await Promise.all(want.filter((t) => !pools.has(t)).map(async (t) => { pools.set(t, (await ownedPage(e.ctx, t, null)).rows.map((r) => toItem(r.id, r.name || `#${r.id}`, t))); }));
        const slots: RollSlot[] = want.filter((t) => !locked.has(t) && pools.get(t)!.length).map((t) => ({ typeId: t, typeName: KINDS.find(([k]) => k === t)![1], pool: pools.get(t)! })), won = rollSlots(slots, new Map());
        if (!slots.length) { note.textContent = "You own nothing of these kinds, or everything is locked"; return null; }
        return (d) => ({ ...d, look: { ...d.look, assets: applyRoll(d.look.assets, slots, won) } });
      });
      if (!on) return;
      note.textContent = "Lock a kind to keep it on the next roll. Undo brings back the one before.";
      go.set({ label: "Roll again" });
    } catch (x) { e.oops("Your items couldn't be loaded.", x); } finally { go.set({ busy: false }); }
  }
  const drawLocks = () => locks.replaceChildren(...KINDS.filter(([t]) => use.has(t)).map(([t, name]) => chip({ label: locked.has(t) ? `${name}: locked` : `Lock ${name.toLowerCase()}`, pressed: locked.has(t), onPress: () => { if (!locked.delete(t)) locked.add(t); drawLocks(); } }).el));
  const kinds = h("div", { class: "actions" }, KINDS.map(([t, name]) => { const c = chip({ label: name, pressed: use.has(t), onPress: () => { if (!use.delete(t)) use.add(t); locked.delete(t); c.set({ pressed: use.has(t) }); drawLocks(); } }); return c.el; }));
  drawLocks();
  return h("div", { class: "form" }, h("section", null, h("h3", null, "Roll these"), kinds), h("div", { class: "actions" }, go.el), note, locks);
}

export const ENTRIES: readonly Entry[] = [
  { id: "rotator", name: "Outfit rotator", about: "Changes your outfit every few minutes or hours", on: timed("avatar.rotator"), open: pane(() => import("../../../tools/pane-rotator")) },
  { id: "games", name: "Outfits per game", about: "Another outfit for each game", on: timed("avatar.outfitPerGame"), open: pane(() => import("../../../tools/pane-games")) },
  { id: "roller", name: "Outfit roller", about: "A random look from what you own", on: any("avatar.multiEquip"), open: roller },
  { id: "code", name: "Look code", about: "Share a look as a short text, or try one on", on: any("avatar.tools"), open: code },
  { id: "tester", name: "UGC Tester", about: "Any items on an avatar in 3D", on: any("avatar.ugcTester"), open: tester },
  { id: "ids", name: "Wear by ID", about: "Several links or IDs at once", on: any("avatar.quick", "avatar.advanced"), open: byId },
];
export const screen: Screen = (e, ctx) => {
  const el = h("div", { class: "form" });
  let now = part(ctx);
  ctx.undo(() => now.end());
  const menu = () => {
    now.end();
    const list = ENTRIES.filter((x) => x.on() && (x.id !== "tester" || e.hello.tester));
    el.replaceChildren(...(list.length ? list.map((x) => h("section", null, h("div", { class: "actions", style: { alignItems: "center" } }, button({ label: x.name, onPress: () => { now.end(); now = part(ctx); el.replaceChildren(h("div", { class: "actions" }, button({ label: "All tools", kind: "quiet", size: "s", onPress: menu }).el), h("h3", null, x.name), x.open(e, now.ctx)); } }).el, h("span", { class: "small muted" }, x.about)))) : [emptyState({ title: "No tools are turned on", text: "Turn them on in ROXTRA's settings, under Avatar." })]));
  };
  ctx.watch(["avatar.rotator", "avatar.outfitPerGame", "avatar.multiEquip", "avatar.tools", "avatar.ugcTester", "avatar.quick", "avatar.advanced"], menu);
  menu();
  return el;
};
