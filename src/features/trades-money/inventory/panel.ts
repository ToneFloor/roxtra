// The inventory and favorites panel: one page of 100 at a time, 2,000 at most. Search, sort and filters work on what is loaded, and the
// panel says so. Reads only, except "Remove from favorites" (off by default, own list, after a question). Follows RoGold's inventory page,
// rewritten for ROXTRA.
import { h, type Ctx } from "../../../core";
import { again as askAgain } from "../../../core/again";
import { date, many, number, robux } from "../../../core/format";
import { item } from "../../../core/lookups";
import { button, iconButton, mask, mount, type Dialog } from "../../../ui";
import { badge, collapse, emptyState, failed, noMatch, skeleton, swap } from "../../../ui/flow.shared";
import { select } from "../../../ui/float.shared";
import { checkbox, searchField } from "../../../ui/forms.shared";
import { iEye, iEyeOff, iTrash } from "../../../ui/icons";
import { list } from "../../../ui/list.shared";
import { undoable } from "../../../ui/toast.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { dayKey, download } from "../money/csv";
import { isAbort, read, sorry, statusOf, viewer, whoIs, write } from "../net";
import { rolimonsValues, type Values } from "../rolimons/client";
import { ARCHIVE, Full, readArchive, setArchived } from "./archive";
import { canUnfavorite, categoriesFor, DEFAULT_CATEGORY, itemLink, requestUrl, unfavoriteUrl, type Category, type Mode } from "./categories";
import { canView, limiteds, MOST, type Limiteds } from "./limiteds";
import { filterRows, mergeDetails, normaliseFavorites, normaliseInventory, serverOrder, sortRows, toCsv, type Detail, type RawFav, type RawInv, type Row, type SortKey } from "./rows";
import { valueRows, type Collectible, type Valued } from "./values";
import { marks, picture, valuesView, VALUES_CSS, worth } from "./valuesView";
import { watchKeys } from "../../../core/store";

export type Env = { uid: number; mode: Mode; title: string };
const MOST_PAGES = 20, CARD = 268;
const SORTS: readonly (readonly [SortKey, string])[] = [["api", "Roblox order"], ["newest", "Newest first"], ["oldest", "Oldest first"], ["name", "Name: A to Z"], ["priceAsc", "Price: low to high"], ["priceDesc", "Price: high to low"],
  ["rapDesc", "Highest RAP"], ["valueDesc", "Highest value"]];
const CSS = `
.bar{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;align-items:end}.ticks{display:flex;flex-wrap:wrap;gap:4px 24px;margin:12px 0}
.head:not(:empty){margin:4px 0 20px}.says{margin:0 0 12px}.foot{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:16px}.foot>:last-child{margin-inline-start:auto}
.card{position:relative;height:100%}.card>a{display:block;color:inherit;text-decoration:none}.card>a:hover .nm{text-decoration:underline}.card .pic{height:148px}.card.off>a{opacity:.5}
.line{height:20px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.lim{position:absolute;top:122px;inset-inline-start:6px}.act{position:absolute;top:4px;inset-inline-end:4px;background:var(--rx-surface-2);border-radius:var(--rx-r2)}
.inline{border:1px solid var(--rx-line);border-radius:var(--rx-r3);padding:16px;margin-top:16px}.stack{display:grid;gap:12px;justify-items:start}
${VALUES_CSS}`;

/** A favorite was removed: for the next minute kept pages may still list it, so they are asked again. */
let removedAt = -Infinity;
const list_ = (v: unknown): { rows: unknown[]; next: string | null } => {
  const a = v as { data?: unknown; nextPageCursor?: unknown } | null;
  if (!Array.isArray(a?.data)) throw new Error("Not a list of items");
  return { rows: a.data.filter((r) => !!r && typeof r === "object"), next: typeof a.nextPageCursor === "string" && a.nextPageCursor ? a.nextPageCursor : null };
};
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
/** The catalog's row, with every field checked. */
const detail = (r: Record<string, unknown>): Detail => ({ price: num(r["price"]), lowestPrice: num(r["lowestPrice"]), lowestResalePrice: num(r["lowestResalePrice"]), priceStatus: typeof r["priceStatus"] === "string" ? r["priceStatus"] : null,
  isOffSale: r["isOffSale"] === true, itemRestrictions: Array.isArray(r["itemRestrictions"]) ? r["itemRestrictions"].filter((x): x is string => typeof x === "string") : null, creatorName: typeof r["creatorName"] === "string" ? r["creatorName"] : null });
