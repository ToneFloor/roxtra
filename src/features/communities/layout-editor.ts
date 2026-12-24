// The layout editor under "Edit layout": two groups of rows to drag and switch. It only saves; layout.feature.ts draws the page.
import { h, type Ctx } from "../../core";
import { button, icon, use } from "../../ui";
import { openPopover } from "../../ui/float.shared";
import { reorder } from "../../ui/flow.shared";
import { toggle } from "../../ui/forms.shared";
import { iGrip } from "../../ui/icons";
import { sortable } from "../../ui/list.shared";
import { toast, undoable } from "../../ui/toast.shared";
import { clean, entries, hasOwn, KEY, listFor, MAX_PER, save, setOwn, type Layout, type List } from "./layout";
import { homeParts, topParts, type LivePart } from "./layout-parts";
import { change, load, onChange, opened, sorrySaved } from "./saved";

const CHAT = 48; // Roblox's chat bar in the bottom right corner: the panel ends above it, or its last rows and the chat are both out of reach
const CSS = `.rc-le{display:grid;gap:12px;width:min(320px,calc(100vw - 40px));padding:10px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}.rc-le h3,.rc-le h4,.rc-le p{margin:0}
.rc-le h4{margin-bottom:4px;font-size:13px;color:var(--rx-text-muted)}.rc-le p{font-size:13px;color:var(--rx-text-muted)}
.rc-lr{display:flex;align-items:center;gap:8px;min-height:44px;padding:0 4px;border-radius:var(--rx-r2);background:var(--rx-surface-2)}
.rc-lr>b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rc-lr.off>b{color:var(--rx-text-muted);font-weight:400}.rc-lr small{color:var(--rx-text-muted)}
.rc-lr>[data-rx-grip],.rc-lr>i{display:grid;place-items:center;flex:none;width:28px;height:36px;padding:0;border:0;border-radius:var(--rx-r1);background:none;color:var(--rx-text-muted)}`;

