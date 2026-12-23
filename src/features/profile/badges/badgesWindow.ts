// Remove several of your own badges in one go. There is no way back: only what the user picked, saw named in the question and said yes to is ever sent, each badge once.
import { h, type Ctx } from "../../../core";
import { bulk, type BulkResult } from "../../../core/bulk";
import { many, number } from "../../../core/format";
import { thumb } from "../../../core/lookups";
import { pages, write, type Life } from "../../../core/net";
import { button, type Dialog } from "../../../ui";
import { emptyState, failed, skeleton } from "../../../ui/flow.shared";
import { checkbox, searchField } from "../../../ui/forms.shared";
import { list as rowsOf } from "../../../ui/list.shared";
import { toast } from "../../../ui/toast.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { parseBadges, type Badge } from "../extraParse";
import { picture } from "../row.shared";

const API = "https://badges.roblox.com/v1";
const GAP = 1000; // one a second: a person's pace, and Roblox refuses faster ones
const MAX_PAGES = 30; // 3000 badges
const badges = (n: number): string => many(n, "badge");

export function removeBadges(life: Life, me: number, chosen: readonly Badge[], onResult: (r: BulkResult<Badge>, done: number) => void, onWait?: (seconds: number) => void): Promise<BulkResult<Badge>[] | null> {
  // write() sends nothing once `life` has ended, and waits for the one that is on its way
  const end = new AbortController(), until: Life = { signal: AbortSignal.any([life.signal, end.signal]) };
  return bulk(until, chosen, (b) => write(life, `${API}/user/badges/${b.id}`, { as: me, method: "DELETE" }), {
    as: me, gap: GAP, onWait,
    onResult: (r, done) => { if (r.outcome.state === "unknown") end.abort(); onResult(r, done); },
  });
}

/** Stopped before it left: another account is logged in, or Roblox couldn't say which. */
const kept = ({ outcome: o }: BulkResult<Badge>): "account" | "unchecked" | null => o.state === "refused" && (o.why === "account" || o.why === "unchecked") ? o.why : null;
export function summary(all: readonly BulkResult<Badge>[], total: number): string {
  const sent = all.filter((r) => !kept(r)), done = sent.filter((r) => r.outcome.state === "done").length, lost = sent.find((r) => r.outcome.state === "unknown");
  const refused = sent.filter((r) => r.outcome.state === "refused").length, left = total - sent.length, why = all.map(kept);
  return [
    `Removed ${number(done)} of ${badges(total)}.`,
    why.includes("account") ? "Another account is logged in now." : why.includes("unchecked") && "Roblox couldn't say who is logged in.",
    refused && `Roblox refused ${badges(refused)}.`,
    lost && `Roblox did not answer for “${lost.item.name}”, so it may be gone.`,
    left && `${badges(left)} not touched.`,
  ].filter(Boolean).join(" ");
}

const CSS = `
.b-top{position:sticky;top:-4px;z-index:1;display:grid;gap:8px;padding:4px 0 8px;background:var(--rx-surface-1)}
.b-top>div{display:flex;align-items:center;justify-content:space-between;gap:12px;color:var(--rx-text-muted)}
.b-said{margin:0 0 8px;color:var(--rx-text-strong)}.b-said:empty{display:none}
.b-row{display:flex;align-items:center;gap:12px;height:100%}
.b-row>span{flex:none;width:40px;height:40px;border-radius:50%;overflow:hidden;background:var(--rx-surface-2)}.b-row img{width:100%;height:100%}.b-row img:not([src]){visibility:hidden}
.b-row>div{min-width:0;color:var(--rx-text-muted)}.b-row :is(b,small){display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.b-row b{color:var(--rx-text-strong)}.b-row small{font-size:12px}`;