const copyOf = (r: Row): Collectible => ({ assetId: r.assetId, userAssetId: r.userAssetId, name: r.name, serial: r.serial, rap: r.rap, stock: r.stock, held: r.held });

/** `inline`: in the page, in place of Roblox's own list, which comes back on close. */
export function openInventory(ctx: Ctx, env: Env, inline = false): Pick<Dialog, "close" | "closed"> {
  const { uid, mode, title } = env, life = new AbortController(), view = { signal: life.signal }, own = viewer() === uid, inv = mode === "inventory";
  const hides = inv && ctx.get("inventory.archive"), values = inv && ctx.get("inventory.values"), what = inv ? "this inventory" : "these favorites";
  let cats = categoriesFor(mode), cat: Category = cats.find((c) => c.id === DEFAULT_CATEGORY[mode]) ?? cats[0]!, sort: SortKey = inv ? "newest" : "api";
  let rows = new Map<string, Row>(), cursor: string | null = null, seen = new Set<string>(), looped = false, pages = 0, run = 0, busy = false, blocked = false, onlyLimiteds = false, error = "", noPrices = false, note = "";
  let text = "", limitedOnly = false, showHidden = false, archived: ReadonlySet<number> = new Set(), archiveOk = false, me: number | null = null;
  let bad: unknown, rol: Values | null | undefined, // undefined: not answered yet
    worthOf = new Map<string, Valued>(), full: Limiteds | null = null, counting = -1, asked = 0;

  const root = h("div"), head = h("div", { class: "head" }), says = h("p", { class: "small muted says", role: "status" }), rapOnly = h("p", { class: "small muted says num", hidden: true }), body = h("div");
  let scroller: HTMLElement | undefined, close: () => void, closed: Promise<void>;
  if (inline) {
    // below the title, or below its whole row when it stands in one with our buttons (titleButton.ts)
    const row = ":has(>h1>[data-rx-title=row])", host = h("div", { id: "rx-inv" }), show = ctx.style(`#content :is(h1,${row})~:not(#rx-inv,[data-rx-title]){display:none!important}`);
    const take = ctx.place(host, { at: () => document.querySelector(`#content ${row}`) ?? document.querySelector("#content h1"), where: "after" });
    const box = mount(host, { signal: life.signal, css: CSS }).box;
    box.append(h("section", { class: "inline", "aria-label": title }, root));
    let end!: () => void; closed = new Promise((ok) => { end = ok; });
    close = () => { if (life.signal.aborted) return; life.abort(); show(""); void take(); end(); };
  } else {
    const d = openDialog({ title, size: "l", body: root, css: CSS, signal: ctx.signal, onClose: () => life.abort() });
    scroller = d.body; close = d.close; closed = d.closed;
  }

  const visible = () => sortRows(filterRows([...rows.values()], { text, limitedOnly, showArchived: showHidden, archived }), sort);

  function card(r: Row): HTMLElement {
    const v = worthOf.get(r.key), off = archived.has(r.assetId);
    const price = r.price !== null ? (r.price === 0 ? "Free" : robux(r.price)) : r.offSale ? "Off sale" : "";
    const el = h("div", { class: `card${off ? " off" : ""}`, "data-asset": r.assetId },
      h("a", { href: itemLink(cat, r.assetId), target: "_blank", rel: "noopener noreferrer", title: r.name }, picture(view, r.assetId), h("span", { class: "nm" }, r.name),
        h("div", { class: "line num" }, [price, r.rap !== null ? `RAP ${robux(r.rap)}` : ""].filter(Boolean).join(" · ") || "\u00a0"),
        h("div", { class: "line small muted" }, [r.serial !== null ? `#${number(r.serial)}${r.stock ? ` of ${number(r.stock)}` : ""}` : "", r.held ? "On hold" : "", r.creator ? `By ${r.creator}` : "", r.at !== null ? `${inv ? "Got" : "Made"} ${date(r.at)}` : ""].filter(Boolean).join(" · "))),
      v ? h("div", { class: "marks small" }, v.source === "value" ? worth(v) : null, marks(v)) : null, r.limited && cat.id !== 0 ? h("div", { class: "lim" }, badge("Limited")) : null);
    const act = hides ? iconButton({ icon: off ? iEye : iEyeOff, label: off ? "Unhide" : "Hide on this device", size: "s", kind: "quiet", disabled: !archiveOk, onPress: () => (off ? hide([r.assetId], false) : hideOne(r)) })
      : canUnfavorite(ctx.get("inventory.unfavorite"), me, uid, mode) ? iconButton({ icon: iTrash, label: "Remove from favorites", size: "s", kind: "quiet", onPress: () => unfavorite(r) }) : null;
    if (act) el.append(h("div", { class: "act" }, act.el));
    return el;
  }
  const grid = list<Row>({ label: title, items: [], key: (r) => r.key, row: card, rowHeight: CARD, gap: 16, minWidth: 148, signal: life.signal, ...(scroller ? { scroller } : {}) });
  const size = inline ? "s" : "m", more = button({ label: "Load more", size, onPress: () => next() }), save = button({ label: "Download CSV", size, onPress: () => download(`roxtra-${mode}-${cat.label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${dayKey(Date.now())}.csv`, toCsv(visible(), archived)) });
  const prices = button({ label: "Try prices again", size, kind: "quiet", onPress: () => loadPrices([...rows.values()].filter((r) => r.price === null && !r.offSale), run, true) });
  const wipe = button({ label: "Unhide all", size, kind: "quiet", onPress: () => unhideAll() });
  const kind = select({ label: "Category", size, value: String(cat.id), choices: cats.map((c) => ({ value: String(c.id), label: c.label, hint: c.group })), onChange: (v) => { cat = cats.find((c) => String(c.id) === v) ?? cat; again(); } });
  const sorts = () => SORTS.filter(([k]) => (k !== "api" || !inv) && (k !== "valueDesc" || (values && cat.id === 0)) && (k !== "rapDesc" || (inv && cat.id === 0))).map(([value, label]) => ({ value, label }));
  const order = select<SortKey>({ label: "Sort", hideLabel: true, size, value: sort, choices: sorts(), onChange: (v) => { const flip = inv && serverOrder(v) !== serverOrder(sort); sort = v; if (flip) again(); else draw(); } });
  // up to five stand in the first row right below: no second row of the same
  const totals = values ? valuesView(view, { get best() { return (full?.rows.length ?? rows.size) > 5 ? 12 : 0; }, mine: own, usd: ctx.get("limiteds.usd") }) : null, count = button({ label: "Count all", size: "s", onPress: () => countAll() }), countBox = h("div", { style: "margin-top:12px" }, count.el);
  if (totals) { head.append(h("div", null, totals.el, countBox)); head.hidden = true; }

  let shown: "wait" | "grid" | string = "";
  function draw(redraw = false): void {
    if (life.signal.aborted) return;
    const all = [...rows.values()], v = visible(), gone = hides && !showHidden ? all.filter((r) => archived.has(r.assetId)).length : 0, capped = pages >= MOST_PAGES, left = !!cursor && !capped;
    const state = blocked ? "private" : v.length ? "grid" : busy || (!pages && !error) ? "wait" : error ? `!${error}` : !all.length ? "empty" : !text.trim() && !limitedOnly ? "hidden" : "none";
    grid.items(v);
    if (redraw) grid.refresh();
    if (state !== shown) {
      shown = state;
      void swap(body, state === "grid" ? grid.el : state === "wait" ? skeleton("box", { height: CARD }) : state === "private" ? emptyState({ title: "This inventory is private", text: "Roblox only shows it to its owner." })
        : state === "none" ? noMatch(clear)
        : state === "hidden" ? emptyState({ title: "You hid all of these", text: "Tick \"Show hidden items\" to see them." })
        : state === "empty" ? emptyState({ title: "No items here", text: "Pick another category." }) : failed(error, bad, () => void next()));
    }
    says.textContent = blocked ? "" : [note, state === "grid" && error, onlyLimiteds ? "This inventory is private, but Roblox still lists its Limiteds." : "", all.length ? `${number(v.length)} of ${many(all.length, "loaded item")}.` : "", gone ? `${number(gone)} hidden by you.` : "", hides && !archiveOk && pages ? "Your hidden items couldn't be read, so hiding is off." : "",
      noPrices ? "Couldn't load some prices." : "", !all.length ? "" : capped && cursor ? `That is the limit of ${number(MOST_PAGES * 100)}.` : cursor ? "Search, sort and filters only look at what is loaded." : looped ? "Roblox repeated a page, so some may be missing." : "That is everything Roblox gave."].filter(Boolean).join(" ");
    if (!values) { // without the value totals, RAP is still added up
      const known = cat.id === 0 && !blocked ? all.filter((r) => r.rap !== null) : [];
      rapOnly.hidden = !known.length;
      rapOnly.textContent = `RAP total ${robux(known.reduce((s, r) => s + r.rap!, 0))} over ${many(known.length, "item")}${cursor ? " loaded so far" : ""}.`;
    }
    if (totals) {
      const on = cat.id === 0 && !!all.length && !blocked;
      if (head.hidden === on) void collapse(head, on);
      if (on) {
        totals.set(full ?? { rows: all.map(copyOf), complete: !cursor && !looped, private: false, at: 0 }, rol, full ? (full.complete ? "" : full.rows.length >= MOST * 100 ? `Counted the first ${number(full.rows.length)}.` : "Roblox stopped before the end.") : cursor ? `Covers the ${number(all.length)} loaded Limiteds.` : "");
        count.set({ busy: counting >= 0, label: "Count all" });
        countBox.hidden = full ? full.complete || full.rows.length >= MOST * 100 : !cursor;
      }
    }
    more.el.hidden = blocked || state.startsWith("!") || (!error && !left); // the message has its own "Try again"
    more.set({ busy, label: error ? "Try again" : "Load more" });
    save.set({ disabled: !v.length }); prices.el.hidden = !noPrices; wipe.el.hidden = !archived.size;
  }

  async function next(): Promise<void> {
    if (busy || blocked) return;
    const mine = run;
    busy = true; error = ""; draw();
    try {
      const url = requestUrl(mode, uid, cat, cursor, serverOrder(sort)), p = await read(view, url, { private: true, maxAge: 60_000, retry: false, fresh: !inv && Date.now() - removedAt < 60_000, parse: list_ });
      if (mine !== run) return;
      const fresh = (inv ? normaliseInventory(p.rows as RawInv[], cat.id === 0, rows.size) : normaliseFavorites(p.rows as RawFav[], rows.size)).filter((r) => !rows.has(r.key));
      for (const r of fresh) rows.set(r.key, r);
      seen.add(cursor ?? ""); pages++;
      looped = !!p.next && seen.has(p.next);
      cursor = looped ? null : p.next; busy = false;
      void loadPrices(fresh, mine); void loadValues(mine);
    } catch (e) {
      if (mine !== run || isAbort(e)) return;
      bad = e;
      if (inv && statusOf(e) === 403) blocked = true; else error = statusOf(e) === 400 ? "Roblox has no such category for this person." : sorry(e, what);
    } finally { if (mine === run) { busy = false; draw(); } }
  }
  /** `again`: of everything that has none yet. A new page says nothing about the pages before it. */
  async function loadPrices(of: Row[], mine: number, again = false): Promise<void> {
    if (!inv || !cat.prices || !of.length) return;
    prices.set({ busy: true });
    const ids = [...new Set(of.map((r) => r.assetId))], got = new Map<number, Detail>();
    const all = await Promise.allSettled(ids.map((n) => item(view, `Asset:${n}`).then((r) => { if (r) got.set(n, detail(r)); })));
    if (mine !== run || life.signal.aborted) return;
    const lost = all.some((r) => r.status === "rejected");
    if (lost || again) noPrices = lost;
    prices.set({ busy: false });
    // onto the rows as they are now: their values may have come while we waited
    for (const r of mergeDetails(of.flatMap((o) => rows.get(o.key) ?? []), got)) rows.set(r.key, r);
    draw(true);
  }
  /** Resolves after the first try. Without an answer it asks again later, until there is a newer question: that one is about everything loaded by then. */
  async function loadValues(mine: number): Promise<void> {
    if (!values || cat.id !== 0 || !rows.size) return;
    const turn = ++asked, old = () => mine !== run || turn !== asked;
    let drawn = false;
    const ask = async () => {
      if (old()) return;
      const got = await rolimonsValues((full?.rows ?? [...rows.values()]).map((r) => r.assetId));
      if (old()) return;
      if (got || !drawn) { // a later try without an answer changes nothing
        drawn = true; rol = got ?? rol ?? null;
        const map = rol?.items ?? new Map();
        worthOf = new Map([...rows].map(([k, r]) => [k, valueRows([copyOf(r)], map)[0]!]));
        for (const [k, v] of worthOf) rows.set(k, { ...rows.get(k)!, value: v.value || null });
        draw(true);
      }
      if (!got) throw new Error("Rolimons can't be reached");
    };
    await new Promise<void>((tried) => void askAgain(life, ctx.name, () => ask().finally(tried)));
  }
  async function countAll(): Promise<void> {
    const mine = run;
    counting = 0; note = ""; draw();
    try {
      const l = await limiteds(view, uid, { onPage: (n) => { counting = n; if (mine === run) says.textContent = `Counted ${number(n)} so far…`; } });
      if (mine !== run) return;
      if (l.private) note = "Roblox does not share this list."; else { if (l.complete || l.rows.length >= rows.size) full = l; await loadValues(mine); }
    } catch (e) { if (mine === run && !isAbort(e)) note = sorry(e, "the whole list"); } finally { counting = -1; if (mine === run) draw(); }
  }
  function again(): void {
    run++; rows = new Map(); worthOf = new Map(); full = null; cursor = null; seen = new Set(); pages = 0; busy = looped = noPrices = false; error = note = ""; counting = -1;
    if (!sorts().some((s) => s.value === sort)) sort = inv ? "newest" : "api";
    order.set({ choices: sorts(), value: sort }); prices.set({ busy: false });
    void next();
  }

  // ── hidden items ──
  const readHidden = async () => { try { archived = new Set(await readArchive(uid)); archiveOk = true; } catch { archiveOk = false; } };
  async function hide(ids: readonly number[], off: boolean): Promise<void> {
    try { archived = new Set(await setArchived(uid, ids, off)); note = ""; } catch (e) { note = e instanceof Full ? `${e.message}. Unhide some first.` : "That couldn't be saved, so nothing changed."; }
    draw(true);
  }
  async function hideOne(r: Row): Promise<void> {
    await hide([r.assetId], true);
    if (!note) undoable(`${r.name} hidden`, () => void hide([r.assetId], false)); // a note: it wasn't saved
  }
  async function unhideAll(): Promise<void> {
    const before = [...archived];
    await hide(before, false);
    if (!note) undoable(`${many(before.length, "item")} shown again`, () => void hide(before, true));
  }
  /** Changes the account: one favorite, my own, after a question that names it. */
  let removing = false;
  async function unfavorite(r: Row): Promise<void> {
    const as = me;
    if (removing || !as || !canUnfavorite(ctx.get("inventory.unfavorite"), as, uid, mode)) return;
    removing = true;
    try {
      if (!await confirm({ signal: life.signal, title: "Remove this favorite?", body: [h("p", null, h("b", null, r.name)), h("p", null, "It is removed from your favorites on Roblox. You can add it again on its page.")], confirm: "Remove", danger: true }) || life.signal.aborted) return;
      const o = await write(view, unfavoriteUrl(uid, r.assetId), { as, method: "DELETE" });
      removedAt = Date.now();
      if (o.state === "done" || (o.state === "refused" && o.status === 409)) { rows.delete(r.key); note = `Removed ${r.name}.`; } // 409: it was no favorite any more
      else note = o.state === "unknown" ? `Roblox did not answer, so ${r.name} may be removed. Reload before you try again.` : o.why === "account" || o.why === "unchecked" ? "Couldn't confirm that you are still logged in to the same account. Nothing was changed." : o.why === "rate" ? "Roblox is limiting requests. Nothing was changed. Try again in a minute." : "Roblox refused. Nothing was changed.";
    } finally { removing = false; }
    draw();
  }

  const find = searchField({ label: "Search", size, placeholder: "Name, creator or ID", onSearch: (q) => { text = q; draw(); } });
  const ticks = [checkbox({ label: "Limiteds only", onChange: (on) => { limitedOnly = on; draw(); } }), ...(hides ? [checkbox({ label: "Show hidden items", onChange: (on) => { showHidden = on; draw(); } })] : [])];
  const clear = () => { text = ""; limitedOnly = showHidden = false; find.set({ value: "" }); for (const t of ticks) t.set({ checked: false }); find.input.focus(); draw(); };
  root.append(h("div", { class: "bar" }, kind.el, order.el, find.el), h("div", { class: "ticks" }, ticks.map((t) => t.el)),
    head, own ? mask(rapOnly, "robux") : rapOnly, says, body, h("div", { class: "foot" }, more.el, prices.el, save.el, hides ? wipe.el : h("span")));
  if (hides) { const stop = watchKeys([ARCHIVE], () => void readHidden().then(() => draw(true))); life.signal.addEventListener("abort", stop, { once: true }); }
  draw();
  void (async () => {
    if (hides) await readHidden();
    if (!inv && ctx.get("inventory.unfavorite")) void ctx.again(async () => { me = await whoIs(view); draw(true); }); // the list doesn't wait for its buttons
    if (inv && await canView(view, uid) === false) {
      // a private inventory can still list its Limiteds. When Roblox refuses those too, next() says private
      onlyLimiteds = true; cats = cats.filter((c) => c.id === 0); cat = cats[0]!;
      kind.set({ choices: cats.map((c) => ({ value: String(c.id), label: c.label })), value: String(cat.id), disabled: true });
    }
    if (!life.signal.aborted) again();
  })().catch(() => undefined);
  if (inline) ctx.undo(close); // the window ends by its signal
  return { close, closed };
}
