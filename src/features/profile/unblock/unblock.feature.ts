// CHANGES THE ACCOUNT, only after the confirm: a button on the Privacy tab, and the window to unblock several people at once. What is sent and when it stops: run.ts.
import { h, type Ctx, type Feature, type Start } from "../../../core";
import { again, passes } from "../../../core/again";
import { many, number } from "../../../core/format";
import { person } from "../../../core/lookups";
import { freshViewer, read, write, type Life, type Outcome } from "../../../core/net";
import { button, enter, mask, mount } from "../../../ui";
import { emptyState, failed, noMatch, skeleton } from "../../../ui/flow.shared";
import { checkbox, searchField } from "../../../ui/forms.shared";
import { list } from "../../../ui/list.shared";
import { toast } from "../../../ui/toast.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { parsePeople } from "../parse.shared";
import { diffAfter, PAGE_SIZE, readBlockedList, resolveSelection, runBulkUnblock, stopReason, type BlockedList } from "./run";

export const feature: Feature = { on: "account.bulkUnblock", pages: ["account"], when: "idle" };

const API = "https://apis.roblox.com/user-blocking-api/v1/users", ROW = 44;
const CARD = `.card{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--rx-s2) var(--rx-s4);margin-bottom:var(--rx-s5);padding:var(--rx-s4);border:1px solid var(--rx-line);border-radius:var(--rx-r3);background:var(--rx-surface-1)}`;
// one height in every state, so the window never jumps; 220 px are its title, its buttons and the room around it
const CSS = `
.win{display:flex;flex-direction:column;gap:var(--rx-s2);height:max(200px,min(520px,100vh - 220px))}
.tools{display:grid;gap:var(--rx-s2)}
.pane{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
.row{display:flex;align-items:center;gap:var(--rx-s3);height:100%;padding-right:var(--rx-s2)}
.row a{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rx-text-strong);text-decoration:none}.row a:hover{text-decoration:underline}
.row .st{flex:none;margin-left:auto;color:var(--rx-text-muted)}
.row[data-state=unblocked] .st{color:var(--rx-pos)}.row[data-state=failed] .st{color:var(--rx-neg)}`;

/** `low`: what the search looks in. */
type Person = { readonly id: number; readonly text: string; readonly low: string };
type Shown = "waiting" | "working" | "sent" | "unblocked" | "failed" | "skipped";
const WORDS: Record<Shown, string> = { waiting: "Waiting", working: "Unblocking…", sent: "Sent", unblocked: "Unblocked", failed: "Roblox said no", skipped: "Nothing sent" };

type Loaded = { me: number; list: BlockedList } | { why: "out" | "unknown" | "changed" | "unread"; e?: unknown };
/** The list and whose it is. The account is asked before and after: a login switched in between would give somebody else's list. `as`: only for this account. */
async function load(life: Life, as?: number): Promise<Loaded> {
  const me = await freshViewer(life, true);
  if (!me) return { why: me === null ? "out" : "unknown" };
  if (as && me !== as) return { why: "changed" };
  let e: unknown = null;
  const got = await readBlockedList((cursor) => read(life, `${API}/get-blocked-users?count=${PAGE_SIZE}&cursor=${encodeURIComponent(cursor)}`, { private: true, fresh: true, hidden: true, parse: (v) => v }).catch((x) => { e = x; throw x; }));
  const then = await freshViewer(life, true);
  if (then !== me) return { why: then === null ? "out" : then ? "changed" : "unknown" };
  return got && (got.ids.length || got.complete) ? { me, list: got } : { why: "unread", e }; // broken off with nobody so far: not "nobody"
}

const link = (p: Person) => mask(h("a", { href: `/users/${p.id}/profile`, target: "_blank", rel: "noopener" }, p.text), "friends");

