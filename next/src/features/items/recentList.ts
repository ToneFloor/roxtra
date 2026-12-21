// "Recently viewed": the list itself, for the card on item pages and for the top of the catalog.
import { h, report, type Ctx } from "../../core";
import { button, iconButton, mask, type Child } from "../../ui";
import { disclosure, emptyState, reorder, skeleton, swap } from "../../ui/flow.shared";
import { iClose } from "../../ui/icons";
import { thumb } from "../../core/lookups";
import { asker } from "./ask";
import { agoText, currentPrice, itemHref, itemKey, manyItems, robux, type ItemDetails } from "./parse.shared";
import { changeRecent, clearUntil, priceChange, readRecent, type Recent } from "./recent";

export const RECENT_CSS = `
.rec{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px 16px}
.rec>li{display:flex;align-items:center;gap:12px;min-width:0;height:56px}
.rec .pic{flex:none;width:48px;height:48px;border-radius:var(--rx-r2);background:var(--rx-surface-3);object-fit:cover}
.rec .txt{flex:1;min-width:0}.rec .txt>*{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rec a{font-weight:600}
.top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px}`;

/** "R$ 70 · down R$ 10", from what was saved and what Roblox says today. */
export function priceWords(e: Pick<Recent, "price">, now: ItemDetails | undefined): string {
  if (!now) return e.price == null ? "" : robux(e.price);
  const price = currentPrice(now), c = e.price === undefined ? null : priceChange(e.price, price);
  const words = { same: "", cheaper: `down ${robux(c?.diff ?? 0)}`, pricier: `up ${robux(c?.diff ?? 0)}`, offSale: "now off sale", backOnSale: "back on sale" }[c?.kind ?? "same"];
  return [words === "now off sale" ? "" : price === null ? "Off sale" : robux(price), words].filter(Boolean).join(" · ");
}

export function recentList(ctx: Ctx, me: number, ready: Promise<unknown>): HTMLElement {
  const ask = asker(ctx), box = h("div", null, skeleton("box", { height: 56 })), list = h("ul", { class: "rec" }), count = h("span", { class: "muted" });
  let shown: Recent[] = [];
  const say = () => { count.textContent = `${shown.length} item${shown.length === 1 ? "" : "s"}, kept on this computer only`; };
  const nothing = () => emptyState({ title: "Nothing here yet", text: "Items you open are listed here, on this computer only." });
  const lines = new Map<string, HTMLElement>();
  /** Shows what is stored now: also items another tab added. */
  const show = (next: Recent[]) => {
    const left = new Set(next.map(itemKey)), gone = shown.some((e) => !left.has(itemKey(e)));
    shown = next; say();
    if (!next.length) return void swap(box, nothing());
    if (gone) void reorder(list, () => { for (const [k, el] of rows) if (!left.has(k)) { el.remove(); rows.delete(k); } });
  };
  const change = (c: Parameters<typeof changeRecent>[1]) => changeRecent(me, c).then(show, (e: unknown) => { report(ctx.name, e); count.textContent = "The list could not be changed. Try again."; });
  const rows = new Map<string, HTMLElement>();
  const row = (e: Recent): HTMLElement => {
    const pic = h("div", { class: "pic" }), line = h("span", { class: "small muted" });
    if (e.type === "Asset") void thumb(ctx, "assets", e.id, "150x150").then((src) => { if (src) pic.replaceWith(h("img", { class: "pic", alt: "", src, loading: "lazy" })); }, () => {});
    lines.set(itemKey(e), line);
    return h("li", null, pic, h("div", { class: "txt" }, h("a", { href: itemHref(e, e.name), title: e.name }, e.name), line),
      iconButton({ icon: iClose, label: `Remove ${e.name} from the list`, size: "s", onPress: () => void change({ do: "remove", item: e }) }).el);
  };
  const prices = (now: ReadonlyMap<string, ItemDetails>) => { for (const e of shown) { const l = lines.get(itemKey(e)); if (l) l.textContent = [priceWords(e, now.get(itemKey(e))), agoText(new Date(e.at).toISOString())].filter(Boolean).join(" · "); } };

  const load = async () => {
    await ready; // so the page you are on is in it
    let next: Recent[];
    try { next = await readRecent(me); } catch (e) { report(ctx.name, e); return void swap(box, h("p", { class: "muted" }, "Your list could not be read. Nothing was changed.")); }
    if (ctx.signal.aborted) return;
    shown = next; say();
    if (!next.length) return void swap(box, nothing());
    for (const e of next) { const el = row(e); rows.set(itemKey(e), el); list.append(el); }
    prices(new Map());
    const body: Child = [h("div", { class: "top" }, count, button({ label: "Clear history", kind: "quiet", size: "s", onPress: () => void change({ do: "clear", until: clearUntil(shown, Date.now()) }) }).el), list];
    void swap(box, body);
    // one question for all of them, only now that the list is open
    const now = await ask("https://catalog.roblox.com/v1/catalog/items/details", { parse: manyItems, body: { items: next.map((e) => ({ itemType: e.type, id: e.id })) }, private: true, maxAge: 120_000 }).catch(() => null);
    if (now) prices(now);
  };
  let asked = false;
  return disclosure({ label: "Recently viewed", body: mask(box, "roxtra"), onToggle: (open) => { if (open && !asked) { asked = true; void load(); } } }).el;
}
