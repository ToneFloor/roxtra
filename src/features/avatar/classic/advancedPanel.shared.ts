// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-97.js (accessory refinement ~5040-5160, layered move ~6198-6248). Only the behaviour.
// "Advanced": wear by id, take one item off, the order of layered clothing, and moving, turning or resizing an accessory. Every change is one
// press on a control of ours, made on what is worn at that moment, with an Undo beside the answer.
import { h, type Ctx } from "../../../core";
import { many } from "../../../core/format";
import { button, iconButton } from "../../../ui";
import { collapse, emptyState, segments, skeleton, swap } from "../../../ui/flow.shared";
import { slider, textField } from "../../../ui/forms.shared";
import { iClose, iEdit, iGrip } from "../../../ui/icons";
import { sortable } from "../../../ui/list.shared";
import { addMany, getRules, gridCaps, isLayered, layerSequence, onWorn, placeLayer, sameExtras, wornNow, type Edit, type Look, type Rules, type WAsset } from "../api/avatar.shared";
import { findPasted } from "../api/items.shared";
import { askAndWear, toneOf, wearNow, type Answer } from "../ask.shared";
import { mergeRefine, AXES, AXIS_NAMES, canRefine, ends, flip, refineBounds, refineOf, REFINE_DEFAULT, withRefine, type Refine } from "../look/refine";
import { failed } from "../view.shared";
import { onTouched, redraw } from "./page.shared";

export const ADVANCED_CSS = `
.adv{display:grid;gap:var(--rx-s3)}.adv h3{margin:0}
.adv ul{margin:0;padding:0;list-style:none}
.adv li{border-top:1px solid var(--rx-line)}.adv li>.line{display:flex;align-items:center;gap:var(--rx-s1);min-height:40px}
.adv .what{flex:1;min-width:0}.adv .what>*{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.adv .edit{display:grid;gap:var(--rx-s2);padding:var(--rx-s2) 0 var(--rx-s3)}
.adv .say:empty{display:none}`;
const GROUPS = [{ value: "position", label: "Move" }, { value: "rotation", label: "Turn" }, { value: "scale", label: "Resize" }] as const;

export type Report = (text: string, tone?: "good" | "bad", undo?: () => void) => void;
/** Puts these items back as they were, whatever else is worn by now. */
const restore = (before: Look, ids: readonly number[]): Edit => (cur) => ({ ...cur, assets: [...cur.assets.filter((a) => !ids.includes(a.id)), ...before.assets.filter((a) => ids.includes(a.id))] });

