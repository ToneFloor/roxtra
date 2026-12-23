// The "no longer your friends" line above the cards. Closed it is one line; open it lists who, since when, and a way to put each one away.
import { h, type Ctx } from "../../../core";
import { date } from "../../../core/format";
import { button, enter, mask, mount } from "../../../ui";
import { disclosure, reorder } from "../../../ui/flow.shared";
import { toast, undoable } from "../../../ui/toast.shared";
import { fullName, people } from "../data/api.shared";
import { dismiss, whyNot } from "../data/store.shared";
import type { GoneEntry } from "../data/track";
import type { Grid } from "./tab.shared";

const CSS = `.gone{margin:8px 0;padding:0 16px;border-radius:var(--rx-r3);box-shadow:inset 0 0 0 1px var(--rx-line)}
.rows{max-height:320px;overflow:auto;scrollbar-width:thin}.row{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:16px;min-height:40px}
.row a{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rx-text-strong);font-weight:600;text-decoration:none}.row a:hover{text-decoration:underline}`;

type View = { host: HTMLElement; title: HTMLElement; rows: HTMLElement; drawn: Map<number, HTMLElement> };
let view: View | null = null;

function make(ctx: Ctx): View {
  const host = h("section", { id: "rx-fc-gone", "aria-label": "No longer friends" }), root = mount(host, { signal: ctx.signal, css: CSS }), rows = h("div", { class: "rows" });
  const d = disclosure({ label: " ", body: rows });
  root.box.append(h("div", { class: "gone" }, d.el));
  ctx.undo(() => { view = null; });
  return { host, title: d.el.querySelector("button > span") ?? d.el, rows, drawn: new Map() };
}
/** Brings the line in line with `gone`. Rows that left slide out and the rest close up. */
export function showGone(ctx: Ctx, grid: Grid | null, me: number, gone: readonly GoneEntry[]): void {
  if (!grid) return;
  const v = (view ??= make(ctx)), around = grid.ul.parentElement;
  if (!gone.length) { if (v.host.isConnected && around) void reorder(around, () => v.host.remove()); return; }
  v.title.textContent = gone.length === 1 ? "1 person is no longer your friend" : `${gone.length} people are no longer your friends`;
  const fresh = gone.filter((g) => !v.drawn.has(g.id));
  const list = () => {
    for (const [id, el] of v.drawn) if (!gone.some((g) => g.id === id)) { el.remove(); v.drawn.delete(id); }
    for (const g of gone) v.drawn.set(g.id, v.drawn.get(g.id) ?? row(me, g));
    for (const g of gone) v.rows.append(v.drawn.get(g.id)!);
  };
  if (v.rows.isConnected) void reorder(v.rows, list); else list(); // still folded: `reorder` would take rows outside the page for removed ones
  // the saved name may be old or missing: Roblox stopped sending names with the friends list
  if (fresh.length) void ctx.again(() => people(ctx, fresh.map((g) => g.id)).then((all) => { for (const [id, p] of all) { const a = v.drawn.get(id)?.querySelector("a"); if (a) a.textContent = fullName(p, id); } }));
  if (!v.host.isConnected && around) { void reorder(around, () => grid.put(v.host, 1)); void enter(v.host, { from: "fade" }); }
}
const bad = (e: unknown) => { toast({ text: whyNot(e), kind: "bad" }); };
function row(me: number, g: GoneEntry): HTMLElement {
  const b = button({ label: "Dismiss", kind: "quiet", size: "s", onPress: () => { b.set({ busy: true }); void dismiss(me, g).then((undo) => { undoable("Dismissed", () => void undo().catch(bad)); }, bad).finally(() => b.set({ busy: false })); } }); // Undo can bring this very row back
  const name = g.name || `User ${g.id}`;
  b.el.setAttribute("aria-label", `Dismiss ${name}`);
  return h("div", { class: "row" }, mask(h("a", { href: `https://www.roblox.com/users/${g.id}/profile`, target: "_blank", rel: "noopener" }, name), "friends"), h("span", { class: "muted small" }, g.at ? date(g.at) : ""), b.el);
}
