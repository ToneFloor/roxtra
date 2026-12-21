// Your outfits: what is in them, what they cost, what would change. Wear and Replace only with their switches on, and only after a yes.
import { h } from "../../../core";
import { button } from "../../../ui";
import { disclosure, emptyState, skeleton } from "../../../ui/flow.shared";
import { searchField, textField } from "../../../ui/forms.shared";
import { list } from "../../../ui/list.shared";
import { openDialog } from "../../../ui/window.shared";
import { describeDiff, diffLooks, type OutfitRef } from "../api/avatar.shared";
import { inspect } from "../api/broken";
import { replaceOutfit, saveOutfit, checkOutfitName } from "../api/outfits.shared";
import { askAndWear } from "../ask.shared";
import { redraw } from "../classic/page.shared";
import { badgeText, itemLine, withoutAssets } from "../look/repair";
import { costBox, failed, picture } from "../view.shared";
import type { Pane } from "./panel";

export const pane: Pane = (ctx, d) => {
  const own = d.outfits, wear = ctx.get("avatar.wearOutfit"), save = ctx.get("avatar.saveOutfit"), note = h("span", { class: "small muted", role: "status" }), foot = h("div");
  let query = "", loading = false;
  const shown = () => { const q = query.trim().toLowerCase(); return q ? own.rows.filter((o) => o.name.toLowerCase().includes(q)) : own.rows; };
  const rows = list<OutfitRef>({ label: "Your outfits", items: [], key: (o) => String(o.id), rowHeight: 64, signal: ctx.signal, row });
  const more = button({ label: "Load more", onPress: () => { void load(true); } });

  function row(o: OutfitRef): HTMLElement {
    return h("div", { class: "entry", "data-outfit": o.id }, picture(ctx, "users/outfits", o.id), h("span", { class: "what", title: o.name }, h("span", null, o.name)),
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
    }, (e: unknown) => { if (!life.signal.aborted) body.replaceChildren(failed("This outfit could not be loaded.", e, () => { void load(); })); });
    void load();
  }
  /** Items Roblox deleted are named and left out, so the rest can be worn. */
  function wearButton(o: OutfitRef): HTMLElement {
    const b = button({ label: "Wear", size: "s", onPress: () => { b.set({ busy: true }); void (async () => {
      let look, bad: Awaited<ReturnType<typeof inspect>>["bad"] = [];
      try { look = (await d.getOutfit(ctx, o.id, true)).look; } catch { d.say(`"${o.name}" could not be loaded.`, "bad"); return; }
      try { bad = (await inspect(ctx, o.id)).bad; } catch { /* not known: Roblox names what it refuses */ }
      const target = bad.length ? withoutAssets(look, bad) : look;
      const r = await askAndWear(ctx, { title: `Wear "${o.name}"?`, confirm: bad.length ? "Wear the rest" : "Wear it", edit: () => target, ...(bad.length ? { note: `${badgeText(bad.length)}, so left out: ${bad.map(itemLine).join(", ")}` } : {}) });
      if (r.state === "cancelled") return;
      if (r.state === "done") redraw();
      d.say(r.state === "done" ? `You wear "${o.name}".` : r.text, r.state === "done" ? "good" : "bad");
    })().finally(() => b.set({ busy: false })); } });
    return b.el;
  }
  function replaceButton(o: OutfitRef): HTMLElement {
    const b = button({ label: "Replace", kind: "quiet", size: "s", onPress: () => { b.set({ busy: true }); void replaceOutfit(ctx, o).then((r) => d.say(r.text, r.ok ? "good" : "bad"), (e: Error) => d.say(e.message, "bad")).finally(() => b.set({ busy: false })); } });
    return b.el;
  }
  function draw(): void {
    const l = shown();
    rows.items(l);
    note.textContent = query.trim() ? `${l.length} of ${own.rows.length}` : `${own.rows.length} outfit${own.rows.length === 1 ? "" : "s"}${own.next === null ? "" : " so far"}`;
    foot.replaceChildren(...(own.rows.length || loading ? [] : [emptyState({ title: "No outfits yet" })]), ...(own.next && !loading ? [more.el] : []));
  }
  async function load(next = false): Promise<void> {
    if (loading) return;
    loading = true; more.set({ busy: true });
    if (!next) foot.replaceChildren(skeleton("text", { count: 4 }));
    try { await own.load(next); loading = false; draw(); }
    catch (e) { loading = false; if (!ctx.signal.aborted) foot.replaceChildren(failed("Your outfits could not be loaded.", e, () => { void load(next); })); }
    finally { more.set({ busy: false }); }
  }
  const name = textField({ label: "Save what you wear as", placeholder: "Outfit name", maxLength: 100, onInput: () => name.set({ error: null }), onSubmit: () => submit() });
  const go = button({ label: "Save outfit", kind: "primary", onPress: () => submit() });
  function submit(): void {
    const wrong = checkOutfitName(name.input.value);
    if (wrong) { name.set({ error: wrong }); return; }
    go.set({ busy: true });
    void saveOutfit(ctx, name.input.value).then((r) => { d.say(r.text, r.ok ? "good" : "bad"); if (r.ok) { name.set({ value: "" }); void load(); } }, (e: Error) => d.say(e.message, "bad")).finally(() => go.set({ busy: false }));
  }
  if (own.rows.length) draw(); else void load();
  return h("div", { class: "stack" }, h("div", { class: "fields" }, searchField({ label: "Search outfits", onSearch: (q) => { query = q; draw(); } }).el, ...(save ? [name.el, h("div", null, go.el)] : []), note), rows.el, foot);
};