/** Opens the window. The answer closes it. */
function open(ctx: Ctx): () => void {
  const shut = new AbortController(), life: Life = { signal: AbortSignal.any([ctx.signal, shut.signal]) };
  /** null: Roblox has no name for this id. Missing: not known yet. */
  const names = new Map<number, { name: string; displayName: string } | null>(), chosen = new Set<number>();
  let me = 0, people: Person[] = [], complete = false, shown: Person[] = [], q = "", choosing = false, stop = () => {};
  const nobody = noMatch(); // one for every search without a hit, so it comes in once and then stands still

  const search = searchField({ label: "Search by name or user ID", onSearch: (v) => { q = v.trim().toLowerCase().replace(/^@/, ""); draw(); } });
  const every = checkbox({ label: "Select everyone shown", disabled: true, onChange: (on) => { mark(shown, on); rows.refresh(); } });
  const tools = h("div", { class: "tools" }, search.el, every.el), said = h("p", { role: "status" }), pane = h("div", { class: "pane" });
  const go = button({ label: "Unblock", kind: "danger", disabled: true, onPress: () => void ask() });
  const halt = button({ label: "Stop", onPress: () => stop() }), back = button({ label: "Back to blocked people", onPress: () => choose() });
  halt.el.hidden = back.el.hidden = true;
  const rows = list<Person>({ label: "People you blocked", items: [], key: (p) => String(p.id), rowHeight: ROW, scroller: pane, signal: life.signal, row: (p) => h("div", { class: "row", "data-person": p.id },
    checkbox({ label: `Choose ${p.text}`, hideLabel: true, checked: chosen.has(p.id), onChange: (on) => mark([p], on) }).el, link(p)) });
  const win = openDialog({ title: "People you blocked", closed: true, css: CSS, signal: life.signal, body: h("div", { class: "win" }, tools, said, pane), actions: [back.el, halt.el, go.el], onClose: () => shut.abort() });

  let inPane: HTMLElement | null = null;
  const show = (el: HTMLElement) => { if (el === inPane) return; inPane = el; pane.replaceChildren(el); void enter(el); };
  /** One button at a time. The focus goes along when its button leaves, or it would be lost. */
  const foot = (on: typeof go) => {
    const all = [back, halt, go], had = all.some((b) => b.el.matches(":focus")) || !win.el.matches(":focus-within");
    for (const b of all) b.el.hidden = b !== on;
    if (had) (on === go ? search.input : on.el).focus({ preventScroll: true });
  };

  const toPerson = (id: number): Person => {
    const n = names.get(id);
    return { id, text: !n ? `User ${id}` : !n.displayName || n.displayName === n.name ? `@${n.name}` : `${n.displayName} (@${n.name})`, low: n ? `${n.displayName}\n${n.name}`.toLowerCase() : "" };
  };
  /** Ends after the first try. Lost names come later by themselves; meanwhile those people are listed by number. */
  const askNames = () => new Promise<void>((tried) => void again(life, "unblock names", async () => {
    let lost: unknown = null;
    const ids = people.flatMap(({ id }) => names.has(id) ? [] : id), told = await Promise.allSettled(ids.map((id) => person(life, id)));
    const real = new Map(parsePeople({ data: told.flatMap((t) => t.status === "fulfilled" && t.value ? t.value : []) }).map((p) => [p.id, p]));
    told.forEach((t, i) => { if (t.status === "fulfilled") names.set(ids[i]!, real.get(ids[i]!) ?? null); else if (!lost || passes(t.reason)) lost = t.reason; });
    if (life.signal.aborted) return;
    people = people.map((p) => p.low || !names.get(p.id) ? p : toPerson(p.id));
    if (choosing) draw(); // not during a run or its result
    tried();
    if (lost) throw lost;
  }));

  const mark = (who: readonly Person[], on: boolean) => { who.forEach(({ id }) => { chosen[on ? "add" : "delete"](id); }); count(); };
  const count = () => {
    const n = chosen.size, all = people.length, unticked = shown.filter(({ id }) => !chosen.has(id)).length;
    every.set({ checked: !!shown.length && !unticked, disabled: !shown.length });
    go.set({ label: n ? `Unblock ${number(n)}` : "Unblock", disabled: !n });
    said.textContent = !all ? "" : `${q ? `${number(shown.length)} of ` : ""}${many(all, "person", "people")} ${q ? "shown" : "blocked"}${complete ? "" : ", maybe more: Roblox's list broke off"}`;
  };
  const draw = () => {
    shown = people.filter(({ id, low }) => low.includes(q) || q === `${id}`); // every name holds the empty text: no search, everybody
    tools.hidden = !people.length;
    show(!people.length ? emptyState({ title: "Nobody is blocked", text: "People you block on Roblox are listed here." }) : shown.length ? rows.el : nobody);
    if (shown.length) rows.items(shown);
    count();
  };
  const choose = () => { choosing = true; draw(); rows.refresh(); foot(go); };

  const start = async (): Promise<void> => {
    tools.hidden = false; tools.style.visibility = "hidden"; // keeps its room
    said.textContent = "Loading the people you blocked…";
    show(skeleton("box", { height: ROW - 8, count: 9 }));
    const got = await load(life);
    if (life.signal.aborted) return;
    if ("why" in got) {
      const [text, e] = { out: ["You're logged out. Log in to Roblox to see who you blocked.", null], unknown: ["Roblox didn't say who is signed in, so your list can't be shown.", { status: 0 }],
        changed: ["The account changed while the list was loading. Load it again.", null], unread: ["Couldn't load the people you blocked.", got.e] }[got.why] as [string, unknown];
      tools.hidden = true; said.textContent = "";
      return show(failed(text, e, () => void run(start)));
    }
    me = got.me; complete = got.list.complete; people = got.list.ids.map(toPerson);
    await askNames();
    if (life.signal.aborted) return;
    tools.style.visibility = ""; choosing = true; draw();
  };
  /** What ends with the window ends quietly. */
  const run = (f: () => Promise<void>) => f().catch((e: unknown) => { if (!life.signal.aborted) throw e; });

  const ask = async () => {
    const picked = resolveSelection(people, chosen); // what is named here is what is sent, whatever loads meanwhile
    if (!picked.length) return;
    const yes = await confirm({ title: `Unblock ${many(picked.length, "person", "people")}?`, confirm: `Unblock ${number(picked.length)}`, danger: true, signal: life.signal, body: [
      h("p", null, "They can find you and contact you again, as far as your privacy settings allow."), h("ul", { style: "margin-top:12px" }, picked.map((p) => h("li", { style: "overflow-wrap:anywhere" }, p.text)))] });
    if (yes && !life.signal.aborted) await send(picked);
  };

  const send = async (picked: readonly Person[]) => {
    const n = picked.length, ids = picked.map((p) => p.id), got = new Map<number, Outcome<unknown>>(), state = new Map<number, [Shown, string?]>(), stopper = new AbortController();
    const live: Life = { signal: AbortSignal.any([life.signal, stopper.signal]) };
    const paint = (row: HTMLElement, p: Person) => { const [s, info] = state.get(p.id) ?? ["waiting"]; row.setAttribute("data-state", s); row.lastElementChild!.textContent = info ?? WORDS[s]; };
    const running = list<Person>({ label: "People in this run", items: [...picked], key: (p) => String(p.id), rowHeight: ROW, scroller: pane, signal: life.signal, update: paint,
      row: (p) => { const row = h("div", { class: "row", "data-person": p.id }, link(p), h("span", { class: "st" })); paint(row, p); return row; } });
    /** It may have arrived: Roblox said yes, or nothing that can be trusted. */
    const arrived = (id: number) => { const o = got.get(id); return o?.state === "done" || o?.state === "unknown"; };
    const refusedFor = (why: string) => ids.filter((id) => { const o = got.get(id); return o?.state === "refused" && o.why === why; });
    let finished = 0, stopped = false;
    stop = () => { stopped = true; halt.set({ label: "Stopping…", busy: true }); stopper.abort(); };
    choosing = false; tools.hidden = true; said.textContent = `0 of ${number(n)} finished`;
    halt.set({ label: "Stop", busy: false, disabled: false }); foot(halt); show(running.el);

    const r = await runBulkUnblock(live, me, ids, async (id) => { const o = await write(live, `${API}/${id}/unblock-user`, { as: me }); got.set(id, o); return o; }, (id, s, info) => {
      state.set(id, s === "working" ? [s, info] : arrived(id) ? ["sent", got.get(id)?.state === "unknown" ? "No clear answer" : undefined] : [s === "done" ? "sent" : s]);
      if (s !== "working") said.textContent = `${number(++finished)} of ${number(n)} finished`;
      running.refresh();
    });
    const sent = ids.filter(arrived).length, account = refusedFor("account").length > 0;
    let now: Loaded | null = null;
    if (r && !account && !life.signal.aborted) {
      said.textContent = "Checking Roblox's list…"; halt.set({ label: "Stop", busy: false, disabled: true });
      now = await load(life, me).catch(() => null); // only the window's end rejects
    }
    if (life.signal.aborted) {
      if (sent) toast({ text: `Sent for ${number(sent)} of ${many(n, "person", "people")}. Your blocked list on Roblox shows who is unblocked.`, ms: 0 });
      return;
    }
    const list_ = now && "list" in now ? now.list : null, diff = r && diffAfter(ids, list_);
    if (!r) {
      for (const id of ids) state.set(id, ["skipped"]);
      said.textContent = "Nothing was sent. Another run of account changes is still going, here or in another tab. Try again when it is done.";
    } else {
      // passed over because of the check has its own sentence: the stop didn't leave them out
      const unchecked = refusedFor("unchecked"), cut = r.skipped.filter((id) => !unchecked.includes(id));
      const why = !account && !stopped && refusedFor("challenge").length ? `${cut.length ? "Stopped early. " : ""}Roblox wants a security check first.` : stopReason({ ...r, skipped: cut }, account ? "account" : stopped ? "you" : null);
      const more = [why, unchecked.length > 0 && `Nothing was sent for ${number(unchecked.length)} because Roblox didn't say who is signed in.`];
      if (diff && list_) {
        const gone = new Set(diff.unblocked), skipped = new Set(r.skipped), still = new Set(list_.ids), known = new Map(people.map((p) => [p.id, p]));
        for (const id of ids) state.set(id, gone.has(id) ? ["unblocked"] : skipped.has(id) ? ["skipped"] : ["failed", "Still on your list"]);
        for (const id of chosen) if (!still.has(id)) chosen.delete(id);
        people = list_.ids.map((id) => known.get(id) ?? toPerson(id)); complete = true;
        if (list_.ids.some((id) => !known.has(id))) void askNames(); // blocked meanwhile
        said.textContent = [`${number(gone.size)} of ${many(n, "person", "people")} unblocked.`, ...more].filter(Boolean).join(" ");
      } else {
        for (const id of ids) if (arrived(id)) chosen.delete(id); // nobody goes out twice without a new choice
        const other = now && "why" in now && (now.why === "changed" || now.why === "out");
        said.textContent = [`Sent for ${number(sent)} of ${many(n, "person", "people")}.`, ...more, account ? "It can't be told who is unblocked." : `${other ? "You're no longer signed in to the same account" : "Roblox's list couldn't be checked"}, so it can't be told who is unblocked.`].filter(Boolean).join(" ");
      }
    }
    running.refresh(); foot(back);
  };

  void run(start);
  return win.close;
}

const isPrivacy = (hash: string) => /^#!\/privacy(?:[/?]|$)/.test(hash);

export const start: Start = (ctx) => {
  let close = () => {};
  const block = h("div", { id: "rx-unblock" }), look = (hash: string) => { block.hidden = !isPrivacy(hash); if (block.hidden) close(); };
  const choose = button({ label: "Choose people", size: "s", onPress: () => { close = open(ctx); } });
  mount(block, { signal: ctx.signal, closed: true, css: CARD }).box.append(h("div", { class: "card" }, h("div", null, h("h3", null, "Blocked people"), h("p", { class: "muted" }, "Unblock several people at once.")), choose.el));
  look(location.hash);
  ctx.url((url) => look(url.hash));
  ctx.place(block, { at: "#settings-container .tab-content", where: "first" });
};
