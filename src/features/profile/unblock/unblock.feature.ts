// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant.
// Roblox settings, Privacy tab: pick several blocked people and unblock them. Nothing is asked from Roblox until the window opens, and nobody is
// unblocked before a confirm that names them.
import { h, type Ctx, type Feature, type Start } from "../../../core";
import { again } from "../../../core/again";
import { many, number } from "../../../core/format";
import { person, type Person } from "../../../core/lookups";
import { freshViewer, read, write } from "../../../core/net";
import { button, enter, mask, mount } from "../../../ui";
import { emptyState, failed, noMatch, skeleton } from "../../../ui/flow.shared";
import { checkbox, searchField } from "../../../ui/forms.shared";
import { list as rowsOf } from "../../../ui/list.shared";
import { toast } from "../../../ui/toast.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { parsePeople } from "../parse.shared";
import { diffAfter, PAGE_SIZE, readBlockedList, resolveSelection, runBulkUnblock, stopReason, type State } from "./run";

export const feature: Feature = { on: "account.bulkUnblock", pages: ["account"], when: "idle" };

const API = "https://apis.roblox.com/user-blocking-api/v1/users", TAB = "#settings-container .tab-content";
const people = (n: number) => many(n, "person", "people");

export const start: Start = (ctx) => {
  const host = h("div", { id: "rx-unblock" }), root = mount(host, { closed: true, signal: ctx.signal, css: `.row{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 0}.row p{margin:0}.row b{display:block;color:var(--rx-text-strong)}` });
  let win: { close(): void } | null = null;
  root.box.append(h("div", { class: "row" }, h("p", null, h("b", null, "Blocked people"), "Unblock several in one go."), button({ label: "Unblock people", onPress: () => { win = panel(ctx); } }).el));
  const show = () => {
    const here = /^#!\/privacy(?:[/?]|$)/.test(location.hash);
    host.hidden = !here;
    if (!here) win?.close();
  };
  show(); ctx.url(show);
  ctx.place(host, { at: TAB, where: "first" });
  ctx.undo(() => win?.close());
};

type Who = { id: number; label: string };
const CSS = `
.ub-top{position:sticky;top:-4px;z-index:1;display:grid;gap:8px;padding:4px 0 8px;background:var(--rx-surface-1)}
.ub-top>div{display:flex;align-items:center;justify-content:space-between;gap:12px;color:var(--rx-text-muted)}
.ub-said{margin:0;color:var(--rx-text-strong)}.ub-said:empty{display:none}
.ub-row{display:flex;align-items:center;gap:12px;height:100%}
.ub-row a{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rx-text-strong);text-decoration:none}.ub-row a:hover{text-decoration:underline}
.ub-row span[data-s]{flex:none;max-width:55%;text-align:end;color:var(--rx-text-muted)}.ub-row span[data-s=done]{color:var(--rx-pos)}.ub-row span[data-s=failed]{color:var(--rx-neg)}`;
const WORDS: Record<State, string> = { waiting: "Waiting", working: "Unblocking…", done: "Sent", failed: "Failed", skipped: "Not sent" };

