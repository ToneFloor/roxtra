// Bulk role change and exile. Off twice: the setting, then a switch on the page. Every run is confirmed with all names, goes one member at a time,
// and before each request the community on screen is checked here and the signed-in account by core's write().
import { h } from "../../core";
import { many, number } from "../../core/format";
import { button } from "../../ui";
import { select } from "../../ui/float.shared";
import { checkbox, toggle } from "../../ui/forms.shared";
import { toast } from "../../ui/toast.shared";
import { confirm } from "../../ui/window.shared";
import { here, type Tools } from "./config-tabs";
import { assignable, BULK_GAP, planBulk, type Action, type Me, type Member, type Role } from "./members";
import { afterRun, tally } from "./outcome";
import { changeMembers } from "./runs";

type Data = { picked: Set<number>; all(): readonly Member[]; shown(): Member[]; draw(): void; edit(f: (all: readonly Member[]) => readonly Member[]): void };
export type BulkBar = { readonly el: HTMLElement; /** They came late. */ roles(all: readonly Role[]): void; on(): boolean; running(): boolean; /** Why this member can't be ticked now. "": they can. */ why(m: Member): string; draw(): void };

export function bulkBar(c: Tools, me: Me, roles: readonly Role[], data: Data): BulkBar {
  let on = false, run: AbortController | null = null, asking = false, targets: readonly Role[] = [], target = "";
  const offer = (all: readonly Role[]) => { targets = assignable(all, me.rank); target = String(targets[0]?.id ?? ""); return { value: target, choices: targets.map((r) => ({ value: String(r.id), label: `${r.name} (rank ${r.rank})` })) }; };
  const never = (m: Member) => m.userId === me.userId ? "This is you" : m.rank >= me.rank ? "Same or higher rank than you" : "", reach = () => data.shown().filter((m) => !never(m));
  const main = toggle({ label: "Enable bulk actions", onChange: (v) => { on = v; if (!v) data.picked.clear(); data.draw(); } });
  const every = checkbox({ label: "Select shown", onChange: (v) => { for (const m of reach()) if (v) data.picked.add(m.userId); else data.picked.delete(m.userId); data.draw(); } });
  const clear = button({ label: "Clear", size: "s", kind: "quiet", onPress: () => { data.picked.clear(); data.draw(); } });
  const pick = select({ label: "New role", hideLabel: true, size: "s", ...offer(roles), onChange: (v) => { target = v; } });
  const role = button({ label: "Change role", size: "s", onPress: () => { const r = targets.find((x) => String(x.id) === target); if (r) void ask({ kind: "role", role: r }); } });
  const exile = button({ label: "Exile", size: "s", kind: "danger", onPress: () => { void ask({ kind: "exile" }); } });
  const stop = button({ label: "Stop", size: "s", onPress: () => { stop.set({ label: "Stopping…", busy: true }); run?.abort(); } }); // the request on its way is still waited for
  const count = h("span", { class: "small muted" }), say = h("p", { class: "small", role: "status" });

  async function ask(action: Action): Promise<void> {
    if (run || asking || !on) return;
    const plan = planBulk(data.all().filter((m) => data.picked.has(m.userId)), me, action), n = plan.ok.length, change = action.kind === "role";
    if (plan.error || !n) { say.textContent = plan.error || "Nobody you selected can be changed"; return; }
    asking = true;
    const why = [...new Set(plan.skipped.map((x) => x.why))].join(", ");
    const yes = await confirm({
      title: change ? `Change the role of ${many(n, "member")}?` : `Exile ${many(n, "member")}?`, confirm: change ? `Change ${many(n, "role")}` : `Exile ${many(n, "member")}`, danger: !change, signal: c.life.signal,
      body: h("div", null, h("p", null, change ? `They get the role "${action.role.name}" (rank ${action.role.rank}).` : "They are removed from the community. They can ask to join again unless they are banned."),
        h("ul", { style: { maxHeight: "240px", overflow: "auto", margin: "12px 0" }, tabindex: 0, "aria-label": "Members" }, ...plan.ok.map((m) => h("li", null, `${m.displayName} (@${m.username}) · ${m.role}`))),
        plan.skipped.length > 0 && h("p", null, `Skipped ${many(plan.skipped.length, "member")}: ${why}.`),
        h("p", null, `One at a time, about ${(BULK_GAP / 1000).toFixed(1)} s apart (${many(Math.ceil((n * BULK_GAP) / 60_000), "minute")}). You can stop at any time.`)),
    }).finally(() => { asking = false; });
    if (yes && on && !run && here(c)) await go(action, plan.ok);
  }

  async function go(action: Action, list: readonly Member[]): Promise<void> {
    const mine = run = new AbortController(), life = { signal: AbortSignal.any([c.life.signal, mine.signal]) };
    data.draw(); say.textContent = `0 of ${number(list.length)}…`;
    const ran = await changeMembers(life, { gid: c.gid, me: me.userId, here: onScreen }, action, list, { gap: BULK_GAP, onResult: (_, n, all) => { say.textContent = `${number(n)} of ${number(all)}…`; }, onWait: (s) => { say.textContent = `Roblox is limiting requests. Going on in ${Math.ceil(s)} s…`; } });
    run = null;
    if (!ran) { say.textContent = "Another list of changes is still running. Nothing was sent."; data.draw(); return; }
    const t = tally(list, ran);
    for (const m of [...t.done, ...t.unknown]) data.picked.delete(m.userId); // one that may have worked is only sent again if the user picks it again
    const text = say.textContent = afterRun(action.kind === "role" ? "Changed" : "Exiled", list.length, t, (m) => `@${m.username}`);
    if (!onScreen()) toast({ text, ms: 0 }); // the card is closed or gone, what was done must still be said
    const done = new Set(t.done.map((m) => m.userId));
    data.edit((all) => (action.kind === "exile" ? all.filter((m) => !done.has(m.userId)) : all.map((m) => (done.has(m.userId) ? { ...m, roleId: action.role.id, role: action.role.name, rank: action.role.rank } : m))));
  }

  const el = h("div", { class: "bulk" }, h("div", { class: "bar mid", style: { marginBottom: "0" } }, main.el, every.el, clear.el, count, me.changeRank && [pick.el, role.el], me.remove && exile.el, stop.el), say);
  /** Another community in the address, or a closed card or tab: nobody can see Stop any more, so the run ends before the next request. */
  const onScreen = () => here(c) && el.checkVisibility();
  const draw = () => {
    const free = on && !run, some = free && data.picked.size > 0, can = reach();
    main.set({ disabled: !!run }); every.set({ checked: can.length > 0 && can.every((m) => data.picked.has(m.userId)), disabled: !free || !can.length }); clear.set({ disabled: !some }); pick.set({ disabled: !free }); role.set({ disabled: !some }); exile.set({ disabled: !some });
    pick.el.hidden = role.el.hidden = !targets.length; stop.el.hidden = !run; if (!run) stop.set({ label: "Stop", busy: false }); count.textContent = `${number(data.picked.size)} selected`;
  };
  draw();
  return { el, roles: (all) => { pick.set(offer(all)); draw(); }, on: () => on && !run, running: () => !!run, why: (m) => never(m) || (run ? "Changes are running" : on ? "" : 'Switch on "Enable bulk actions" first'), draw };
}