export function badgesWindow(ctx: Ctx, me: number): Dialog {
  const view = new AbortController(), life: Life = { signal: AbortSignal.any([ctx.signal, view.signal]) };
  let all: Badge[] = [], shown: Badge[] = [], whole = true, words = "", running = false, halt = new AbortController();
  const chosen = new Set<number>(), gone = new Set<number>(); // gone: Roblox's list can still hold a badge that was removed a moment ago

  const said = h("p", { class: "b-said", role: "status" }), holder = h("div"), total = h("span");
  const go = button({ label: "Remove", kind: "danger", disabled: true, onPress: () => void remove() });
  const stop = button({ label: "Stop", onPress: () => { halt.abort(); stop.set({ label: "Stopping", disabled: true }); } });
  stop.el.hidden = true;
  const find = searchField({ label: "Search your badges", placeholder: "Search by badge or game", onSearch: (q) => { words = q.trim().toLowerCase(); draw(); } });
  const every = checkbox({ label: "Select shown", onChange: (on) => { for (const b of shown) choose(b, on); draw(); table.refresh(); } });
  const top = h("div", { class: "b-top", hidden: true }, find.el, h("div", null, every.el, total));
  const win = openDialog({ title: "Remove badges", closed: true, css: CSS, body: [top, said, holder], actions: [stop.el, go.el], signal: ctx.signal, onClose: () => view.abort() });
  const none = h("p", { hidden: true }, "No badge by that name.");
  const table = rowsOf<Badge>({ label: "Your badges", items: [], key: (b) => String(b.id), rowHeight: 56, scroller: win.body, signal: view.signal, row: (b) => h("div", { class: "b-row", "data-id": b.id },
    checkbox({ label: `Choose ${b.name}`, hideLabel: true, checked: chosen.has(b.id), disabled: running, onChange: (on) => { choose(b, on); count(); } }).el,
    h("span", null, picture(thumb(life, "badges/icons", b.id))), h("div", null, h("b", null, b.name), h("small", null, b.game))) });

  const choose = (b: Badge, on: boolean) => { if (on) chosen.add(b.id); else chosen.delete(b.id); };
  const count = () => {
    go.set({ label: chosen.size ? `Remove ${badges(chosen.size)}` : "Remove", disabled: running || !chosen.size });
    every.set({ checked: shown.length > 0 && shown.every((b) => chosen.has(b.id)), disabled: running || !shown.length });
    total.textContent = `${badges(all.length)}${whole ? "" : ", maybe more"}`;
  };
  const draw = () => {
    shown = words ? all.filter((b) => `${b.name}\n${b.game}`.toLowerCase().includes(words)) : all;
    table.items(shown); none.hidden = shown.length > 0; count();
  };

  /** `keep`: what the last run said stays above the list. */
  async function load(keep = ""): Promise<void> {
    let found = 0;
    said.textContent = keep; top.hidden = true;
    holder.replaceChildren(skeleton("text", { count: 8, height: 40 }));
    const got = await pages(life, (cursor) => `${API}/users/${me}/badges?limit=100&sortOrder=Desc${cursor && `&cursor=${encodeURIComponent(cursor)}`}`, { max: MAX_PAGES, private: true, fresh: true, parse: parseBadges,
      onPage: (b) => { found += b.length; said.textContent = [keep, `Found ${number(found)} so far…`].filter(Boolean).join(" "); } });
    said.textContent = keep;
    const now = [...new Map(got.items.map((b) => [b.id, b])).values()].filter((b) => !gone.has(b.id)), here = new Set(now.map((b) => b.id));
    all = now; whole = got.complete;
    for (const n of chosen) if (!here.has(n)) chosen.delete(n);
    if (got.error && !got.items.length) { count(); holder.replaceChildren(failed("Couldn't load your badges.", got.error, () => start(keep))); return; }
    if (got.error) said.textContent = [keep, "Roblox stopped answering, so this list is not complete."].filter(Boolean).join(" ");
    if (!all.length && whole) { count(); holder.replaceChildren(emptyState({ title: "You have no badges" })); return; }
    top.hidden = false; holder.replaceChildren(none, table.el); draw(); table.refresh();
  }
  const start = (keep?: string) => void load(keep).catch(() => {}); // rejects only when the window is closed

  async function remove(): Promise<void> {
    const list = all.filter((b) => chosen.has(b.id)); // fixed here: what the question names is what is sent
    if (running || !list.length) return;
    const yes = await confirm({ title: `Remove ${badges(list.length)} for good?`, danger: true, confirm: `Remove ${number(list.length)}`, signal: view.signal, body: [
      h("p", null, "This can't be undone. You would have to earn them again, and some can't be earned any more."),
      h("ul", { style: { maxHeight: "30vh", overflow: "auto", overflowWrap: "anywhere" } }, list.map((b) => h("li", null, b.game ? `${b.name} (${b.game})` : b.name))),
    ] });
    if (!yes || running || life.signal.aborted) return;
    running = true; halt = new AbortController();
    find.input.disabled = true; stop.set({ label: "Stop", disabled: false }); stop.el.hidden = false; go.el.hidden = true; count(); table.refresh();
    said.textContent = `0 of ${list.length} done`;
    let end: BulkResult<Badge>[] | null = null, broke = "";
    try {
      end = await removeBadges({ signal: AbortSignal.any([life.signal, halt.signal]) }, me, list, (r, done) => {
        said.textContent = `${done} of ${list.length} done`;
        if (r.outcome.state === "unknown") chosen.delete(r.item.id); // sent again only when the user picks it again
        if (r.outcome.state !== "done") return;
        gone.add(r.item.id); chosen.delete(r.item.id); all = all.filter((b) => b.id !== r.item.id); draw();
      }, (s) => { said.textContent = `Roblox is limiting requests. Going on in ${Math.ceil(s)} s…`; });
    } catch { broke = "Something went wrong. Your badges are read again."; }
    running = false;
    if (life.signal.aborted) { if (end && !end.every(kept)) toast({ text: summary(end, list.length), ms: 0 }); return; } // the window is gone, what was done must still be said
    find.input.disabled = false; stop.el.hidden = true; go.el.hidden = false;
    if (broke) return start(broke);
    said.textContent = end ? summary(end, list.length) : "Another list of changes is still running. Nothing was removed.";
    if (end?.some((r) => r.outcome.state === "unknown")) start(`${said.textContent} The list below is read again.`);
    else if (!all.length && whole) { top.hidden = true; count(); holder.replaceChildren(emptyState({ title: "You have no badges" })); } else { draw(); table.refresh(); }
  }
  start();
  return win;
}
