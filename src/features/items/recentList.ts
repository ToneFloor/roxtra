// "Recently viewed": the list itself, for the card on item pages and for the top of the catalog.
import { h, report, type Ctx } from "../../core";
import { button, iconButton, mask, tip, type Child } from "../../ui";
import { disclosure, emptyState, failed, reorder, skeleton, swap } from "../../ui/flow.shared";
import { iClose } from "../../ui/icons";
import { toast, undoable } from "../../ui/toast.shared";
import { ago, many, robux } from "../../core/format";
import { thumb } from "../../core/lookups";
import { asker } from "./ask";
import { currentPrice, itemHref, itemKey, manyItems, type ItemDetails } from "./parse.shared";
import { changeRecent, clearUntil, priceChange, readRecent, type Recent } from "./recent";

export const RECENT_CSS = `
.rec{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:8px 16px}
.rec>li{display:flex;align-items:center;gap:12px;min-width:0;height:56px}
.rec .pic{flex:none;width:48px;height:48px;border-radius:var(--rx-rp);background:var(--rx-surface-3);object-fit:cover}
.rec .txt{flex:1;min-width:0}.rec .txt>*{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rec a{font-weight:600}
.top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:8px}`;

/** "R$ 70 · down R$ 10", from what was saved and what Roblox says today; "was R$ 80" while Roblox has not said. `changes` off: only today's price. */
export function priceWords(e: Pick<Recent, "price">, now: ItemDetails | undefined, changes = true): string {
  if (!now) return e.price == null ? "" : `was ${e.price === 0 ? "free" : robux(e.price)}`;
  const price = currentPrice(now), c = !changes || e.price === undefined ? null : priceChange(e.price, price);
  const words = { same: "", cheaper: `down ${robux(c?.diff ?? 0)}`, pricier: `up ${robux(c?.diff ?? 0)}`, offSale: "now off sale", backOnSale: "back on sale" }[c?.kind ?? "same"];
  return [words === "now off sale" ? "" : price === null ? "Off sale" : price === 0 ? "Free" : robux(price), words].filter(Boolean).join(" · ");
}

/** `saved`: calls back when something was added after `ready`. Roblox may draw an item's name seconds after the list was opened. */
export function recentList(ctx: Ctx, me: number, ready: Promise<unknown>, saved?: (again: () => void) => void): HTMLElement {
  const ask = asker(ctx), box = h("div", null, skeleton("box", { height: 56 })), count = h("span", { class: "muted" });
  let shown: Recent[] = [], list: HTMLElement | null = null, now: ReadonlyMap<string, ItemDetails> = new Map();
  const say = () => { count.textContent = `${many(shown.length, "item")}, kept on this device only`; };
  const nothing = () => emptyState({ title: "Nothing here yet", text: "Items you open are listed here, on this device only." });
  const lines = new Map<string, HTMLElement>(), rows = new Map<string, HTMLElement>();
  /** Shows what is stored now: also items another tab added. Rows that stay in their order are not touched, so the focus stays too. */
  const show = (next: Recent[]) => {
    shown = next; say();
    if (!next.length) { list = null; rows.clear(); lines.clear(); return void swap(box, nothing()); }
    const fresh = !list, ul = list ??= h("ul", { class: "rec" }), left = new Set(next.map(itemKey));
    const put = () => {
      for (const [k, el] of rows) if (!left.has(k)) { el.remove(); rows.delete(k); lines.delete(k); }
      next.forEach((e, i) => {
        const k = itemKey(e), el = rows.get(k) ?? row(e), at = ul.children[i] ?? null;
        rows.set(k, el);
        if (at !== el) ul.insertBefore(el, at);
      });
    };
    if (fresh) {
      put();
      const body: Child = [h("div", { class: "top" }, count, button({ label: "Clear history", kind: "quiet", size: "s", onPress: clear }).el), ul];
      void swap(box, body);
    } else void reorder(ul, put);
    prices();
  };
  /** false: it could not be saved, and the line says so. */
  const change = (c: Parameters<typeof changeRecent>[1]) => changeRecent(me, c).then((l) => { const more = l.some((e) => !lines.has(itemKey(e))); show(l); if (more) today(); return true; }, (e: unknown) => { report(ctx.name, e); count.textContent = "Couldn't change the list. Try again."; return false; });
  const remove = async (e: Recent) => {
    const entry = shown.find((x) => itemKey(x) === itemKey(e)) ?? e; // with the price that was saved last
    // its line is not there while the list is empty, so a failed Undo is said in a message
    if (await change({ do: "remove", item: e })) undoable("Item removed", () => void change({ do: "back", entry }).then((ok) => { if (!ok) toast({ text: "Couldn't put it back", kind: "bad" }); }));
  };
  const clear = async () => {
    const until = clearUntil(shown, Date.now()), { confirm } = await import("../../ui/window.shared"); // from the press on: an item opened while it asks stays
    if (await confirm({ signal: ctx.signal, title: "Clear your viewing history?", confirm: "Clear", danger: true, body: "The items you opened are forgotten on this device." })) await change({ do: "clear", until });
  };
  const row = (e: Recent): HTMLElement => {
    const pic = h("div", { class: "pic" }), line = h("span", { class: "small muted" });
    void thumb(ctx, e.type === "Asset" ? "assets" : "bundles/thumbnails", e.id, "150x150").then((src) => { if (src) pic.replaceWith(h("img", { class: "pic", alt: "", src, loading: "lazy" })); }, () => {});
    lines.set(itemKey(e), line);
    return h("li", null, pic, h("div", { class: "txt" }, tip(h("a", { href: itemHref(e, e.name) }, e.name), "roxtra", e.name), line),
      iconButton({ icon: iClose, label: "Remove from the list", size: "s", onPress: () => remove(e) }).el);
  };
  const prices = () => { for (const e of shown) { const l = lines.get(itemKey(e)); if (l) l.textContent = [priceWords(e, now.get(itemKey(e)), ctx.get("items.recentChanges")), ago(e.at)].filter(Boolean).join(" · "); } };
  ctx.watch(["items.recentChanges"], prices);

  /** Reads the list and shows it. false: it could not be read. */
  const load = async (): Promise<boolean> => {
    let next: Recent[];
    try { next = await readRecent(me); } catch (e) { report(ctx.name, e); list = null; void swap(box, failed("Couldn't read your list. Nothing was changed.", e, open)); return false; }
    if (!ctx.signal.aborted) show(next);
    return true;
  };
  let first: Promise<boolean> | null = null, turn = 0, on = false;
  /** Today's prices: one question for all of them, only now that the list is open. A lost answer is asked for again; a newer question ends the older one. */
  const today = () => {
    const mine = ++turn;
    void ctx.again(async () => {
      if (mine !== turn || !shown.length) return;
      const got = await ask("https://catalog.roblox.com/v1/catalog/items/details", { parse: manyItems, body: { items: shown.map((e) => ({ itemType: e.type, id: e.id })) }, private: true, maxAge: 120_000 });
      if (mine === turn) { now = got; prices(); }
    });
  };
  const open = () => { first = ready.then(load); void first.then(today); }; // `ready`: so the page you are on is in it
  saved?.(() => void first?.then(async (read) => { if (read && !ctx.signal.aborted && await load()) today(); }));
  ctx.back(0, () => { if (on) open(); }); // with what was opened in other tabs meanwhile
  return disclosure({ label: "Recently viewed", body: mask(box, "roxtra"), onToggle: (now) => { on = now; if (on) open(); } }).el;
}
