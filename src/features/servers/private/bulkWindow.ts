// Pick several of your private servers and turn them on or off. Nothing is sent before a confirm that lists them.
import { h, type Ctx } from "../../../core";
import { many, robux } from "../../../core/format";
import { button, enter, mask } from "../../../ui";
import type { Dialog } from "../../../ui/api";
import { emptyState, failed, skeleton, swap } from "../../../ui/flow.shared";
import { checkbox } from "../../../ui/forms.shared";
import { list as rowsOf } from "../../../ui/list.shared";
import { toast } from "../../../ui/toast.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { summary, switchAll, type Switched } from "./bulk";
import { myServers, type MyServer } from "./lists";

const CSS = `.top{position:sticky;top:-4px;z-index:1;display:grid;gap:4px;padding:4px 0 8px;background:var(--rx-surface-1)}.top p{margin:0}
.one{display:flex;align-items:center;gap:12px;height:100%}.one>div{flex:1;min-width:0}.one>div>*{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.one>span:last-child{flex:none;max-width:45%;text-align:end}`;
const cost = (s: MyServer) => s.price === null ? "price unknown" : s.price ? `${robux(s.price)} a month` : "free";

export function bulkWindow(page: Ctx, me: number): Dialog {
  const view = new AbortController(), ctx: Ctx = { ...page, signal: AbortSignal.any([page.signal, view.signal]) };
  let all: MyServer[] = [], halt: AbortController | null = null;
  const picked = new Set<number>(), says = new Map<number, string>();
  const said = h("p", { class: "muted", role: "status" }), box = h("div", { style: { minHeight: "240px" } }, skeleton("text", { count: 5, height: 44 }));
  const act = (on: boolean) => button({ label: "", disabled: true, onPress: () => void run(on) }), off = act(false), on = act(true);
  const stop = button({ label: "Stop", onPress: () => { halt?.abort(); stop.set({ label: "Stopping…", busy: true }); } });
  stop.el.hidden = true;
  const win = openDialog({ title: "Bulk private servers", body: box, css: CSS, actions: [stop.el, off.el, on.el], onClose: () => view.abort() });
  page.undo(() => win.close());

  /** The picked ones this would change. One Roblox gave no state for counts for both. */
  const due = (to: boolean) => all.filter((s) => picked.has(s.id) && s.active !== to);
  const draw = () => {
    for (const [b, to, word] of [[off, false, "Turn off"], [on, true, "Turn on"]] as const) { const n = due(to).length; b.set({ label: n ? `${word} ${n}` : word, disabled: !n || !!halt }); b.el.hidden = !!halt; }
    stop.el.hidden = !halt;
    every.set({ checked: all.length > 0 && picked.size === all.length, disabled: !!halt });
    table.refresh();
  };
  const tell = (text: string) => { said.textContent = text; void enter(said, { from: "fade" }); };
  const table = rowsOf<MyServer>({ label: "Your private servers", items: [], key: (s) => String(s.id), rowHeight: 52, scroller: win.body, signal: ctx.signal, row: (s) => h("div", { class: "one", "data-id": s.id },
    checkbox({ label: `Select ${s.name}`, hideLabel: true, checked: picked.has(s.id), disabled: !!halt, onChange: (yes) => { if (yes) picked.add(s.id); else picked.delete(s.id); draw(); } }).el,
    h("div", null, mask(h("b", null, s.name), "servers"), h("span", { class: "muted small" }, s.game || "Unknown game")),
    h("span", { class: "muted small", "data-s": says.has(s.id) ? "news" : null }, says.get(s.id) ?? [`${s.active === null ? "State unknown" : s.active ? "Active" : "Inactive"} · `, mask(h("span", null, cost(s)), "robux")])) });
  const every = checkbox({ label: "Select shown", onChange: (yes) => { picked.clear(); if (yes) for (const s of all) picked.add(s.id); draw(); } });

  async function load(): Promise<void> {
    let lost: unknown = null;
    const got = await myServers(ctx, me).catch((e: unknown) => { lost = e; return null; });
    if (ctx.signal.aborted) return;
    if (!got || !got.rows.length && !got.complete) return void swap(box, failed("Couldn't load your private servers.", lost ?? got?.error ?? null, () => void swap(box, skeleton("text", { count: 5, height: 44 })).then(load)));
    all = got.rows;
    if (!all.length) return void swap(box, emptyState({ title: "You have no private servers" }));
    said.textContent = `${many(all.length, "private server")}${got.complete ? "" : ", maybe more: Roblox did not send the whole list"}`;
    draw(); table.items(all);
    void swap(box, [h("div", { class: "top" }, said, every.el), table.el]);
  }

  async function run(to: boolean): Promise<void> {
    const list = due(to), word = to ? "on" : "off";
    if (!list.length || halt) return;
    const yes = await confirm({ signal: ctx.signal, title: `Turn ${word} ${many(list.length, "private server")}?`, confirm: `Turn ${word} ${list.length}`, danger: !to, body: h("div", { style: { display: "grid", gap: "12px" } },
      h("div", null, to ? "Turning a paid server on again can cost Robux. ROXTRA never renews one for you: expired servers are skipped." : "Nobody can join them until you turn them on again. ROXTRA does not change price or renewal."),
      h("ul", { style: { margin: "0", paddingLeft: "20px", maxHeight: "30vh", overflow: "auto", overflowWrap: "anywhere" } }, list.map((s) => h("li", null, mask(h("span", null, s.name), "servers"), `${s.game ? ` (${s.game})` : ""}${to ? `: ${cost(s)}` : ""}`)))) });
    if (!yes || ctx.signal.aborted || halt) return;
    halt = new AbortController();
    const ends: Switched[] = [];
    stop.set({ label: "Stop", busy: false }); says.clear();
    for (const s of list) says.set(s.id, "Waiting");
    draw(); tell(`0 of ${list.length} done`);
    const went = await switchAll({ signal: AbortSignal.any([ctx.signal, halt.signal]) }, me, list, to, {
      wait: (s) => tell(`${ends.length} of ${list.length} done. Roblox is limiting requests. Going on in ${Math.ceil(s)} s…`),
      each(s, r) {
        ends.push(r); said.textContent = `${ends.length} of ${list.length} done`;
        if (r.state === "done") { says.delete(s.id); picked.delete(s.id); all = all.map((x) => x.id === s.id ? { ...x, active: to } : x); }
        else says.set(s.id, r.state === "skipped" ? r.text : r.state === "unknown" ? "May have worked: open this window again to see" : "Not changed");
        if (r.state === "unknown") all = all.map((x) => x.id === s.id ? { ...x, active: null } : x);
        table.items(all); draw();
      } }).catch(() => []);
    halt = null;
    const end = went ? summary(ends, list.length, to) : "Another list of changes is still running. Nothing was sent.";
    if (ctx.signal.aborted) return void (ends.length && toast({ text: end, ms: 0 })); // the window is closed, what was done must still be said
    for (const [id, text] of says) if (text === "Waiting") says.delete(id);
    draw(); tell(end);
  }
  void load();
  return win;
}
