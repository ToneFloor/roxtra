// All friend requests in a panel at the side: search, sort, and filter by what is known about the people. Reads only: it answers no request.
import { h, watchSettings, type Ctx } from "../../../core";
import { dateTime } from "../../../core/format";
import { button, iconButton, mask, tip, type Dialog } from "../../../ui";
import { badge, chip, emptyState, failed, skeleton } from "../../../ui/flow.shared";
import { select } from "../../../ui/float.shared";
import { checkbox, searchField } from "../../../ui/forms.shared";
import { iFolder, iPeople } from "../../../ui/icons";
import { list } from "../../../ui/list.shared";
import { openDialog } from "../../../ui/window.shared";
import { people, type Person } from "../data/api.shared";
import { EMPTY_CATS } from "../data/cats";
import { factsOf, loadCache, lookUp } from "../data/facts.shared";
import { onSaved, readCats } from "../data/saved.shared";
import { computeTags, TAG_KINDS, type Cache, type Tag, type TagKind } from "../data/tagrules.shared";
import { again, inbox, moreRequests, MOST } from "./inbox.shared";
import { countTags, filterByTag, filterRequests, priorityRank, requestSentText, sortRequests, type FriendRequest, type RequestSort } from "./requests-model";

const SORTS = [["newest", "Newest first"], ["oldest", "Oldest first"], ["name", "Name: A to Z"], ["mutual", "Most mutual friends"], ["priority", "Notable first"]] as const;
const CSS = `.top{display:grid;gap:12px;margin-bottom:12px}.line{display:flex;flex-wrap:wrap;align-items:center;gap:4px 16px}.chips{display:flex;flex-wrap:wrap;gap:6px}
.who{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px;height:100%;box-shadow:inset 0 -1px var(--rx-line)}.who>div{display:grid;gap:2px;min-width:0}.who>div>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.who .un{display:flex;white-space:pre}.un>span:first-child{overflow:hidden;text-overflow:ellipsis}.un>span:last-child{flex:none}
.who a{color:var(--rx-text-strong);font-weight:600;text-decoration:none}.who a:hover{text-decoration:underline}.tags{display:flex;gap:4px;height:20px}`;

