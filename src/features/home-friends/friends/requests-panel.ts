// All friend requests in a panel at the side: search, sort, and filter by what is known about the people. Reads only: it answers no request.
import { h, watchSettings, type Ctx } from "../../../core";
import { back } from "../../../core/again";
import { dateTime } from "../../../core/format";
import { button, iconButton, mask, tip, type Dialog } from "../../../ui";
import { badge, chip, emptyState, failed, noMatch, skeleton } from "../../../ui/flow.shared";
import { select } from "../../../ui/float.shared";
import { checkbox, searchField } from "../../../ui/forms.shared";
import { iMore, iPeople } from "../../../ui/icons";
import { list } from "../../../ui/list.shared";
import { openDialog } from "../../../ui/window.shared";
import { people, type Person } from "../data/api.shared";
import { EMPTY_CATS } from "../data/cats";
import { factsOf, loadCache, lookUp } from "../data/facts.shared";
import { onSaved, readCats } from "../data/saved.shared";
import { computeTags, TAG_KINDS, type Cache, type Tag, type TagKind } from "../data/tagrules.shared";
import { CARD, cardId } from "./cards";
import { anew, inbox, moreRequests, MOST, recheck } from "./inbox.shared";
import { countTags, filterByTag, filterRequests, priorityRank, requestSentText, sortRequests, type FriendRequest, type RequestSort } from "./requests-model";

const SORTS = [["newest", "Newest first"], ["oldest", "Oldest first"], ["name", "Name: A to Z"], ["mutual", "Most mutual friends"], ["priority", "Notable first"]] as const;
const CSS = `.top{display:grid;gap:12px;margin-bottom:12px}.line{display:flex;flex-wrap:wrap;align-items:center;gap:4px 16px}.chips{display:flex;flex-wrap:wrap;gap:6px}
.who{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px;height:100%;box-shadow:inset 0 -1px var(--rx-line)}.who>div{display:grid;gap:2px;min-width:0}.who>div>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.who .un{display:flex;white-space:pre}.un>span:first-child{overflow:hidden;text-overflow:ellipsis}.un>span:last-child{flex:none}
.who a{color:var(--rx-text-strong);font-weight:600;text-decoration:none}.who a:hover{text-decoration:underline}.tags{display:flex;gap:4px;height:20px}`;