function panel(page: Ctx): { close(): void } {
  const view = new AbortController(), ctx: Ctx = { ...page, signal: AbortSignal.any([page.signal, view.signal]) };
  let me: number | null = null, all: Who[] = [], shown: Who[] = [], whole = true, words = "", running = false, halt = new AbortController();
  const chosen = new Set<number>(), states = new Map<number, { s: State; text: string }>();

  const box = h("div", { style: { minHeight: "360px" } }, skeleton("text", { count: 8, height: 32 })), said = h("p", { class: "ub-said", role: "status" });
  const go = button({ label: "Unblock", kind: "danger", disabled: true, onPress: () => void unblock() });
  const stop = button({ label: "Stop", onPress: () => { halt.abort(); stop.set({ label: "Stopping…", busy: true }); } });
  const back = button({ label: "Back to the list", onPress: () => { states.clear(); pick(); } });
  const only = (...on: (typeof go)[]) => { for (const b of [go, stop, back]) b.el.hidden = !on.includes(b); };
  const win = openDialog({ title: "Unblock people", closed: true, css: CSS, body: box, actions: [stop.el, back.el, go.el], onClose: () => view.abort() });
  only(go);

  const tell = (text: string) => { said.textContent = text; void enter(said, { from: "up" }); };
  const problem = (text: string, e: unknown = null) => { only(go); go.set({ disabled: true }); box.replaceChildren(failed(text, e, () => void load())); };
  const count = () => go.set({ label: chosen.size ? `Unblock ${people(chosen.size)}` : "Unblock", disabled: !chosen.size || running });
  /** The list is long for some people: only the rows on screen exist. */
  const table = rowsOf<Who>({ label: "Blocked people", items: [], key: (p) => String(p.id), rowHeight: 40, scroller: win.body, signal: view.signal, row: (p) => {
    const st = states.get(p.id), link = mask(h("a", { href: `/users/${p.id}/profile`, target: "_blank", rel: "noopener" }, p.label), "friends");
    if (st) return h("div", { class: "ub-row", "data-id": p.id }, link, h("span", { "data-s": st.s }, st.text));
    return h("div", { class: "ub-row", "data-id": p.id }, checkbox({ label: `Choose ${p.label}`, hideLabel: true, checked: chosen.has(p.id), onChange: (on) => { if (on) chosen.add(p.id); else chosen.delete(p.id); every.set({ checked: shown.every((x) => chosen.has(x.id)) }); count(); } }).el, link);
  } });
  const every = checkbox({ label: "Select shown", onChange: (on) => { for (const p of shown) if (on) chosen.add(p.id); else chosen.delete(p.id); table.refresh(); count(); } });
  const find = searchField({ label: "Search blocked people", placeholder: "Search", onSearch: (q) => { words = q.trim().toLowerCase(); filter(); } });
  const none = noMatch(), total = h("span");
  const filter = () => {
    shown = words ? all.filter((p) => p.label.toLowerCase().includes(words) || String(p.id) === words) : all;
    table.items(shown); none.hidden = shown.length > 0;
    every.set({ checked: shown.length > 0 && shown.every((p) => chosen.has(p.id)), disabled: !shown.length });
  };

  function pick(): void {
    only(go); count();
    if (!all.length) return whole ? box.replaceChildren(emptyState({ title: "You have not blocked anyone" })) : problem("Couldn't load the whole list.", lost);
    total.textContent = `${people(all.length)}${whole ? "" : ", maybe more"}`;
    box.replaceChildren(h("div", { class: "ub-top" }, find.el, h("div", null, every.el, total), said), none, table.el);
    filter(); table.refresh();
  }
  const known = new Map<number, Person | null>(); // null: Roblox has no real name for them
  const label = (id: number) => { const p = known.get(id); return !p ? `User ${id}` : p.displayName === p.name ? `@${p.name}` : `${p.displayName} (@${p.name})`; };
  /** Over after the first try. Names that got lost in it are asked for again, and the list shows them then. */
  const name = (ids: readonly number[]) => new Promise<void>((over) => void again(ctx, "account.bulkUnblock", async () => {
    let missed: unknown;
    await Promise.all(ids.filter((id) => !known.has(id)).map((id) => person(ctx, id).then((p) => { known.set(id, p && parsePeople({ data: [p] })[0] ? p : null); }, (e: unknown) => { missed = e; })));
    for (const p of all) p.label = label(p.id);
    if (all.length && !running && !states.size) filter();
    table.refresh(); over();
    if (missed) throw missed;
  }));
  let lost: unknown = null;
  const reading = () => { lost = null; return readBlockedList((cursor) => read(ctx, `${API}/get-blocked-users?count=${PAGE_SIZE}&cursor=${encodeURIComponent(cursor)}`, { private: true, fresh: true, parse: (v) => v }).catch((e: unknown) => { lost = e; throw e; })); };
  async function load(): Promise<void> {
    said.textContent = "";
    box.replaceChildren(skeleton("text", { count: 8, height: 32 }));
    const now = await freshViewer(ctx);
    me = now ?? null;
    if (!me) return problem(now === null ? "You are logged out. Log in to Roblox to see who you have blocked." : "Couldn't check who is logged in. Try again.");
    const got = await reading();
    if (view.signal.aborted) return;
    if (!got) return problem("Couldn't load your blocked list.", lost);
    await name(got.ids); // without names the ids still work
    if (view.signal.aborted) return;
    const still = await freshViewer(ctx);
    if (still !== me) return problem(still === undefined ? "Couldn't check who is logged in. Try again." : "Your Roblox account changed. Load the list again for this account.");
    all = got.ids.map((id) => ({ id, label: label(id) }));
    whole = got.complete;
    pick();
  }

  async function unblock(): Promise<void> {
    const who = resolveSelection(all, chosen), as = me;
    if (!who.length || running || !as) return;
    if (!await confirm({ title: `Unblock ${people(who.length)}?`, danger: true, confirm: `Unblock ${who.length}`, signal: ctx.signal, body: [
      h("p", null, "They can find you and write to you again."), h("p", { style: { maxHeight: "30vh", overflow: "auto", overflowWrap: "anywhere" } }, who.map((p) => p.label).join(", ")),
    ] }) || view.signal.aborted) return;
    running = true; halt = new AbortController();
    let why = null as "you" | "account" | null, ended = 0, sent = 0;
    const set = (id: number, s: State, text = WORDS[s]) => { states.set(id, { s, text }); table.refresh(); };
    stop.set({ label: "Stop", busy: false, disabled: false }); only(stop);
    for (const p of who) states.set(p.id, { s: "waiting", text: WORDS.waiting });
    table.items(who); table.refresh();
    box.replaceChildren(h("div", { class: "ub-top" }, said), table.el);
    tell(`0 of ${who.length} done`);
    const life = { signal: AbortSignal.any([ctx.signal, halt.signal]) }; // for the writes too: Stop also ends the one that still waits for its turn
    const ids = who.map((p) => p.id), end = await runBulkUnblock(life, as, ids, async (id) => {
      const o = await write(life, `${API}/${id}/unblock-user`, { as });
      if (o.state !== "refused") sent++; else if (o.why === "account") why = "account";
      return o;
    }, (id, s, info) => { set(id, s, info ?? WORDS[s]); if (s !== "waiting" && s !== "working") said.textContent = `${++ended} of ${who.length} done`; });
    running = false;
    if (!end) { only(back); return tell("Another list of changes is still running. Nothing was sent. Try again when it is done."); }
    if (halt.signal.aborted) why ??= "you";
    const reason = stopReason(end, why);
    // what was sent is not what happened: only the list itself says who is unblocked
    tell("Checking your blocked list"); stop.set({ disabled: true });
    const now = why === "account" ? null : diffAfter(ids, await reading());
    // the window is gone, during the run (then nothing was read just now) or since: what was sent must still be said
    if (view.signal.aborted) { if (sent) toast({ text: `Sent ${number(sent)} of ${many(who.length, "unblock")} before the window closed. Your blocked list shows who is unblocked.`, ms: 0 }); return; }
    if (now) {
      const gone = new Set(now.unblocked), tried = new Set([...end.done, ...end.failed.map((f) => f.id)]);
      for (const id of now.unblocked) { chosen.delete(id); states.set(id, { s: "done", text: "Unblocked" }); }
      for (const id of now.stillBlocked) if (tried.has(id)) states.set(id, { s: "failed", text: "Still blocked" });
      all = all.filter((p) => !gone.has(p.id));
    } else for (const id of end.done) chosen.delete(id); // may be unblocked by now: nobody is sent twice without a new choice
    table.refresh(); only(back);
    tell([now ? `Unblocked ${now.unblocked.length} of ${who.length}.` : `Sent ${end.done.length} of ${who.length}. The list can't be read right now, so ROXTRA can't tell who is unblocked.`, reason].filter(Boolean).join(" "));
  }
  void load().catch((e: unknown) => { if (!view.signal.aborted) problem("Couldn't load your blocked list.", e); });
  return win;
}