export async function editLayout(ctx: Ctx, id: string, anchor: HTMLElement): Promise<void> {
  let all: Layout;
  try { all = opened(await load(null, KEY), clean); } catch (e) { toast({ kind: "bad", text: sorrySaved(e) }); return; }
  if (ctx.signal.aborted) return;
  use(CSS);
  /** Rejects after telling why, so the switch that was pressed flips back. */
  const store = async (next: (now: Layout) => Layout | null) => {
    let full = false;
    try { await change(null, KEY, clean, (now) => { const n = next(now); full = !n; return n; }); } catch (e) { toast({ kind: "bad", text: sorrySaved(e) }); throw e; }
    if (full) { const text = `${MAX_PER} communities already have their own layout. Switch one of them back first.`; toast({ kind: "bad", text }); throw new Error(text); }
  };
  const put = (now: Layout, list: List) => (hasOwn(now, id) ? setOwn(now, id, list) : { ...now, global: list });
  const quiet = (p: Promise<void>) => { p.catch(() => draw()); };

  const group = (title: string, read: () => LivePart[], others: () => LivePart[]) => {
    const rows = new Map<string, { el: HTMLElement; set(p: LivePart & { hidden: boolean }): void }>(), still = h("div"), list = h("div"), none = h("p", null, "Open the community's Home tab to arrange its sections. Your saved layout is kept.");
    let shown: string[] = [];
    const store2 = (edit: (parts: (LivePart & { hidden: boolean })[]) => { key: string; hidden: boolean }[]) => store((now) => { const l = listFor(now, id); return put(now, save(l, edit(entries(l, read())), entries(l, others()))); });
    const make = (p: LivePart) => {
      const name = h("b"), on = toggle({ label: `Show ${p.label}`, hideLabel: true, onChange: (yes) => store2((parts) => parts.map((x) => (x.key === p.key ? { ...x, hidden: !yes } : x))) });
      const grip = p.fixed ? h("i") : h("button", { type: "button", "data-rx-grip": "", "aria-label": `Move ${p.label}` }, icon(iGrip));
      const el = h("div", { class: "rc-lr", "data-key": p.key }, grip, name, on.el);
      return { el, set(x: LivePart & { hidden: boolean }) { name.replaceChildren(x.label, ...(x.empty ? [" ", h("small", null, "(empty now)")] : [])); on.set({ checked: !x.hidden }); el.classList.toggle("off", x.hidden); } };
    };
    const box = h("section", null, h("h4", null, title), still, list, none);
    sortable(list, { grip: "[data-rx-grip]", signal: gone.signal, label: (el) => el.querySelector("b")?.textContent ?? "Section", onMove: (from, to) => {
      const keys = [...shown], [key] = keys.splice(from, 1);
      if (!key) return;
      keys.splice(to, 0, key); shown = keys; // the rows are already there
      quiet(store2((parts) => { const at = (k: string) => (k === "cover" ? -1 : keys.indexOf(k)); return [...parts].sort((a, b) => at(a.key) - at(b.key)); }));
    } });
    return { box, draw() {
      const parts = entries(listFor(all, id), read()), keys = parts.filter((p) => !p.fixed).map((p) => p.key);
      for (const p of parts) { let r = rows.get(p.key); if (!r) { r = make(p); rows.set(p.key, r); if (p.fixed) still.append(r.el); } r.set(p); }
      none.hidden = parts.length > 0;
      if (keys.join() === shown.join()) return;
      const els = keys.map((k) => rows.get(k)!.el), first = !shown.length, place = () => { for (const el of [...list.children]) if (!els.includes(el as HTMLElement)) el.remove(); list.append(...els); };
      shown = keys;
      if (first) place(); else void reorder(list, place);
    } };
  };

  const gone = new AbortController();
  const top = group("Top of the page", topParts, homeParts), home = group("Home tab", homeParts, topParts);
  const changed = (text: string, before: Layout) => undoable(text, () => quiet(store((now) => (hasOwn(before, id) ? setOwn(now, id, listFor(before, id)) : { ...now, global: before.global }))));
  const own = toggle({ label: "Only for this community", onChange: async (on) => { const before = all; await store((now) => setOwn(now, id, on ? listFor(now, id) : null)); if (!on) changed("This community uses the shared layout again", before); } });
  const note = h("p"), reset = button({ label: "", kind: "quiet", size: "s", onPress: () => { const before = all; store((now) => put(now, { order: [], hidden: [] })).then(() => changed("Layout reset", before), () => {}); } });
  function draw(): void {
    const mine = hasOwn(all, id);
    own.set({ checked: mine });
    note.textContent = mine ? "This community has its own layout." : "Changes apply to every community page.";
    reset.set({ label: mine ? "Reset this community" : "Reset to Roblox's layout" });
    top.draw(); home.draw();
  }
  draw();
  const body = h("div", { class: "rc-le", id: "rx-cl-lay" }, h("h3", null, "Community layout"), h("div", null, own.el, note), h("p", null, "Drag to arrange. Switch off to hide."), top.box, home.box, h("p", null, "Sections Roblox adds later appear below the ones you placed."), h("div", null, reset.el));
  const fit = () => { const a = anchor.getBoundingClientRect(), up = a.top, down = innerHeight - a.bottom; body.style.maxHeight = `${Math.max(120, Math.round(up > down ? up - 54 : down - 38 - CHAT))}px`; }; // the panel's padding (32) and its gaps are in these numbers
  fit();
  const pop = openPopover(anchor, { label: "Community layout", body, side: "up", signal: ctx.signal }); // away from the chat bar; down only when there is more room, and then the height above keeps clear of it
  for (const type of ["scroll", "resize"]) addEventListener(type, fit, { capture: true, passive: true, signal: gone.signal });
  onChange({ undo: (run) => gone.signal.addEventListener("abort", run, { once: true }) }, null, KEY, (raw) => { all = clean(raw); draw(); });
  ctx.on(navigation, "currententrychange", () => { ctx.after(300, () => { if (!gone.signal.aborted) draw(); }); }, { signal: gone.signal }); // the sections come and go with Roblox's tabs
  void pop.closed.then(() => { gone.abort(); });
}
