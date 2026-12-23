// The five lists of the Activity page. Each draws once and is told about new data: rows come and go, and a field in use is never replaced.
import { h, hides, setting } from "../../../core";
import { again } from "../../../core/again";
import { byName, dateTime, number } from "../../../core/format";
import { read } from "../../../core/net";
import { person } from "../../../core/lookups";
import { button, enter, mask } from "../../../ui";
import { badge, emptyState, reorder } from "../../../ui/flow.shared";
import { select } from "../../../ui/float.shared";
import { searchField, textField } from "../../../ui/forms.shared";
import { list } from "../../../ui/list.shared";
import { toast } from "../../../ui/toast.shared";
import { confirm } from "../../../ui/window.shared";
import * as S from "./store";
import { type Alert, type Creator, type CreatorType, K, keyOf, MAX_CREATORS, MAX_FRIENDS, MAX_ITEMS, type Name, parseCreator, Refused, type Row, searchLog, targetOf, watched, type Watch } from "./model";

export type Data = { readonly uid: number; readonly log: readonly Row[]; readonly alerts: readonly Alert[]; readonly friends: readonly number[]; readonly pins: readonly number[]; readonly items: readonly Watch[]; readonly creators: readonly Creator[]; readonly names: Readonly<Record<string, Name>> };
export type Env = { readonly uid: number; /** Is this the account signed in now? */ readonly mine: boolean; /** Who, for a question; "this account" in streamer mode. Ask at the press. */ who(): string; readonly signal: AbortSignal; data(): Data };
export type Panel = { readonly el: HTMLElement; /** The data changed. */ sync(): void };

const usePins = () => setting("notify.friendsPinned") !== false;
const link = (href: string, text: string) => h("a", { href, target: "_blank", rel: "noreferrer" }, text);
const itemUrl = (w: { type: string; id: number }) => `https://www.roblox.com/${w.type === "Bundle" ? "bundles" : "catalog"}/${w.id}`;
/** Do it, and say what happened. The reason of a refusal is for the user, other errors are ours. */
async function act(run: () => Promise<S.Back | void>, said: string): Promise<boolean> {
  try {
    const back = await run();
    toast({ text: said, kind: "good", ...(back ? { ms: 8000, action: { label: "Undo", onPress: () => void act(back, "Put back") } } : {}) });
    return true;
  } catch (e) { toast({ text: e instanceof Refused ? e.message : "Couldn't save. Nothing was changed.", kind: "bad" }); return false; }
}
/** Taking an entry off a list always asks first. */
async function drop({ signal }: Env, what: string, run: () => Promise<S.Back>, verb = "Remove"): Promise<void> {
  if (await confirm({ signal, title: `${verb} ${what}?`, body: "It goes off this list. You can undo this right after.", confirm: verb, danger: true })) void act(run, "Removed");
}
/** Short lists: rows by key, kept in place. `make` gives a row and how to refresh it. */
function rows<T>(box: HTMLElement, key: (x: T) => string, make: (x: T) => { el: HTMLElement; sync?(x: T): void }, none: () => HTMLElement): (next: readonly T[]) => void {
  const have = new Map<string, ReturnType<typeof make>>();
  let drawn = false;
  const put = (next: readonly T[]) => {
    const keep = new Set(next.map(key));
    for (const k of [...have.keys()]) if (!keep.has(k)) { have.get(k)!.el.remove(); have.delete(k); }
    const els = next.map((x) => { const k = key(x), r = have.get(k); if (r) { r.sync?.(x); return r.el; } const n = make(x); have.set(k, n); return n.el; });
    if (!next.length) return box.replaceChildren(none());
    els.forEach((el, i) => { if (box.children[i] !== el) box.insertBefore(el, box.children[i] ?? null); });
    while (box.children.length > els.length) box.lastElementChild!.remove();
  };
  return (next) => { if (drawn) void reorder(box, () => put(next)); else { put(next); drawn = true; } };
}