export function openRequests(ctx: Ctx, me: number): Dialog {
  const life = new AbortController(), stop = () => life.abort(), over = (run: () => void) => life.signal.addEventListener("abort", run, { once: true });
  const read = () => Object.fromEntries([...TAG_KINDS.map((t) => [t.kind, ctx.get(t.setting)]), ["custom", ctx.get("tags.custom")]]) as Record<TagKind, boolean>;
  let on = read();
  let cache: Cache = {}, cats = EMPTY_CATS, sort: RequestSort = "newest", tag = "all", query = "", mutual = false, hideBanned = false, noTags = false, noBans = false, loading = true, broken: unknown = null;
  const names = new Map<number, Person>(), named = new Set<number>(), checked = new Set<number>(); // checked: asked when their account was made

  // ── what is known ──
  const rows = (): FriendRequest[] => inbox().all.filter((r) => r.name || named.has(r.id)).map((r) => { const p = names.get(r.id); const banned = r.banned || factsOf(cache, r.id).banned === true; return p ? { ...r, name: p.name, displayName: p.displayName, verified: r.verified || p.verified, banned } : { ...r, banned }; }); // new objects: the list looks at a row again only then
  const tagsOf = (r: FriendRequest): Tag[] => computeTags({ ...factsOf(cache, r.id), ...(r.verified ? { verified: true } : {}), ...(r.banned ? { banned: true } : {}), mutual: r.mutual.length }, { now: Date.now(), on, cats });
  // who still misses an answer we want
  const unsure = (r: FriendRequest) => !r.banned && factsOf(cache, r.id).banned === undefined, noRole = (r: FriendRequest) => (on.staff || on.star) && factsOf(cache, r.id).staffRole === undefined, noAge = (r: FriendRequest) => (on.new || on.veteran) && !checked.has(r.id);
  let looking = 0, checking = false; // checking: the list is empty and says so
  /** Everybody's age, 100 people per request. `roles`: staff and stars too, one request per person, or with `everyone` both member lists when that is cheaper. */
  const lookAll = async (roles = false, everyone = false) => {
    const ids = inbox().all.filter((r) => noAge(r) || roles && noRole(r)).map((r) => r.id);
    if (!ids.length) return;
    looking++;
    const got = await lookUp({ signal: life.signal }, ids, { groups: roles && (on.staff || on.star), everyone, account: on.new || on.veteran ? "many" : null }, draw).catch(() => ({ failed: true }));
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
  const every = button({ label: "Check everyone", kind: "quiet", size: "s", onPress: () => { every.set({ busy: true }); noTags = noBans = false; tried.clear(); whole = true; void Promise.all([lookAll(true, true), lookSeen()]).finally(() => every.set({ busy: false })); } });
  const retry = button({ label: "Try again", kind: "quiet", size: "s", onPress: () => void load() });
  const top = h("div", { class: "top" }, searchField({ label: "Search requests", onSearch: (q) => { query = q; draw(); } }).el,
    h("div", { class: "line" }, checkbox({ label: "Has mutual friends", onChange: (v) => { mutual = v; draw(); } }).el, checkbox({ label: "Hide banned", onChange: (v) => { hideBanned = v; tried.clear(); draw(); void lookSeen(); } }).el,
      select<RequestSort>({ label: "Sort", hideLabel: true, size: "s", value: sort, choices: SORTS.map(([value, label]) => ({ value, label })), onChange: (v) => { sort = v; if (v === "priority") void lookAll(true); draw(); } }).el),
    chips, h("div", { class: "line" }, info, retry.el, every.el));
  const d = openDialog({ title: "All requests", at: "side", body: [top, all], css: CSS, onClose: stop });

  /** One row stays the same element while it is there: tags arrive later, and the Organize box may be open on its button. */
  const paint = new WeakMap<Element, (r: FriendRequest) => void>();
  const row = (first: FriendRequest): HTMLElement => {
    let name = "", sig = "";
    const link = h("a", { href: `https://www.roblox.com/users/${first.id}/profile`, target: "_blank", rel: "noopener" }), under = mask(h("p", { class: "muted small un" }), "friends"), marks = h("div", { class: "tags" });
    const more = iconButton({ icon: iFolder, label: "Organize", size: "s", onPress: () => import("./organize").then((m) => m.openOrganize(ctx, more.el, { me, id: first.id, name, friend: false })) });
    const el = h("div", { class: "who" }, h("div", null, mask(link, "friends"), under, marks), more.el);
    const draw = (r: FriendRequest) => {
      const tags = tagsOf(r).filter((t) => t.kind !== "mutual"), now = JSON.stringify([r, tags, on.custom]);
      if (now === sig) return;
      sig = now; more.el.hidden = !on.custom; link.textContent = name = r.displayName || r.name || `User ${r.id}`;
      // a long name gives way, never the date
      under.replaceChildren(h("span", null, r.name && `@${r.name}`), h("span", null, `${r.name && " · "}${r.mutual.length ? `${r.mutual.length} mutual · ` : ""}${requestSentText(r.sentAt, Date.now()) || "Date unknown"}`));
      tip(under, "friends", [r.sentAt ? dateTime(r.sentAt) : "", r.mutual.join(", ")].filter(Boolean).join("\n"));
      marks.replaceChildren(...tags.map((t) => { const b = badge(t.label, t.kind === "banned" ? { tone: "bad" } : { color: t.color }); if (t.kind === "custom") return mask(tip(b, "friends", t.tooltip), "friends"); b.title = t.tooltip; return b; }));
    };
    paint.set(el, draw); draw(first); seen.set(first.id, el); void lookSeen();
    return el;
  };
  const shownList = list<FriendRequest>({ label: "Friend requests", items: [], key: (r) => String(r.id), row, update: (el, r) => paint.get(el)?.(r), rowHeight: 76, scroller: d.body, signal: life.signal });

  let drawn = "", pills = new Map<string, ReturnType<typeof chip>>();
  function draw(): void {
    if (life.signal.aborted) return;
    const people = rows(), unknown = people.filter(unsure).length, base = filterRequests(people, { query, minMutual: mutual ? 1 : 0, hideBanned }), index = new Map(people.map((r) => [r.id, tagsOf(r).map((t) => t.key)])), count = countTags(base, index);
    const kinds: { key: string; label: string; n: number | undefined }[] = [{ key: "all", label: "All", n: base.length }, ...TAG_KINDS.filter((t) => t.kind !== "mutual" && on[t.kind] && (count[t.kind] || tag === t.kind || t.kind === "staff" || t.kind === "star")).map((t) => ({ key: t.kind, label: t.label, n: t.kind === "banned" ? unknown ? undefined : count.banned ?? 0 : (t.kind === "staff" || t.kind === "star") && people.some(noRole) && !count[t.kind] ? undefined : count[t.kind] ?? 0 })), // nobody found yet is not 0
      ...(on.custom ? cats.defs.map((c) => ({ key: `cat:${c.id}`, label: c.name, n: count[`cat:${c.id}`] ?? 0 })) : [])];
    if (!kinds.some((k) => k.key === tag)) tag = "all";
    const sig = JSON.stringify(kinds.map((k) => [k.key, k.label, k.n === undefined]));
    if (sig !== drawn) {
      drawn = sig;
      pills = new Map(kinds.map((k) => [k.key, chip({ label: k.label, ...(k.n === undefined ? {} : { count: k.n }), pressed: k.key === tag, onPress: () => { tag = k.key; if (tag === "staff" || tag === "star") void lookAll(true, true); draw(); } })]));
      for (const [key, p] of pills) if (key.startsWith("cat:")) mask(p.el, "friends");
      chips.replaceChildren(...[...pills.values()].map((p) => p.el));
    } else for (const k of kinds) pills.get(k.key)?.set({ ...(k.n === undefined ? {} : { count: k.n }), pressed: k.key === tag });

    const shown = sortRequests(filterByTag(base, index, tag), sort, (id) => priorityRank(index.get(id))), known = people.filter((r) => !noRole(r) && !noAge(r)).length;
    const left = !loading && known < people.length, bans = (on.banned || hideBanned) && !loading && unknown > 0;
    info.textContent = [loading ? `Loading ${people.length}…` : `${shown.length} of ${people.length}`, inbox().full && `Only the newest ${MOST} are listed`, left && `Checked ${known} of ${people.length} for tags`, bans && `Checked ${people.length - unknown} of ${people.length} for bans`, left && noTags && "Couldn't load some tags", bans && noBans && "Couldn't check some people for bans", broken && people.length && "Roblox stopped answering, so the list is not complete"].filter(Boolean).join(". ");
    every.el.hidden = !left && !bans; retry.el.hidden = !broken || !people.length;
    // a filter that hides everybody, or nobody there at all
    const empty = !shown.length && !loading, open = tag === "banned" ? unsure : tag === "staff" || tag === "star" ? noRole : tag === "new" || tag === "veteran" ? noAge : null, some = !!open && base.some(open);
    checking = empty && some && (tag === "banned" ? !!asking : looking > 0);
    if (broken && !people.length) all.replaceChildren(failed("Couldn't load your friend requests.", broken, () => void load()));
    else if (empty) all.replaceChildren(emptyState({ icon: iPeople, title: !people.length ? "No friend requests" : checking ? "Checking…" : some ? "Nobody found yet" : "Nobody matches" }));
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
  const load = async () => {
    loading = true; broken = null;
    if (!rows().length) all.replaceChildren(skeleton("box", { height: 60, count: 5 }));
    draw();
    // with the page's life: the dates under the cards use the same answer, also when this window closes first
    try { await nameAll(); draw(); for (let i = inbox(); !i.complete && !i.full && !life.signal.aborted; ) { i = await moreRequests(ctx); await nameAll(); draw(); } } catch (e) { broken = e; }
    if (life.signal.aborted) return;
    loading = false; draw();
    await lookAll();
  };

  // ── start ──
  again(); // some may have been answered since the last look
  all.append(skeleton("box", { height: 60, count: 5 }));
  void (async () => {
    [cache, cats] = await Promise.all([loadCache(), readCats(me).catch(() => EMPTY_CATS)]);
    if (life.signal.aborted) return;
    onSaved({ undo: over }, me, { cats(c) { cats = c; draw(); } });
    await load();
  })().catch(() => {});
  over(watchSettings((changed) => { if (![...TAG_KINDS.map((t) => t.setting), "tags.custom"].some(changed)) return; on = read(); checked.clear(); tried.clear(); draw(); if (!loading) void lookAll(); void lookSeen(); }));
  ctx.signal.addEventListener("abort", d.close, { signal: life.signal });
  return d;
}