export function advanced(ctx: Ctx, say: Report): HTMLElement {
  let rules: Rules | null = null, now: Look | null = null, reads = 0, acts = 0, queue = Promise.resolve(), order: number[] = [] /* the layers as they stand here, the outermost first */, moves = 0 /* of them, not saved yet */;
  const rows = new Map<number, { a: WAsset; grip: boolean; li: HTMLElement }>();
  const layers = h("ul", { "aria-label": "Layered clothing" }), others = h("ul", { "aria-label": "Worn items" }), layerBox = h("section", { hidden: true }, h("h3", null, "Layers"), h("p", { class: "small muted" }, "The top one is drawn over the others."), layers);
  const worn = h("div", null, skeleton("text", { count: 4 }));

  /** One after the other: a press while something is saved waits for it. `ids`: what this press touches, so Undo puts back just that. */
  function act(edit: Edit, done: string, ids: readonly number[] | null, run: () => Promise<Answer> = () => wearNow(ctx, edit, done)): Promise<void> {
    acts++; say("Saving…");
    return queue = queue.then(async () => {
      reads++; // an answer from before this change is old
      const before = now, r = await run();
      acts--;
      if (r.look) draw(r.look); else void load();
      if (r.state !== "done") { say(r.text, toneOf(r)); return; }
      redraw();
      say(done, "good", before && ids ? () => { void act(restore(before, ids), "Undone", null); } : undefined);
    });
  }

  // ── wear by id ──
  const ids = textField({ label: "Item links or IDs", placeholder: "One or more, with spaces or on lines of their own", rows: 2 }); // not size "s": that is 32 px high, one line
  const go = button({ label: "Wear on top", size: "s", onPress: () => { void (async () => {
    go.set({ busy: true });
    try {
      const r = await getRules(ctx), f = await findPasted(ctx, ids.input.value, r);
      ids.set({ error: f.errors.length ? f.errors.join(". ") : null });
      if (!f.items.length) return;
      await act((c) => c, `Wearing ${f.items.map((i) => i.name).join(", ")}`, null, () => askAndWear(ctx, { title: f.items.length === 1 ? `Wear "${f.items[0]!.name}"?` : `Wear ${f.items.length} items?`, confirm: "Wear on top", label: `Wear ${many(f.items.length, "item")} by ID`,
        edit: (cur) => { const p = addMany(cur.assets, f.items, r, gridCaps(r)); return p.added.length ? { ...cur, assets: p.assets } : { error: p.errors.join(". ") || "Nothing to wear." }; } }));
    } catch { if (!ctx.signal.aborted) say("The items couldn't be looked up. Try again.", "bad"); } finally { go.set({ busy: false }); }
  })(); } });

  // ── one row ──
  function adjust(a: WAsset): HTMLElement {
    const bounds = refineBounds(rules, a.assetType.name), was = refineOf(a), draft: Refine = structuredClone(was), box = h("div");
    const show = (k: (typeof GROUPS)[number]["value"]) => h("div", null, AXES.map((x) => {
      const [min, max] = ends(bounds, k, x), f = flip(k, x);
      return slider({ label: AXIS_NAMES[k][x], min, max, step: k === "rotation" ? 1 : 0.01, value: draft[k][x] * f, format: (v) => k === "rotation" ? `${Math.round(v)}°` : v.toFixed(2), onInput: (v) => { draft[k][x] = v * f; } }).el;
    }));
    const save = (make: (now: Refine) => Refine, done: string) => act((cur) => { const it = cur.assets.find((x) => x.id === a.id), w = withRefine(cur.assets, a.id, make(it ? refineOf(it) : was), rules); return "error" in w ? w : { ...cur, assets: w.assets }; }, done, [a.id]);
    box.append(show("position"));
    return h("div", { class: "edit" }, segments({ label: "What to change", size: "s", value: "position", choices: [...GROUPS], onChange: (k) => { void swap(box, show(k), { from: "fade" }); } }).el, box,
      h("div", { class: "row" }, button({ label: "Apply", size: "s", onPress: () => { void save((now) => mergeRefine(was, draft, now), `Adjusted ${a.name}`); } }).el, button({ label: "Reset", kind: "quiet", size: "s", onPress: () => { void save(() => REFINE_DEFAULT, `Reset ${a.name}`); } }).el));
  }
  /** An item's row stays as long as the item is as it was: a change somewhere else must not close or reset what is open in it. */
  function row(a: WAsset, layered: boolean): HTMLElement {
    const old = rows.get(a.id), li = old && old.grip === layered && sameExtras(old.a, a) ? old.li : newRow(a, layered);
    rows.set(a.id, { a, grip: layered, li });
    return li;
  }
  function newRow(a: WAsset, layered: boolean): HTMLElement {
    const grip = layered ? iconButton({ icon: iGrip, label: `Move ${a.name}`, kind: "quiet", size: "s" }).el : null;
    grip?.setAttribute("data-rx-grip", "");
    const li = h("li", { "data-rx": "adv-item", "data-id": a.id });
    const edit = canRefine(rules, a.assetType.id) ? iconButton({ icon: iEdit, label: `Adjust ${a.name}`, kind: "quiet", size: "s", onPress: () => {
      const old = li.querySelector<HTMLElement>(".edit");
      if (old) { void collapse(old, false).then(() => old.remove()); return; }
      const box = adjust(a); box.hidden = true; li.append(box); void collapse(box, true);
    } }).el : null;
    const off = iconButton({ icon: iClose, label: `Take off ${a.name}`, kind: "quiet", size: "s", onPress: () => { off.set({ busy: true }); void act((cur) => cur.assets.some((x) => x.id === a.id) ? { ...cur, assets: cur.assets.filter((x) => x.id !== a.id) } : { error: "That item is not worn any more." }, `Took off ${a.name}`, [a.id]).finally(() => off.set({ busy: false })); } });
    li.append(h("div", { class: "line" }, grip, h("span", { class: "what", title: a.name }, h("span", null, a.name), h("span", { class: "small muted" }, a.assetType.name)), edit, off.el));
    return li;
  }
  function draw(l: Look): void {
    now = l;
    const seq = layerSequence(l.assets).reverse(), fill = (ul: HTMLElement, lis: HTMLElement[]) => { if (lis.length !== ul.childElementCount || lis.some((li, i) => li !== ul.children[i])) ul.replaceChildren(...lis); };
    for (const id of rows.keys()) if (!l.assets.some((a) => a.id === id)) rows.delete(id);
    if (!moves) { order = seq.map((a) => a.id); fill(layers, seq.map((a) => row(a, seq.length > 1))); }
    fill(others, l.assets.filter((a) => !isLayered(a.assetType.id)).map((a) => row(a, false)));
    layerBox.hidden = !seq.length;
    if (!l.assets.length) worn.replaceChildren(emptyState({ title: "Nothing worn" }));
    else if (!worn.contains(others)) void swap(worn, h("div", { class: "adv" }, layerBox, others), { from: "fade" });
  }
  sortable(layers, { grip: "[data-rx-grip]", signal: ctx.signal, label: (li) => li.querySelector(".what>span")?.textContent ?? "", onMove: (from, to) => {
    const id = order[from], seq = [...order].reverse();
    if (!id) return;
    order.splice(from, 1); order.splice(to, 0, id); moves++;
    const want = [...order].reverse();
    // the place the user saw: counted again on what is worn when it is sent
    void act((cur) => {
      const have = layerSequence(cur.assets).map((a) => a.id), on = (x: number) => have.includes(x);
      if (have.join() !== seq.filter(on).join()) return { error: "Your layers changed somewhere else. Look at the new order and try again." };
      const next = placeLayer(cur.assets, have, id, want.filter(on).indexOf(id));
      return next ? { ...cur, assets: next } : { error: "That layer is already there." };
    }, "Layer order saved", seq).finally(() => { moves--; if (now) draw(now); }); // after a no the row goes back
  } });
  async function load(): Promise<void> {
    const mine = ++reads;
    try { if (!rules) { rules = await getRules(ctx); rows.clear(); } const l = await wornNow(ctx); if (mine === reads) draw(l); } // the rules decide who has an "Adjust"
    catch (e) { if (!ctx.signal.aborted && !now && mine === reads) worn.replaceChildren(failed("Couldn't load your avatar.", e, () => { worn.replaceChildren(skeleton("text", { count: 4 })); void load(); })); }
  }
  onWorn(ctx, draw);
  onTouched(ctx, () => { if (!acts) void load(); });
  void load();
  return h("div", { class: "adv", "data-rx": "advanced" }, ids.el, h("div", null, go.el), worn);
}
/** The one line that says what happened, with Undo while it makes sense. When its place is gone by then, a message in the corner says it. */
export function reporter(ctx: Ctx): { el: HTMLElement; say: Report } {
  const el = h("div", { class: "row say small", role: "status" });
  let turn = 0;
  return { el, say(text, tone, undo) {
    const mine = ++turn;
    if (ctx.signal.aborted && text) void import("../../../ui/toast.shared").then((m) => m.toast({ text, kind: tone ?? "info" }));
    el.replaceChildren(...(text ? [h("span", { class: tone === "bad" ? "err" : tone === "good" ? "ok" : "muted" }, text)] : []), ...(undo ? [button({ label: "Undo", kind: "quiet", size: "s", onPress: undo }).el] : []));
    if (tone === "good") ctx.after(12_000, () => { if (mine === turn) el.replaceChildren(); });
  } };
}
