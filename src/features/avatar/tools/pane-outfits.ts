// Your outfits: what is in them, what they cost, what would change. Wear and Replace only with their switches on, and only after a yes.
import { h } from "../../../core";
import { button, mask } from "../../../ui";
import { disclosure, emptyState, skeleton } from "../../../ui/flow.shared";
import { searchField, textField } from "../../../ui/forms.shared";
import { list } from "../../../ui/list.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { describeDiff, diffLooks, type Look, type OutfitRef } from "../api/avatar.shared";
import { replaceOutfit, saveOutfit, checkOutfitName } from "../api/outfits.shared";
import { wearable } from "../api/wearable.shared";
import { askAndWear } from "../ask.shared";
import { redraw } from "../classic/page.shared";
import { costLabel, isBodyPart, summarizeCost } from "../look/cost";
import type { Diff } from "../look/diff";
import { costBox, failed, picture, pricesOf, waitText } from "../view.shared";
import type { Pane } from "./panel";

const AT_ONCE = 10, items = (n: number) => `${n} item${n === 1 ? "" : "s"}`;
const short = (d: Diff): string => (d.noop ? "same as your avatar now" : [d.added.length && `${d.added.length} to put on`, d.removed.length && `${d.removed.length} to take off`, d.type && `${d.type.from} to ${d.type.to}`, (d.colors.length || d.scales.length) && "body differs"].filter(Boolean).join(", ") || "other adjustments");