/** A long list with its own search and a red button that empties it. */
function longList<T>(e: Env, o: { id: string; label: string; all(): readonly T[]; key(x: T): string; row(x: T): HTMLElement; find?(all: readonly T[], q: string): readonly T[]; search?: string; note: string; none: [string, string]; wipe: string; ask(): string; stored: typeof K.log | typeof K.alerts }): Panel {
  let q = "";
  const shown = () => (o.find ? o.find(o.all(), q) : o.all());
  const all = list({ label: o.label, items: shown(), key: o.key, rowHeight: 44, row: o.row, signal: e.signal });
  const empty = h("div", { class: "ac-empty" }), count = h("p", { class: "muted", role: "status" });
  const clear = button({ label: o.wipe, kind: "danger", onPress: async () => {
    if (await confirm({ signal: e.signal, title: `${o.wipe}?`, body: o.ask(), confirm: o.wipe, danger: true })) void act(() => S.wipe(e.uid, o.stored), "Deleted");
  } });
  clear.el.id = o.id === "ac-log" ? "ac-delete" : "ac-clear-alerts";
  const find = o.search ? searchField({ label: o.search, onSearch: (v) => { q = v; sync(); } }) : null;
  if (find) find.input.id = "ac-search";
  function sync(): void {
    const have = o.all().length, now = shown();
    all.items(now);
    all.el.hidden = !now.length;
    empty.hidden = now.length > 0;
    if (!now.length) empty.replaceChildren(emptyState(have ? { title: "No matches", text: "Try a shorter word." } : { title: o.none[0], text: o.none[1] }));
    count.textContent = q ? `${number(now.length)} of ${number(have)}` : `${number(have)} ${have === 1 ? "entry" : "entries"}. ${o.note}`;
    clear.set({ disabled: !have });
  }
  sync();
  return { el: h("section", { id: o.id }, h("div", { class: "ac-top" }, find ? h("div", { class: "grow" }, find.el) : h("div", { class: "grow" }), clear.el), count, all.el, empty), sync };
}
const eventRow = (t: number, ...what: (Node | string)[]) => h("div", { class: "ac-row" }, h("time", { class: "muted small num", datetime: new Date(t).toISOString() }, dateTime(t)), mask(h("p", null, ...what), "friends"));

const log = (e: Env) => longList<Row>(e, {
  id: "ac-log", label: "Friend activity", all: () => e.data().log, key: (r) => `${r.t}:${r.id}:${r.k}`, find: searchLog, search: "Search by friend or game", stored: K.log,
  row: (r) => eventRow(r.t, h("b", null, r.n || e.data().names[r.id]?.n || `User ${r.id}`), r.k === "online" ? " came online" : " started ", r.k === "online" ? "" : r.rp ? link(`https://www.roblox.com/games/${r.rp}`, r.g || "a game") : r.g || "a game"),
  note: "Kept for 30 days, at most 500.", none: ["Nothing logged yet", "Events appear here when Friend activity alerts is on."],
  wipe: "Delete all", ask: () => `The whole friend activity log of ${e.who()} on this device goes. Other accounts are not touched. This cannot be undone.`,
});
const alerts = (e: Env) => longList<Alert>(e, {
  id: "ac-alerts", label: "Item alerts", all: () => e.data().alerts, key: (a) => `${a.t}:${keyOf(a)}`, stored: K.alerts,
  row: (a) => h("div", { class: "ac-row" }, h("time", { class: "muted small num" }, dateTime(a.t)), mask(h("p", null, link(itemUrl(a), a.name), ` · ${a.message}`), "roxtra")),
  note: "Kept for 30 days, at most 100.", none: ["No alerts yet", "Price drops and new releases show up here."],
  wipe: "Clear alerts", ask: () => `The item alerts of ${e.who()} on this device go. This cannot be undone.`,
});