/** `look`: these people may have been answered. */
export type Panel = Dialog & { look(who: Iterable<number>): void };
export function openRequests(ctx: Ctx, me: number): Panel {
  const life = new AbortController(), stop = () => life.abort(), over = (run: () => void) => life.signal.addEventListener("abort", run, { once: true });
  const read = () => Object.fromEntries([...TAG_KINDS.map((t) => [t.kind, ctx.get(t.setting)]), ["custom", ctx.get("tags.custom")]]) as Record<TagKind, boolean>;
  let on = read();
  let cache: Cache = {}, cats = EMPTY_CATS, sort: RequestSort = "newest", tag = "all", query = "", mutual = false, hideBanned = false, noTags = false, noBans = false, loading = true, broken: unknown = null;
  const names = new Map<number, Person>(), named = new Set<number>(), checked = new Set<number>(); // checked: asked when their account was made. Roblox may have left them out all the same

  // ── what is known ──
  const rows = (): FriendRequest[] => inbox().all.filter((r) => r.name || named.has(r.id)).map((r) => { const p = names.get(r.id); const banned = r.banned || factsOf(cache, r.id).banned === true; return p ? { ...r, name: p.name, displayName: p.displayName, verified: r.verified || p.verified, banned } : { ...r, banned }; }); // new objects: the list looks at a row again only then
  const kept = new Map<number, { of: string; tags: Tag[] }>(); // every step of eight people draws all of them, up to 1,000
  const tagsOf = (r: FriendRequest): Tag[] => {
    const e = cache[r.id], of = [e?.a, e?.g, e?.u, e?.b, e?.c, r.verified, r.banned, r.mutual.length].join(); // a lookup writes into the entry
    let k = kept.get(r.id);
    if (k?.of !== of) kept.set(r.id, k = { of, tags: computeTags({ ...factsOf(cache, r.id), ...(r.verified ? { verified: true } : {}), ...(r.banned ? { banned: true } : {}), mutual: r.mutual.length }, { now: Date.now(), on, cats }) });
    return k!.tags;
  };
  // who still misses an answer we want
  const unsure = (r: FriendRequest) => !r.banned && factsOf(cache, r.id).banned === undefined, noRole = (r: FriendRequest) => (on.staff || on.star) && factsOf(cache, r.id).staffRole === undefined, noAge = (r: FriendRequest) => (on.new || on.veteran) && factsOf(cache, r.id).created === undefined;
  const open = (key: string) => key === "banned" ? unsure : key === "staff" || key === "star" ? noRole : key === "new" || key === "veteran" ? noAge : () => false;
  let looking = 0, checking = false; // checking: the list is empty and says so
  /** Everybody's age, 100 people per request. `roles`: staff and stars too, which the filter or the order may go by. */
  const lookAll = async (roles = tag === "staff" || tag === "star" || sort === "priority") => {
    const ids = inbox().all.filter((r) => noAge(r) && !checked.has(r.id) || roles && noRole(r)).map((r) => r.id);
    if (!ids.length) return;
    looking++;
    const got = await lookUp({ signal: life.signal }, ids, { groups: roles && (on.staff || on.star), account: on.new || on.veteran ? "many" : null }, draw).catch(() => ({ failed: true }));
    looking--;
    if (life.signal.aborted) return;
    if (!got.failed) for (const i of ids) checked.add(i);
    noTags = got.failed;
    draw();
  };
  /** Roblox's list does not say who is banned, staff or a star. That is one request per person and question: only for the rows on screen, eight at a time. Failed ones get one more round. */
  const seen = new Map<number, HTMLElement>(), tried = new Set<number>();
  let asking: Promise<void> | null = null, second = false, whole = false; // whole: "Check everyone" was pressed. Their roles are lookAll's
  const lookSeen = () => asking ??= (async () => {
    await null; // a row is put in its place right after it is made
    while (!life.signal.aborted) {
      const bans = on.banned || hideBanned, ids = inbox().all.filter((r) => (whole || seen.get(r.id)?.isConnected) && !tried.has(r.id) && (bans && unsure(r) || !whole && noRole(r))).slice(0, 8).map((r) => r.id);
      if (!ids.length) break;
      for (const i of ids) tried.add(i);
      const { failed } = await lookUp({ signal: life.signal }, ids, { groups: !whole && (on.staff || on.star), account: bans ? "one" : null }, draw).catch(() => ({ failed: true }));
      if (failed && whole) { whole = false; noBans = true; draw(); } // the button is still there
      if (failed && !second && !life.signal.aborted) { second = true; over(ctx.after(20_000, () => { tried.clear(); void lookSeen(); })); }
    }
    asking = null; whole = false;
    if (checking) draw();
  })();

  // ── the panel ──
  const chips = h("div", { class: "chips", role: "group", "aria-label": "Tags" }), info = h("p", { class: "muted small", role: "status" }), all = h("div");
  const every = button({ label: "Check everyone", kind: "quiet", size: "s", onPress: () => { every.set({ busy: true }); noTags = noBans = false; checked.clear(); tried.clear(); whole = true; void Promise.all([lookAll(true), lookSeen()]).finally(() => every.set({ busy: false })); } });
  const retry = button({ label: "Try again", kind: "quiet", size: "s", onPress: () => void load() });
  const search = searchField({ label: "Search requests", onSearch: (q) => { query = q; draw(); } }), withFriends = checkbox({ label: "Has mutual friends", onChange: (v) => { mutual = v; draw(); } }), noBanned = checkbox({ label: "Hide banned", onChange: (v) => { hideBanned = v; tried.clear(); draw(); void lookSeen(); } });
  const wipe = () => { search.set({ value: "" }); withFriends.set({ checked: false }); noBanned.set({ checked: false }); query = ""; mutual = hideBanned = false; tag = "all"; draw(); search.input.focus(); };
  const top = h("div", { class: "top" }, search.el,
    h("div", { class: "line" }, withFriends.el, noBanned.el,
      select<RequestSort>({ label: "Sort", hideLabel: true, value: sort, choices: SORTS.map(([value, label]) => ({ value, label })), onChange: (v) => { sort = v; void lookAll(); draw(); } }).el),
    chips, h("div", { class: "line" }, info, retry.el, every.el));
  const d = openDialog({ title: "All requests", at: "side", body: [top, all], css: CSS, onClose: stop });

  /** One row stays the same element while it is there: tags arrive later, and the Organize box may be open on its button. */
  const paint = new WeakMap<Element, (r: FriendRequest) => void>();
  const row = (first: FriendRequest): HTMLElement => {
    let name = "", sig = "";
    const went = () => { opened = [first.id, ...opened]; };
    const link = h("a", { href: `https://www.roblox.com/users/${first.id}/profile`, target: "_blank", rel: "noopener", onclick: went, onauxclick: went }), under = mask(h("p", { class: "muted small un" }), "friends"), marks = h("div", { class: "tags" });
    const more = iconButton({ icon: iMore, label: "Organize", size: "s", onPress: () => import("./organize").then((m) => m.openOrganize(ctx, more.el, { me, id: first.id, name, friend: false })) });
    const el = h("div", { class: "who" }, h("div", null, mask(link, "friends"), under, marks), more.el);
    const draw = (r: FriendRequest) => {
      const tags = tagsOf(r).filter((t) => t.kind !== "mutual"), now = JSON.stringify([r, tags, on.custom, on.mutual]);
      if (now === sig) return;
      sig = now; more.el.hidden = !on.custom; link.textContent = name = r.displayName || r.name || `User ${r.id}`;
      // a long name gives way, never the date
      under.replaceChildren(h("span", null, r.name && `@${r.name}`), h("span", null, `${r.name && " · "}${on.mutual && r.mutual.length ? `${r.mutual.length} mutual · ` : ""}${requestSentText(r.sentAt, Date.now()) || "Date unknown"}`));
      tip(under, "friends", [r.sentAt ? dateTime(r.sentAt) : "", on.mutual ? r.mutual.join(", ") : ""].filter(Boolean).join("\n"));
      marks.replaceChildren(...tags.map((t) => { const b = badge(t.label, t.kind === "banned" ? { tone: "bad" } : { color: t.color }); if (t.kind === "custom") return mask(tip(b, "friends", t.tooltip), "friends"); b.title = t.tooltip; return b; }));
    };
    paint.set(el, draw); draw(first); seen.set(first.id, el); void lookSeen();
    return el;
  };
  const shownList = list<FriendRequest>({ label: "Friend requests", items: [], key: (r) => String(r.id), row, update: (el, r) => paint.get(el)?.(r), rowHeight: 76, scroller: d.body, signal: life.signal });

  let drawn = "", nobody = "", pills = new Map<string, ReturnType<typeof chip>>();
  function draw(): void {
    if (life.signal.aborted) return;
    const people = rows(), unknown = people.filter(unsure).length, base = filterRequests(people, { query, minMutual: mutual ? 1 : 0, hideBanned }), index = new Map(people.map((r) => [r.id, tagsOf(r).map((t) => t.key)])), count = countTags(base, index);
    const kinds: { key: string; label: string; n: number | undefined }[] = [{ key: "all", label: "All", n: base.length }, ...TAG_KINDS.filter((t) => t.kind !== "mutual" && on[t.kind] && (count[t.kind] || tag === t.kind || t.kind === "staff" || t.kind === "star")).map((t) => ({ key: t.kind, label: t.label, n: count[t.kind] ?? (people.some(open(t.kind)) ? undefined : 0) })), // nobody found yet is not 0
      ...(on.custom ? cats.defs.map((c) => ({ key: `cat:${c.id}`, label: c.name, n: count[`cat:${c.id}`] ?? 0 })) : [])];
    if (!kinds.some((k) => k.key === tag)) tag = "all";
    const sig = JSON.stringify(kinds.map((k) => [k.key, k.label, k.n === undefined]));
    if (sig !== drawn) {
      drawn = sig;
      pills = new Map(kinds.map((k) => [k.key, chip({ label: k.label, ...(k.n === undefined ? {} : { count: k.n }), pressed: k.key === tag, onPress: () => { tag = k.key; void lookAll(); draw(); } })]));
      for (const [key, p] of pills) if (key.startsWith("cat:")) mask(p.el, "friends");
      chips.replaceChildren(...[...pills.values()].map((p) => p.el));
    } else for (const k of kinds) pills.get(k.key)?.set({ ...(k.n === undefined ? {} : { count: k.n }), pressed: k.key === tag });

    const shown = sortRequests(filterByTag(base, index, tag), sort, (id) => priorityRank(index.get(id))), known = people.filter((r) => !noRole(r) && !noAge(r)).length;
    const left = !loading && known < people.length, bans = (on.banned || hideBanned) && !loading && unknown > 0;
    info.textContent = [loading ? `Loading ${people.length}…` : `${shown.length} of ${people.length}`, inbox().full && `Only the newest ${MOST} are listed`, left && `Checked ${known} of ${people.length} for tags`, bans && `Checked ${people.length - unknown} of ${people.length} for bans`, left && (noTags || people.some((r) => noAge(r) && checked.has(r.id))) && "Couldn't load some tags", bans && noBans && "Couldn't check some people for bans", broken && people.length && "Roblox stopped answering, so the list is not complete"].filter(Boolean).join(". ");
    every.el.hidden = !left && !bans; retry.el.hidden = !broken || !people.length;
    // a filter that hides everybody, or nobody there at all
    const empty = !shown.length && !loading, some = base.some(open(tag));
    checking = empty && some && (tag === "banned" ? !!asking : looking > 0);
    const lost = broken && !people.length, was = nobody;
    nobody = lost || !empty ? "" : !people.length ? "No friend requests" : checking ? "Checking…" : some ? "Nobody found yet" : mutual || hideBanned || tag !== "all" ? "filters" : "search";
    if (lost) all.replaceChildren(failed("Couldn't load your friend requests.", broken, () => void load()));
    else if (nobody && nobody !== was) all.replaceChildren(nobody === "filters" ? noMatch(wipe) : nobody === "search" ? noMatch() : emptyState({ icon: iPeople, title: nobody, ...(some && !checking ? { action: button({ label: "Clear filters", size: "s", onPress: wipe }).el } : {}) }));
    else if (shown.length && !shownList.el.isConnected) all.replaceChildren(shownList.el);
    shownList.items(shown);
  }

  /** Roblox often sends no names. A row waits for the answer about its name, so nobody is "User 201" for a moment first. */
  const asked = new Set<number>();
  /** Done after the first try: names that come later are drawn then. */
  const nameAll = async (): Promise<void> => {
    const blank = inbox().all.filter((r) => !r.name && !asked.has(r.id)).map((r) => r.id);
    for (const i of blank) asked.add(i);
    if (blank.length) await new Promise<void>((first) => void ctx.again(async () => {
      if (life.signal.aborted) return first();
      try { for (const [id, p] of await people(life, blank)) names.set(id, p); } finally { first(); }
      if (named.has(blank[0]!)) draw();
    }));
    for (const i of blank) named.add(i);
  };
  let looks = Promise.resolve(); // one after the other: nobody is asked about again while the answer is on its way
  const came = async () => { await nameAll(); looks = looks.then(() => lookAll()); draw(); };
  const load = async () => {
    loading = true; broken = null;
    if (!rows().length) all.replaceChildren(skeleton("box", { height: 60, count: 5 }));
    draw();
    // with the page's life: the dates under the cards use the same answer, also when this window closes first
    try { await came(); for (let i = inbox(); !i.complete && !i.full && !life.signal.aborted; ) { i = await moreRequests(ctx); await came(); } } catch (e) { broken = e; }
    if (life.signal.aborted) return;
    loading = false; draw(); look([]);
  };

  // ── answered meanwhile ──
  const due = new Map<number, number>(); // who may have been answered, and since when we think so
  let opened: number[] = [], waiting = false, last = 0; // opened: whose profile was opened from here, the last one first
  /** Reads their page of the list again, one page every five seconds at most. Not at once: Roblox saves the answer first, and a turned page sends 18 cards away. The rows stand until its list is here. */
  const look = (who: Iterable<number>): void => {
    for (const i of who) due.set(i, Date.now());
    if (waiting || loading || !due.size || life.signal.aborted) return;
    waiting = true;
    ctx.after(Math.max(1500, last + 5000 - Date.now()), () => {
      let done = false;
      void ctx.again(async () => {
        if (life.signal.aborted) return;
        const sure = Date.now() - 1000, now = [...due.keys()], left = await recheck(life, now);
        for (const i of now) if (!left.includes(i) && due.get(i)! <= sure) due.delete(i); // answered a moment before, or while the list was on its way: asked about once more
        done = true; draw(); void came();
      }).finally(() => { waiting = false; last = Date.now(); if (done) look([]); else due.clear(); }); // no list: the next reason starts anew
    });
  };
  // back on this page: the profiles opened from here, the cards on the page, and the newest hundred. An empty list has nobody to look for: its first page again.
  // After a lost answer the rest is loaded first, also when the dates under the cards have filled the list meanwhile
  back(() => {
    const newest = inbox().all[0];
    if (!loading && (broken || !newest)) { if (!newest) anew(); void load(); }
    if (newest) look([...opened, ...[...document.querySelectorAll(CARD)].map(cardId), newest.id]); // waits for that load
    return true;
  }, life.signal, 5_000);

  // ── start ──
  anew(); // some may have been answered since the last look
  all.append(skeleton("box", { height: 60, count: 5 }));
  void (async () => {
    [cache, cats] = await Promise.all([loadCache(), readCats(me).catch(() => EMPTY_CATS)]);
    if (life.signal.aborted) return;
    onSaved({ undo: over }, me, { cats(c) { cats = c; kept.clear(); draw(); } });
    await load();
  })().catch(() => {});
  over(watchSettings((changed) => { if (![...TAG_KINDS.map((t) => t.setting), "tags.custom"].some(changed)) return; on = read(); kept.clear(); checked.clear(); tried.clear(); draw(); if (!loading) void lookAll(); void lookSeen(); }));
  ctx.signal.addEventListener("abort", d.close, { signal: life.signal });
  return { ...d, look };
}