export const pane: Pane = (ctx, d) => {
  const own = d.outfits, wear = ctx.get("avatar.wearOutfit"), save = ctx.get("avatar.saveOutfit"), note = h("span", { class: "small muted", role: "status" }), foot = h("div");
  const facts = d.keep("outfit-facts", () => new Map<number, { look: Look; cost: string }>());
  let query = "", loading = false;
  const shown = () => { const q = query.trim().toLowerCase(); return q ? own.rows.filter((o) => o.name.toLowerCase().includes(q)) : own.rows; };
  const rows = list<OutfitRef>({ label: "Your outfits", items: [], key: (o) => String(o.id), rowHeight: 64, signal: ctx.signal, row });
  const more = button({ label: "Load more", onPress: () => { void load(true); } });

  const all = button({ label: "Load items and costs", onPress: () => { void loadFacts(); } });
  /** What is in it, what it costs and how far it is from what you wear, for the next ten. */
  async function loadFacts(): Promise<void> {
    all.set({ busy: true });
    let wrong: unknown = null;
    await Promise.all(own.rows.filter((o) => !facts.has(o.id)).slice(0, AT_ONCE).map(async (o) => {
      try {
        const { look } = await d.getOutfit(ctx, o.id), prices = await pricesOf(ctx, look.assets.filter((a) => !isBodyPart(a)).map((a) => a.id)).catch(() => null);
        facts.set(o.id, { look, cost: (prices && costLabel(summarizeCost(look.assets, prices))) || "price unknown" });
      } catch (e) { wrong = e; }
    }));
    if (ctx.signal.aborted) return;
    all.set({ busy: false }); draw(); rows.refresh();
    d.say(wrong ? `Not all outfits could be loaded.${waitText(wrong)}` : "", "bad");
  }
  function meta(o: OutfitRef): HTMLElement {
    const f = facts.get(o.id);
    return h("span", { class: "small muted", "data-rx": "outfit-meta" }, ...(f ? [`${items(f.look.assets.length)} · `, mask(h("span", null, f.cost), "robux"), ` · ${f.look.type ?? "R15"}`, d.look ? ` · ${short(diffLooks(d.look, f.look))}` : ""] : ["Items and cost: not loaded yet"]));
  }
  function row(o: OutfitRef): HTMLElement {
    return h("div", { class: "entry", "data-outfit": o.id }, picture(ctx, "users/outfits", o.id), h("span", { class: "what", title: o.name }, h("span", null, o.name), meta(o)),
      button({ label: "What would change", kind: "quiet", size: "s", onPress: () => details(o) }).el, wear ? wearButton(o) : null, save ? replaceButton(o) : null);
  }
  function details(o: OutfitRef): void {
    const body = h("div", { class: "stack" }, skeleton("text", { count: 4 })), stop = new AbortController(), life = { signal: AbortSignal.any([ctx.signal, stop.signal]) };
    const win = openDialog({ title: o.name, body });
    void win.closed.then(() => stop.abort());
    const load = () => d.getOutfit(life, o.id).then(({ look }) => {
      body.replaceChildren(costBox(life, look.assets, { prices: true, own: true }), h("h3", null, "Wearing it would change"),
        h("ul", { class: "lines" }, (d.look ? describeDiff(diffLooks(d.look, look)) : ["Your avatar is not loaded."]).map((l) => h("li", null, l))),
        disclosure({ label: `All ${look.assets.length} items`, body: () => h("ul", { class: "lines" }, look.assets.map((a) => h("li", null, `${a.name} (${a.assetType.name})`))) }).el);
    }, (e: unknown) => { if (!life.signal.aborted) body.replaceChildren(failed("Couldn't load this outfit.", e, () => { void load(); })); });
    void load();
  }
  /** Items Roblox deleted are named and left out, so the rest can be worn. */
  function wearButton(o: OutfitRef): HTMLElement {
    const b = button({ label: "Wear", size: "s", onPress: () => { b.set({ busy: true }); d.say("", "good"); void (async () => {
      let w;
      try { w = await wearable(ctx, o.id); } catch { d.say(`Couldn't load "${o.name}".`, "bad"); return; }
      const { look, bad, note } = w, r = await askAndWear(ctx, { title: `Wear "${o.name}"?`, confirm: bad.length ? "Wear the rest" : "Wear it", edit: () => look, ...(note ? { note } : {}) });
      if (r.state === "cancelled") return;
      if (r.state === "done") redraw();
      d.say(r.state === "done" ? `You wear "${o.name}".` : r.text, r.state === "done" ? "good" : "bad");
    })().finally(() => b.set({ busy: false })); } });
    return b.el;
  }
  function replaceButton(o: OutfitRef): HTMLElement {
    const b = button({ label: "Replace", kind: "quiet", size: "s", onPress: () => { b.set({ busy: true }); void replaceOutfit(ctx, o).then((r) => { d.say(r.text, r.ok ? "good" : "bad"); if (r.ok) { facts.delete(o.id); draw(); rows.refresh(); } }, (e: Error) => d.say(e.message, "bad")).finally(() => b.set({ busy: false })); } });
    return b.el;
  }
  function draw(): void {
    const l = shown();
    rows.items(l);
    note.textContent = query.trim() ? `${l.length} of ${own.rows.length}` : `${own.rows.length} outfit${own.rows.length === 1 ? "" : "s"}${own.next === null ? "" : " so far"}`;
    all.el.hidden = !own.rows.some((o) => !facts.has(o.id));
    foot.replaceChildren(...(own.rows.length || loading ? [] : [emptyState({ title: "No outfits yet" })]), ...(own.next && !loading ? [more.el] : []));
  }
  async function load(next = false): Promise<void> {
    if (loading) return;
    loading = true; more.set({ busy: true });
    if (!next) foot.replaceChildren(skeleton("text", { count: 4 }));
    try { await own.load(next); loading = false; draw(); }
    catch (e) { loading = false; if (!ctx.signal.aborted) foot.replaceChildren(failed("Couldn't load your outfits.", e, () => { void load(next); })); }
    finally { more.set({ busy: false }); }
  }
  const name = textField({ label: "Save what you wear as", placeholder: "Outfit name", maxLength: 100, onInput: () => name.set({ error: null }), onSubmit: () => submit() });
  const go = button({ label: "Save outfit", kind: "primary", onPress: () => submit() });
  let saving = false;
  function submit(): void {
    const wrong = checkOutfitName(name.input.value);
    if (wrong) { name.set({ error: wrong }); return; }
    const look = d.look, text = name.input.value.trim();
    if (!look) { d.say("Your avatar is not loaded. Try again in a moment.", "bad"); return; }
    if (saving) return; // Enter in the field does not ask the button
    saving = true; go.set({ busy: true });
    void confirm({ title: `Save "${text}" as a new outfit?`, confirm: "Save outfit", body: h("p", null, `${items(look.assets.length)}: ${look.assets.map((a) => a.name).join(", ")}`) }).then((yes) => yes ? saveOutfit(ctx, text, look) : { ok: false, text: "" }).then((r) => { d.say(r.text, r.ok ? "good" : "bad"); if (r.ok) { name.set({ value: "" }); void load(); } }, (e: Error) => d.say(e.message, "bad")).finally(() => { saving = false; go.set({ busy: false }); });
  }
  d.watch(ctx, () => rows.refresh()); // how far each one is from what you wear
  if (own.rows.length) draw(); else void load();
  return h("div", { class: "stack" }, h("div", { class: "fields" }, searchField({ label: "Search outfits", onSearch: (q) => { query = q; draw(); } }).el, ...(save ? [name.el, h("div", null, go.el)] : []), h("div", null, all.el), note), rows.el, foot);
};
