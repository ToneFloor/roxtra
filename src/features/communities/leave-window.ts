// Leaves several communities: tick them, confirm the exact list, then one at a time. The window is in a closed root and the confirm is the kit's own.
// Every one ends as left, refused or "may have worked", and what may have worked is never sent again.
import { h, type Ctx } from "../../core";
import { button, mask } from "../../ui";
import { emptyState, failed, progress, skeleton, swap } from "../../ui/flow.shared";
import { checkbox, searchField } from "../../ui/forms.shared";
import { list } from "../../ui/list.shared";
import { toast } from "../../ui/toast.shared";
import { confirm, openDialog } from "../../ui/window.shared";
import { isAbort, myCommunities, sorry } from "./api";
import { full, plural } from "./format";
import { LEAVE_GAP, leaveCandidates, resolveLeave, type Leaving } from "./leaving";
import { afterRun, tally } from "./outcome";
import { hasWords } from "./parse";
import { leaveAll } from "./runs";

const CSS = `.bar{display:flex;flex-wrap:wrap;align-items:end;gap:var(--rx-s3);margin:var(--rx-s3) 0}.bar>:first-child{flex:1 1 200px}.one{display:flex;align-items:center;gap:var(--rx-s3);height:100%;min-width:0}.one>:last-child{margin-inline-start:auto;flex:none;max-width:40%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.res{list-style:none;margin:var(--rx-s3) 0!important;padding:0!important;max-height:320px;overflow:auto}.res li{display:flex;justify-content:space-between;gap:var(--rx-s3);padding:8px 0;box-shadow:0 1px var(--rx-line)}.bad{color:var(--rx-neg)}.good{color:var(--rx-pos)}`;
const many = (n: number) => plural(n, "community", "communities");
let open = false;

export function show(page: Ctx, me: number): void {
  if (open) return;
  open = true;
  const gone = new AbortController(), box = h("div", null, skeleton("text", { count: 5 }));
  const win = openDialog({ title: "Leave communities", body: box, css: CSS, closed: true, onClose: () => { open = false; gone.abort(); } }); // closing stops a run before its next request
  page.undo(win.close);
  const go = () => { myCommunities(gone, me, true).then((all) => { const from = leaveCandidates(all.values()); void swap(box, from.length ? choose(from) : emptyState({ title: "Nothing to leave", text: "You are not in a community that you don't own." })); },
    (e: unknown) => { if (!isAbort(e)) void swap(box, failed(sorry(e, "your communities"), e, () => { void swap(box, skeleton("text", { count: 5 })); go(); })); }); };
  go();

  function choose(from: readonly Leaving[]): HTMLElement {
    const picked = new Set<number>();
    let q = "";
    const count = h("span", { class: "small muted", role: "status" }), none = h("p", { class: "muted", hidden: true }, "No community matches.");
    const go = button({ label: "Leave selected…", kind: "danger", disabled: true, onPress: () => { void ask(); } });
    const rows = list<Leaving>({ label: "Your communities", items: from, key: (c) => String(c.id), rowHeight: 44, scroller: win.body, signal: gone.signal,
      row: (c) => h("div", { class: "one" }, mask(checkbox({ label: c.name, checked: picked.has(c.id), onChange: (on) => { if (on) picked.add(c.id); else picked.delete(c.id); draw(); } }).el, "groups"), h("span", { class: "small muted" }, c.role)) });
    const draw = () => { count.textContent = `${full(picked.size)} of ${full(from.length)} selected`; go.set({ disabled: !picked.size }); };
    const find = searchField({ label: "Search your communities", placeholder: "Search", onSearch: (v) => { q = v.trim(); const now = q ? from.filter((c) => hasWords(c.name, q)) : from; rows.items(now); none.hidden = now.length > 0; } });
    async function ask(): Promise<void> {
      const who = resolveLeave(picked, from); // fixed here: what the confirm names is what is left
      if (!who.length) return;
      go.set({ busy: true });
      const yes = await confirm({ title: `Leave ${many(who.length)}?`, confirm: `Leave ${many(who.length)}`, danger: true, signal: gone.signal, body: h("div", null,
        h("ul", { style: { maxHeight: "240px", overflow: "auto", margin: "0 0 12px" }, tabindex: 0, "aria-label": "Communities" }, ...who.map((c) => h("li", null, mask(h("span", null, `${c.name} (ID ${c.id})`), "groups")))),
        h("p", null, "One at a time, with a short pause. To come back you have to join each one again.")) });
      go.set({ busy: false });
      if (yes && !gone.signal.aborted) void run(who);
    }
    draw();
    return h("div", null, h("p", { class: "small muted" }, "Communities you own are not listed. Nothing happens until you confirm the exact list."), h("div", { class: "bar" }, find.el, count, go.el), rows.el, none);
  }

  async function run(who: readonly Leaving[]): Promise<void> {
    const halt = new AbortController(), life = { signal: AbortSignal.any([gone.signal, halt.signal]) };
    const marks = new Map(who.map((c) => [c.id, h("span", { class: "small muted" }, "Waiting")])), bar = progress({ label: "Leaving", value: 0 }), say = h("p", { role: "status" }, `Leaving 0 of ${full(who.length)}…`);
    const stop = button({ label: "Stop", onPress: () => { stop.set({ busy: true }); halt.abort(); } }), foot = h("div", null, stop.el);
    void swap(box, h("div", null, say, bar.el, h("ul", { class: "res" }, ...who.map((c) => h("li", null, mask(h("span", null, c.name), "groups"), marks.get(c.id)))), foot));
    const ran = await leaveAll(life, me, who, { gap: LEAVE_GAP,
      onResult: (r, n, all) => { const m = marks.get(r.item.id), s = r.outcome.state; if (m) { m.textContent = s === "done" ? "Left" : s === "unknown" ? "May have worked" : "Not left"; m.className = s === "done" ? "small good" : "small bad"; } bar.set({ value: n / all }); say.textContent = `Leaving ${full(n)} of ${full(all)}…`; },
      onWait: (s) => { say.textContent = `Roblox is limiting requests. Going on in ${Math.ceil(s)} s…`; } });
    const t = ran && tally(who, ran), text = t ? afterRun("Left", who.length, t, null) : "Another list of changes is still running. Nothing was left."; // the list below names them
    if (gone.signal.aborted) { toast({ text, body: t?.unknown.length ? mask(h("div", null, t.unknown.map((c) => c.name).join(", ")), "groups") : null, ms: 0 }); return; } // the window is gone, what was done must still be said
    say.textContent = text;
    for (const c of t?.left ?? who) marks.get(c.id)?.replaceChildren("Not left"); // never sent
    void swap(foot, button({ label: "Reload the page", onPress: () => location.reload() }).el);
  }
}
