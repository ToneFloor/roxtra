// Bulk role change and exile. Off twice: the setting, then a tick on the page. Every run is confirmed with all names, goes one member at a time,
// and before each request the community on screen is checked here and the signed-in account by core's write().
import { h } from "../../core";
import { bulk, type BulkResult } from "../../core/bulk";
import { write, type Outcome } from "../../core/net";
import { button } from "../../ui";
import { select } from "../../ui/float.shared";
import { checkbox } from "../../ui/forms.shared";
import { confirm } from "../../ui/window.shared";
import { memberUrl } from "./api";
import { here, type Tools } from "./config-tabs";
import { full, plural } from "./format";
import { assignable, BULK_GAP, planBulk, type Action, type Me, type Member, type Role } from "./members";
import { afterRun, tally } from "./outcome";

type Data = { picked: Set<number>; all(): readonly Member[]; shown(): Member[]; draw(): void; edit(f: (all: readonly Member[]) => readonly Member[]): void };
export type BulkBar = { readonly el: HTMLElement; on(): boolean; running(): boolean; draw(): void };

export function bulkBar(c: Tools, me: Me, roles: readonly Role[], data: Data): BulkBar {
  let on = false, run: AbortController | null = null, asking = false;
  const targets = assignable(roles, me.rank);
  let target = String(targets[0]?.id ?? "");
  const tick = checkbox({ label: "Enable bulk actions", onChange: (v) => { on = v; if (!v) data.picked.clear(); data.draw(); } });
  const shown = button({ label: "Select shown", size: "s", onPress: () => { for (const m of data.shown()) if (m.userId !== me.userId && m.rank < me.rank) data.picked.add(m.userId); data.draw(); } });
  const clear = button({ label: "Clear", size: "s", kind: "quiet", onPress: () => { data.picked.clear(); data.draw(); } });
  const pick = select({ label: "New role", hideLabel: true, value: target, choices: targets.map((r) => ({ value: String(r.id), label: `${r.name} (rank ${r.rank})` })), onChange: (v) => { target = v; } });
  const role = button({ label: "Change role…", size: "s", onPress: () => { const r = targets.find((x) => String(x.id) === target); if (r) void ask({ kind: "role", role: r }); } });
  const exile = button({ label: "Exile…", size: "s", kind: "danger", onPress: () => { void ask({ kind: "exile" }); } });
  const stop = button({ label: "Stop", size: "s", onPress: () => run?.abort() });
  const count = h("span", { class: "small muted" }), say = h("p", { class: "small", role: "status" });

  async function ask(action: Action): Promise<void> {
    if (run || asking || !on) return;
    const plan = planBulk(data.all().filter((m) => data.picked.has(m.userId)), me, action), n = plan.ok.length, change = action.kind === "role";
    if (plan.error || !n) { say.textContent = plan.error || "Nobody you selected can be changed."; return; }
    asking = true;
    const why = [...new Set(plan.skipped.map((x) => x.why))].join(", ");
    const yes = await confirm({
      title: change ? `Change the role of ${plural(n, "member")}?` : `Exile ${plural(n, "member")}?`, confirm: change ? `Change ${plural(n, "role")}` : `Exile ${plural(n, "member")}`, danger: !change,
      body: h("div", null, h("p", null, change ? `They get the role "${action.role.name}" (rank ${action.role.rank}).` : "They are removed from the community. They can ask to join again unless they are banned."),
        h("ul", { style: { maxHeight: "240px", overflow: "auto", margin: "12px 0" }, tabindex: 0, "aria-label": "Members" }, ...plan.ok.map((m) => h("li", null, `${m.displayName} (@${m.username}) · ${m.role}`))),
        plan.skipped.length > 0 && h("p", null, `Skipped ${plural(plan.skipped.length, "member")}: ${why}.`),
        h("p", null, `One at a time, about ${(BULK_GAP / 1000).toFixed(1)} s apart (${plural(Math.ceil((n * BULK_GAP) / 60_000), "minute")}). You can stop at any time.`)),
    }).finally(() => { asking = false; });
    if (yes && on && !run && here(c)) await go(action, plan.ok);
  }

  async function go(action: Action, list: readonly Member[]): Promise<void> {
    const mine = run = new AbortController(), life = { signal: AbortSignal.any([c.life.signal, mine.signal]) };
    data.draw(); say.textContent = `0 of ${full(list.length)}…`;
    const send = (m: Member): Promise<Outcome<unknown>> => {
      // another community in the address, or nobody can see Stop any more: end it before this request
      if (!here(c) || !el.isConnected) { mine.abort(); return Promise.resolve({ state: "refused", why: "cancelled", status: 0, retryAfter: null }); }
      return write(life, memberUrl(c.gid, m.userId), action.kind === "role" ? { as: me.userId, method: "PATCH", body: { roleId: action.role.id } } : { as: me.userId, method: "DELETE" });
    };
    const got: BulkResult<Member>[] = []; // kept here, so nothing that was done is forgotten if the run breaks off
    const ran = await bulk(life, list, send, { gap: BULK_GAP, onResult: (x, n, all) => { got.push(x); say.textContent = `${full(n)} of ${full(all)}…`; }, onWait: (s) => { say.textContent = `Roblox is limiting requests. Going on in ${Math.ceil(s)} s…`; } }).catch(() => got);
    run = null;
    if (!ran) { say.textContent = "Another run is still going in this tab."; data.draw(); return; }
    const t = tally(list, got);
    for (const m of t.done) data.picked.delete(m.userId);
    say.textContent = afterRun(action.kind === "role" ? "Changed" : "Exiled", list.length, t, (m) => `@${m.username}`);
    const done = new Set(t.done.map((m) => m.userId));
    data.edit((all) => (action.kind === "exile" ? all.filter((m) => !done.has(m.userId)) : all.map((m) => (done.has(m.userId) ? { ...m, roleId: action.role.id, role: action.role.name, rank: action.role.rank } : m))));
  }

  const el = h("div", { class: "bulk" }, h("div", { class: "bar mid", style: { marginBottom: "0" } }, tick.el, shown.el, clear.el, count, me.changeRank && targets.length > 0 && [pick.el, role.el], me.remove && exile.el, stop.el), say);
  const draw = () => {
    const free = on && !run, some = free && data.picked.size > 0;
    tick.set({ disabled: !!run }); shown.set({ disabled: !free }); clear.set({ disabled: !some }); pick.set({ disabled: !free }); role.set({ disabled: !some }); exile.set({ disabled: !some });
    stop.el.hidden = !run; count.textContent = `${full(data.picked.size)} selected`;
  };
  draw();
  return { el, on: () => on && !run, running: () => !!run, draw };
}
