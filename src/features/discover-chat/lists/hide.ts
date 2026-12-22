// The Hidden list (a popover) and the block list (a window): keywords and creators whose experiences and items are hidden.
import { h, type Ctx } from "../../../core";
import { button } from "../../../ui";
import { openPopover } from "../../../ui/float.shared";
import { chip, emptyState, reorder, tabs } from "../../../ui/flow.shared";
import { searchField, textField } from "../../../ui/forms.shared";
import { list } from "../../../ui/list.shared";
import { toast } from "../../../ui/toast.shared";
import { openDialog } from "../../../ui/window.shared";
import { creatorKey, type HiddenGame, type HiddenOp, type HiddenState } from "./hidden";
import { changeHidden, hiddenList, onHiddenList } from "./store.shared";

const say = (e: unknown): string => e instanceof Error ? e.message : "Could not save.";
const bad = (e: unknown) => void toast({ text: say(e), kind: "bad" });
const label = (g: HiddenGame) => g.name || `Experience ${g.universeId}`;

export async function openHidden(ctx: Ctx, anchor: HTMLElement): Promise<void> {
  let state = await hiddenList(), q = "";
  if (ctx.signal.aborted) return;
  const end = new AbortController(), signal = AbortSignal.any([ctx.signal, end.signal]);
  const scroller = h("div", { style: { maxHeight: "288px", overflow: "auto", overscrollBehavior: "contain" } }), none = emptyState({ title: "Nothing hidden", text: "The X on a card hides that experience on this device only." });
  const shown = () => Object.values(state.items).filter((g) => label(g).toLowerCase().includes(q)).sort((a, b) => b.at - a.at);
  const rows = list<HiddenGame>({ label: "Hidden experiences", items: shown(), key: (g) => String(g.universeId), rowHeight: 40, scroller, signal, row: (g) => h("div", { style: { display: "flex", alignItems: "center", gap: "8px" } },
    h("span", { style: { flex: "1", minWidth: "0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, label(g)),
    button({ label: "Unhide", kind: "quiet", size: "s", onPress: () => void changeHidden({ type: "unhide", universeId: g.universeId }).then(draw, bad) }).el) });
  const search = searchField({ label: "Search hidden experiences", placeholder: "Search", onSearch: (v) => { q = v.trim().toLowerCase(); draw(state); } });
  const block = button({ label: "Block list", size: "s", onPress: () => { pop.close(); void openBlock(ctx).catch(bad); } });
  const all = button({ label: "Unhide all", kind: "quiet", size: "s", onPress: () => {
    const before = Object.values(state.items);
    changeHidden({ type: "clear" }).then((s) => { draw(s); toast({ text: `${before.length} shown again`, action: { label: "Undo", onPress: () => void changeHidden({ type: "restore", items: before }).then(draw, bad) } }); }, bad);
  } });
  function draw(s: HiddenState): void {
    state = s;
    const n = Object.keys(s.items).length, rules = s.keywords.length + s.creators.length;
    rows.items(shown());
    none.hidden = n > 0; scroller.hidden = !n; search.el.hidden = n < 8; all.el.hidden = !n;
    block.set({ label: rules ? `Block list (${rules})` : "Block list" });
  }
  scroller.append(rows.el); draw(state);
  const pop = openPopover(anchor, { label: "Hidden experiences", body: h("div", { style: { display: "grid", gap: "12px", width: "300px" } }, h("h3", null, "Hidden experiences"), search.el, scroller, none, h("div", { style: { display: "flex", justifyContent: "space-between" } }, block.el, all.el)) });
  const stop = onHiddenList(draw), close = () => pop.close();
  ctx.signal.addEventListener("abort", close, { once: true });
  void pop.closed.then(() => { stop(); end.abort(); ctx.signal.removeEventListener("abort", close); });
}

type Tab = "keywords" | "creators";
export async function openBlock(ctx: Ctx): Promise<void> {
  let state = await hiddenList();
  if (ctx.signal.aborted) return;
  const chips: Partial<Record<Tab, HTMLElement>> = {}, drawn = new Map<string, HTMLElement>();
  const tag = (key: string, text: string, op: HiddenOp) => { let el = drawn.get(key); if (!el) drawn.set(key, el = chip({ label: text, onRemove: () => void changeHidden(op).then(draw, bad) }).el); return el; };
  const tags = (t: Tab) => t === "keywords" ? state.keywords.map((k) => tag(`k:${k}`, k, { type: "unblockKeyword", keyword: k }))
    : state.creators.map((c) => { const key = creatorKey(c); return tag(`c:${key}`, c.name || `${c.type === "Group" ? "Community" : "User"} ${c.id}`, { type: "unblockCreator", key }); });
  function draw(s: HiddenState): void { state = s; for (const t of ["keywords", "creators"] as const) { const box = chips[t]; if (box?.isConnected) void reorder(box, () => box.replaceChildren(...tags(t))); } }
  const panel = (t: Tab) => {
    const words = t === "keywords", box = chips[t] = h("div", { style: { display: "flex", flexWrap: "wrap", gap: "8px", minHeight: "32px" } }, ...tags(t));
    const add = (v: string) => { if (v.trim()) changeHidden(words ? { type: "blockKeyword", keyword: v } : { type: "blockCreator", text: v }).then((s) => { field.set({ value: "", error: null }); draw(s); }, (e) => field.set({ error: say(e) })); };
    const field = textField({ label: words ? "Keyword" : "Creator", placeholder: words ? "Anywhere in the name" : "Profile or community link, or the exact name", maxLength: 200, onSubmit: add, onInput: () => field.set({ error: null }) });
    field.el.style.flex = "1";
    return h("div", { style: { display: "grid", gap: "16px", paddingTop: "16px" } }, h("div", { style: { display: "flex", alignItems: "end", gap: "8px" } }, field.el, button({ label: "Add", kind: "primary", onPress: () => add(field.input.value) }).el), box);
  };
  const win = openDialog({ title: "Block list", body: [h("p", { class: "muted" }, "Hides matching experiences on Charts and Search, and items in the Catalog. Only on this device; Roblox is not told."),
    tabs<Tab>({ label: "Block list", value: "keywords", tabs: [{ value: "keywords", label: "Keywords" }, { value: "creators", label: "Creators" }], panel }).el] });
  const stop = onHiddenList(draw), close = () => win.close();
  ctx.signal.addEventListener("abort", close, { once: true });
  void win.closed.then(() => { stop(); ctx.signal.removeEventListener("abort", close); });
}
