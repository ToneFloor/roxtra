// CHANGES THE ACCOUNT, for good: removes several of your own badges. The list comes from Roblox, the question names each badge, one is sent at a time, Stop is
// checked before each, and the first answer that does not come ends the run.
// Adapted from RoValra (GPL-3.0) src/content/features/profile/badges/bulkRemover.js, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Ctx } from "../../../core";
import { bulk, type BulkResult } from "../../../core/bulk";
import { thumb } from "../../../core/lookups";
import { pages, write, type Life, type Outcome } from "../../../core/net";
import { button, type Dialog } from "../../../ui";
import { emptyState, skeleton } from "../../../ui/flow.shared";
import { checkbox, searchField } from "../../../ui/forms.shared";
import { list } from "../../../ui/list.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { parseBadges, type Badge } from "../extraParse";
import { picture } from "../row.shared";

const API = "https://badges.roblox.com/v1", GAP = 600, many = (n: number) => `${n.toLocaleString("en-US")} badge${n === 1 ? "" : "s"}`;
const CSS = `.b-top{position:sticky;top:-4px;z-index:1;display:grid;gap:8px;padding:4px 0 8px;background:var(--rx-surface-1)}.b-top>div{display:flex;align-items:center;justify-content:space-between;gap:12px;color:var(--rx-text-muted)}.b-top p{margin:0;color:var(--rx-text-strong)}.b-top p:empty{display:none}
.b-row{display:flex;align-items:center;gap:12px}.b-row>i{flex:none;width:40px;height:40px;border-radius:50%;background:var(--rx-surface-3);overflow:hidden}.b-row img{display:block;width:100%;height:100%}.b-row img:not([src]){display:none}
.b-row>div{min-width:0}.b-row b,.b-row small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.b-row small{font-size:12px;line-height:16px;color:var(--rx-text-muted)}`;

/** Removes `chosen` one by one. Ends at Stop and at the first answer that did not come. null: another run is going in this tab. */
export async function removeBadges(life: Life, me: number, chosen: readonly Badge[], onResult: (r: BulkResult<Badge>, done: number) => void, onWait?: (seconds: number) => void): Promise<BulkResult<Badge>[] | null> {
  const lost = new AbortController();
  return bulk({ signal: AbortSignal.any([life.signal, lost.signal]) }, chosen, (b): Promise<Outcome<unknown>> => write(life, `${API}/user/badges/${b.id}`, { as: me, method: "DELETE" }),
    { gap: GAP, onResult(r, done) { if (r.outcome.state === "unknown") lost.abort(); onResult(r, done); }, ...onWait ? { onWait } : {} });
}
/** What happened, in words. `total`: how many the user said yes to. */
export function summary(all: readonly BulkResult<Badge>[], total: number): string {
  const done = all.filter((r) => r.outcome.state === "done").length, no = all.filter((r) => r.outcome.state === "refused"), lost = all.find((r) => r.outcome.state === "unknown"), left = total - all.length;
  const account = no.some((r) => r.outcome.state === "refused" && r.outcome.why === "account");
  return [`Removed ${done} of ${total}.`, no.length > 0 && (account ? "Another account is signed in now." : `Roblox refused ${many(no.length)}.`), lost && `Roblox did not answer for “${lost.item.name}”, so it may be gone. The list below is read again.`, left > 0 && `${many(left)} not touched.`].filter(Boolean).join(" ");
}