function friends(e: Env): Panel {
  type F = { id: number; n: string; u: string };
  const looked = new Map<number, { n: string; u: string }>(), asked = new Set<number>(); // a pin is stored without a name
  /** Asks for the names of these, once each, and ends with the first answer. One that got lost is asked for again later. */
  const nameThem = (ids: readonly number[]) => new Promise<void>((first) => {
    let left = ids.filter((id) => !asked.has(id));
    for (const id of left) asked.add(id);
    if (!left.length) return first();
    void again(e, "activity", async () => {
      const lost: number[] = [], got = await Promise.all(left.map((id) => person(e, id).catch(() => { lost.push(id); })));
      if (e.signal.aborted) return;
      for (const p of got) if (p) looked.set(p.id, { n: p.displayName, u: p.name });
      first();
      if (mine) { mine = mine.map((f) => nameOf(f.id)).sort(order); draw(); }
      sync();
      left = lost;
      if (left.length) throw new Error("Some names didn't come");
    });
  });
  const order = (a: F, b: F) => byName(a.n, b.n);
  const nameOf = (id: number): F => { const had = looked.get(id) ?? e.data().names[id]; return { id, n: had?.n || `User ${id}`, u: had?.u ?? "" }; };
  const who = (f: F) => mask(h("p", null, h("b", null, f.n), f.u && f.u !== f.n ? h("span", { class: "muted small" }, ` @${f.u}`) : ""), "friends");
  const head = h("h2", null), box = h("div", { class: "rows" }), msg = h("p", { id: "ac-pmsg", class: "muted", role: "status" }), found = h("div", { id: "ac-picker" });
  const put = rows<number>(box, (id) => `${id}:${e.data().friends.includes(id)}:${nameOf(id).n}`, (id) => {
    const f = nameOf(id), chosen = e.data().friends.includes(id);
    return { el: h("div", { class: "ac-fr", "data-id": id }, who(f), badge(chosen ? "chosen" : "pinned"), chosen ? button({ label: "Stop watching", kind: "quiet", size: "s", onPress: () => void drop(e, hides("friends") ? "this friend" : f.n, () => S.dropFriend(e.uid, id), "Stop watching") }).el : null) };
  }, () => emptyState({ title: "Nobody yet", text: "Pin friends in the Friends tools, or choose some below." }));

  let mine: F[] | null = null, q = "";
  const all = list<F>({ label: "My friends", items: [], key: (f) => String(f.id), rowHeight: 48, scroller: found, signal: e.signal, row: (f) => {
    const on = watched(e.data().friends, e.data().pins, usePins()).includes(f.id);
    return h("div", { class: "ac-fr", "data-id": f.id }, who(f), on ? h("span", { class: "muted small" }, "watching") : button({ label: "Watch", size: "s", onPress: () => void act(() => S.watchFriend(e.uid, usePins, f), "Watching") }).el);
  } });
  found.append(all.el); found.hidden = true;
  const find = searchField({ label: "Search my friends", onSearch: (v) => { q = v.trim().toLowerCase(); draw(); } });
  find.input.id = "ac-pq"; find.el.hidden = true;
  const draw = () => {
    const now = (mine ?? []).filter((f) => !q || f.n.toLowerCase().includes(q) || f.u.toLowerCase().includes(q));
    all.items(now);
    if (mine) msg.textContent = !mine.length ? "Your friends list is empty." : !now.length ? "No friend matches." : "";
  };
  const pick = button({ label: "Choose friends", disabled: !e.mine, onPress: async () => {
    pick.set({ busy: true }); msg.textContent = "Loading your friends…";
    try {
      // friends lists answer with empty names since 2026-12: the names come from their own lookup
      const ids = await read(e, `https://friends.roblox.com/v1/users/${e.uid}/friends`, { private: true, fresh: !!mine, parse: (v) => (v as { data: { id: number }[] }).data.map((f) => f.id).filter((id) => Number.isSafeInteger(id) && id > 0) });
      await nameThem(ids);
      mine = ids.map(nameOf).sort(order);
      msg.textContent = "";
      const first = found.hidden;
      found.hidden = find.el.hidden = !mine.length;
      draw();
      if (first && mine.length) { void enter(find.el); void enter(found); }
      pick.set({ label: "Reload my friends" });
    } catch { if (!e.signal.aborted) msg.textContent = "Couldn't load your friends. Are you logged in to Roblox in this browser?"; }
    pick.set({ busy: false });
  } });
  pick.el.id = "ac-choose";
  function sync(): void {
    const now = watched(e.data().friends, e.data().pins, usePins());
    head.textContent = `Watched friends (${now.length} of ${MAX_FRIENDS})`;
    put(now); all.refresh();
    void nameThem(now.filter((id) => !e.data().names[id]));
  }
  sync();
  return { el: h("section", { id: "ac-friends" }, head, box, h("div", { class: "ac-top" }, pick.el, h("div", { class: "grow" }, find.el)), e.mine ? null : h("p", { class: "muted small" }, "Log in to Roblox as this account to choose from its friends list."), msg, found), sync };
}

function items(e: Env): Panel {
  const head = h("h2", null), box = h("div", { class: "rows" });
  const put = rows<Watch>(box, keyOf, (w) => {
    let saved = w.target;
    const text = () => (saved === null ? "" : String(saved));
    const field = textField({ label: `Target price for ${w.name}`, hideLabel: true, size: "s", placeholder: "any drop", value: text(), maxLength: 12, onInput: () => { field.set({ error: null }); draw(); }, onSubmit: () => void save() });
    field.input.setAttribute("inputmode", "numeric");
    const go = button({ label: "Save", size: "s", disabled: true, onPress: () => void save() });
    go.el.classList.add("ac-save");
    const draw = () => go.set({ disabled: field.input.value.trim() === text() });
    async function save(): Promise<void> {
      let v: number | null;
      try { v = targetOf(field.input.value); } catch (x) { field.set({ error: (x as Error).message }); return; }
      if (await act(() => S.setTarget(e.uid, w, v), v === null ? "Alerts at any drop" : `Alerts at R$ ${number(v)} or less`)) { saved = v; field.set({ value: text() }); draw(); }
    }
    return {
      el: h("div", { class: "ac-it", "data-id": w.id }, mask(h("p", null, link(itemUrl(w), w.name)), "roxtra"), h("div", { class: "price" }, h("span", { class: "muted small" }, "at or below R$"), field.el, go.el), button({ label: "Remove", kind: "quiet", size: "s", onPress: () => void drop(e, w.name, () => S.dropItem(e.uid, w)) }).el),
      // saved from another tab: a price being typed here stays
      sync(now) { const typing = field.input.value.trim() !== text(); saved = now.target; if (!typing) field.set({ value: text() }); draw(); },
    };
  }, () => emptyState({ title: "No items yet", text: "Open an item page and press Watch this item. Alerts need \"Item price and stock alerts\" in the ROXTRA settings." }));
  const sync = () => { const now = e.data().items; head.textContent = `Watched items (${now.length} of ${MAX_ITEMS})`; put(now); };
  sync();
  return { el: h("section", { id: "ac-items" }, head, h("p", { class: "muted" }, "Leave the target empty to be told about any price drop. A target only alerts at or below that price."), box), sync };
}