export function badgesWindow(ctx: Ctx, me: number): Dialog {
  let all: Badge[] = [], shown: Badge[] = [], whole = true, words = "", running = false, halt = new AbortController();
  const chosen = new Set<number>(), gone = new Set<number>();
  const box = h("div", { style: { minHeight: "360px" } }), said = h("p", { role: "status" }), total = h("span");
  const go = button({ label: "Remove", kind: "danger", disabled: true, onPress: () => void remove() });
  const stop = button({ label: "Stop", onPress: () => { halt.abort(); stop.set({ label: "Stopping", disabled: true }); } });
  const win = openDialog({ title: "Remove badges", closed: true, css: CSS, body: box, actions: [stop.el, go.el] }), life = { signal: AbortSignal.any([ctx.signal, win.root.signal]) };
  ctx.undo(() => win.close());

  const count = () => {
    go.set({ label: chosen.size ? `Remove ${many(chosen.size)}` : "Remove", disabled: !chosen.size || running });
    every.set({ checked: shown.length > 0 && shown.every((b) => chosen.has(b.id)), disabled: running || !shown.length });
    go.el.hidden = running; stop.el.hidden = !running;
  };
  const table = list<Badge>({ label: "Your badges", items: [], key: (b) => String(b.id), rowHeight: 56, scroller: win.body, signal: life.signal, row: (b) => h("div", { class: "b-row", "data-id": b.id },
    checkbox({ label: `Choose ${b.name}`, hideLabel: true, checked: chosen.has(b.id), disabled: running, onChange: (on) => { if (on) chosen.add(b.id); else chosen.delete(b.id); count(); } }).el,
    h("i", null, picture(thumb(life, "badges/icons", b.id))), h("div", null, h("b", { title: b.name }, b.name), b.game && h("small", null, b.game))) });
  const every = checkbox({ label: "Choose all shown", onChange: (on) => { for (const b of shown) if (on) chosen.add(b.id); else chosen.delete(b.id); table.refresh(); count(); } });
  const find = searchField({ label: "Search your badges", placeholder: "Search by badge or experience", onSearch: (q) => { words = q.trim().toLowerCase(); draw(); } });
  const draw = () => {
    shown = words ? all.filter((b) => `${b.name}\n${b.game}`.toLowerCase().includes(words)) : all;
    total.textContent = `${many(all.length)}${whole ? "" : ", maybe more"}`;
    table.items(shown); count();
  };

  async function load(): Promise<void> {
    box.replaceChildren(skeleton("text", { count: 8, height: 40 }));
    const got = await pages(life, (cursor) => `${API}/users/${me}/badges?limit=100&sortOrder=Desc${cursor && `&cursor=${encodeURIComponent(cursor)}`}`, { max: 30, private: true, fresh: true, parse: parseBadges });
    if (life.signal.aborted) return;
    all = [...new Map(got.items.map((b) => [b.id, b])).values()].filter((b) => !gone.has(b.id)); whole = got.complete;
    chosen.clear();
    if (all.length) box.replaceChildren(h("div", { class: "b-top" }, find.el, h("div", null, every.el, total), said), table.el);
    else box.replaceChildren(said, got.complete ? emptyState({ title: "You have no badges" }) : emptyState({ title: "Your badges can't be read", action: button({ label: "Try again", onPress: () => void load() }).el }));
    draw(); table.refresh();
  }
  async function remove(): Promise<void> {
    const list = all.filter((b) => chosen.has(b.id)); // fixed now: what the question names is what is sent
    if (!list.length || running) return;
    if (!await confirm({ title: `Remove ${many(list.length)} for good?`, danger: true, confirm: `Remove ${list.length}`, body: [h("p", null, "This can't be undone. You would have to earn them again, and some can't be earned any more."),
      h("ul", { style: { maxHeight: "36vh", overflow: "auto", margin: "0", paddingInlineStart: "20px", overflowWrap: "anywhere" } }, list.map((b) => h("li", null, b.name, b.game && ` (${b.game})`)))] }) || life.signal.aborted) return;
    running = true; halt = new AbortController(); stop.set({ label: "Stop", disabled: false });
    said.textContent = `0 of ${list.length} done`; count(); table.refresh();
    const end = await removeBadges({ signal: AbortSignal.any([life.signal, halt.signal]) }, me, list, (r, done) => {
      if (r.outcome.state === "done") { gone.add(r.item.id); chosen.delete(r.item.id); all = all.filter((b) => b !== r.item); draw(); }
      said.textContent = `${done} of ${list.length} done`;
    }, (s) => { said.textContent = `Roblox asks to wait ${s} seconds`; });
    running = false;
    if (life.signal.aborted) return;
    said.textContent = end ? summary(end, list.length) : "Another list of changes is still running in this tab. Nothing was removed.";
    if (end?.some((r) => r.outcome.state === "unknown")) await load(); else { count(); table.refresh(); }
  }
  void load().catch(() => {});
  count();
  return win;
}