function creators(e: Env): Panel {
  let type: CreatorType = "User";
  const head = h("h2", null), box = h("div", { class: "rows" }), note = h("p", { class: "muted small" });
  const put = rows<Creator>(box, (c) => `${keyOf(c)}:${c.name}`, (c) => {
    const group = c.type === "Group";
    return { el: h("div", { class: "ac-cr", "data-id": c.id }, mask(h("p", null, link(`https://www.roblox.com/${group ? `communities/${c.id}` : `users/${c.id}/profile`}`, c.name || `${group ? "Community" : "User"} ${c.id}`), h("span", { class: "muted small" }, ` ${group ? "Community" : "User"} ID ${c.id}`)), "roxtra"),
      button({ label: "Remove", kind: "quiet", size: "s", onPress: () => void drop(e, c.name || "this creator", () => S.dropCreator(e.uid, c)) }).el) };
  }, () => emptyState({ title: "No creators yet", text: "Add a player or community to be told about their new items." }));
  const input = textField({ label: "Creator to watch", hideLabel: true, placeholder: "Profile or community link, or an ID", maxLength: 200, onInput: () => input.set({ error: null }), onSubmit: () => void add() });
  input.input.id = "ac-cr-in";
  const kind = select({ label: "What a bare ID is", hideLabel: true, value: type, choices: [{ value: "User", label: "User ID" }, { value: "Group", label: "Community ID" }], onChange: (v) => { type = v === "Group" ? "Group" : "User"; } });
  kind.el.id = "ac-cr-type";
  const go = button({ label: "Watch creator", onPress: () => void add() });
  go.el.id = "ac-cr-add";
  async function add(): Promise<void> {
    const at = parseCreator(input.input.value, type);
    if (!at) { input.set({ error: "Paste a roblox.com profile or community link, or type an ID." }); return; }
    go.set({ busy: true });
    // saved first, for the account on screen now: the name may take seconds, or never come (see sync)
    asked.delete(keyOf(at));
    try { await S.watchCreator(e.uid, { ...at, name: "", added: Date.now() }); input.set({ value: "", error: null }); toast({ text: "Watching", kind: "good" }); }
    catch (x) { input.set({ error: x instanceof Refused ? x.message : "Couldn't save. Nothing was changed." }); }
    go.set({ busy: false });
  }
  const asked = new Set<string>();
  const nameIt = async (c: Creator): Promise<void> => {
    const name = await (c.type === "User" ? person(e, c.id).then((p) => p?.name) : read(e, `https://groups.roblox.com/v1/groups/${c.id}`, { parse: (v) => { const n = (v as { name?: unknown }).name; return typeof n === "string" ? n : ""; } }));
    if (name) await S.nameCreator(e.uid, c, name);
  };
  const sync = () => {
    const now = e.data().creators;
    head.textContent = `Watched creators (${now.length} of ${MAX_CREATORS})`;
    for (const c of now) if (!c.name && !asked.has(keyOf(c))) { asked.add(keyOf(c)); void again(e, "activity", () => nameIt(c)); }
    note.textContent = setting("notify.items") && setting("notify.newReleases") ? "Checked every 10 minutes with one public Marketplace search per creator. The first check only notes what they already have." : "These alerts are off. Turn on \"Item price and stock alerts\" and \"New items from creators\" in the ROXTRA settings.";
    put(now);
  };
  sync();
  return { el: h("section", { id: "ac-creators" }, head, box, h("div", { class: "ac-top" }, h("div", { class: "grow" }, input.el), kind.el, go.el), note), sync };
}
export const PANELS = { log, friends, items, creators, alerts };
