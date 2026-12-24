// The server list on a game page, in the place of Roblox's own. Loads when the Servers tab comes on screen. One user action is one request at
// most: sorting and filtering use what is loaded.
import { h, type Feature, type Start } from "../../../core";
import { button, enter, type Floating, iconButton, mount, oops } from "../../../ui";
import { chip, collapse, emptyState, failed as failure, noMatch, reorder, skeleton } from "../../../ui/flow.shared";
import { checkbox, textField } from "../../../ui/forms.shared";
import { openPopover, select } from "../../../ui/float.shared";
import { iFilter, iRefresh, iServer } from "../../../ui/icons";
import { unseen } from "../../../core/loaded";
import { viewer } from "../../../core/net";
import { arrange, CARD_CSS, LINE_CSS, line, plain, serverCard, type Card } from "./card";
import { heads } from "./heads";
import { filterServers, friendLabel, isFull, joinUrl, sortServers, type Srv } from "./model.shared";
import { listed, STALE_MS, type Kind } from "./plan";
import { filterCount, filtersOf, PREFS_KEY, readPrefs, SORTS } from "./prefs";
import { recentPart } from "./recent";
import type { RegionPart } from "./region";
import { goTo, serverStore } from "./store.shared";

export const feature: Feature = { on: "servers.enabled", pages: ["game"], when: { near: "#game-instances" } };

/** Cards added at a time: whole rows at 4, 3 or 2 a row. */
const PAGE = 24;
/** Friends' servers shown before "Show all". */
const FRIENDS = 8;
/** The height of a card, kept for one that is not drawn yet (there the browser adds the padding, 32). The region is a line more. */
const tall = (region: unknown) => region === null ? 220 : 264;
const LOST = "Couldn't load the servers";
/** A list this old is asked for again when the user comes back. */
const OLD = 300_000;
// .all: Roblox keeps 16 px free on both sides of its own server lists, at every width
const CSS = `${CARD_CSS}${LINE_CSS}
.all{display:grid;gap:16px;margin:0 0 16px;padding:0 16px}
.tools{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.tools>h2{flex:1}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:16px;position:relative}
.grid>.sv{content-visibility:auto}
.foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:4px 12px}
.part{display:grid;gap:8px}.head{display:flex;align-items:center;gap:8px}.head>h3{flex:1}`;

export const start: Start = async (ctx) => {
  const known = serverStore(ctx);
  if (!known) return;
  const store = known, { placeId } = store, uid = viewer(), signedIn = !!uid, regions = () => signedIn && ctx.get("servers.region");
  const p = readPrefs((() => { try { return localStorage.getItem(PREFS_KEY); } catch { return null; } })());
  const save = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* for this visit only */ } };
  let shown = PAGE, note = "", region: RegionPart | null | undefined = regions() ? undefined : null; // undefined: its file is not here yet. A card keeps the room of its line all the same, and never grows

  // ── the frame ──
  ctx.style("#game-instances:has(>#rx-servers) #rbx-public-running-games,#game-instances:has(>#rx-servers)>.section-content-off{display:none}");
  // Roblox fills its own part a second late, on a busy computer much later, and pushes ours down. Not forever: an error line may look like the loading line
  unseen(ctx, "#running-game-instances-container:is(:empty,:has(>.items-center))~#rx-servers", 5000);
  const root = h("div", { id: "rx-servers" }), ui = mount(root, { signal: ctx.signal, css: CSS });
  const status = h("div", { class: "muted small rx-msg", role: "status", style: { minHeight: "16px" } });
  const list = h("ul", { id: "rx-list", class: "grid", "aria-label": "Servers" }), none = h("div", { role: "status", hidden: true }), wait = skeleton("box", { count: 8, height: tall(region) });
  wait.classList.add("grid");
  const part = (id: string) => h("div", { id, class: "part", hidden: true });
  const friendBox = part("rx-friends-box"), recentBox = part("rx-recent-box"), privateBox = part("rx-priv-box"), regionBox = part("rx-region-box");

  // ── tools ──
  const kindOf = (): Kind => p.sort === "most" ? "Desc" : p.sort === "fewest" ? "Asc" : store.lists.Desc && !store.lists.Asc ? "Desc" : "Asc";
  const age = () => Date.now() - (store.lists[kindOf()]?.at ?? 0), stale = () => age() >= STALE_MS;
  const changed = () => { save(); shown = PAGE; draw(); };
  const sort = select({ label: "Sort", hideLabel: true, size: "s", value: p.sort, choices: SORTS.map(([value, label]) => ({ value, label })), onChange(v) {
    p.sort = v;
    const own = v === "fewest" || v === "most"; // these two are Roblox's own orders, the rest sorts what is loaded
    if (own && stale()) { save(); void load(true); } else changed();
  } });
  sort.el.id = "rx-sort";
  const only = chip({ label: "Friends only", pressed: p.friendsOnly, onPress() { p.friendsOnly = !p.friendsOnly; only.set({ pressed: p.friendsOnly }); changed(); } });
  only.el.id = "rx-friends-only"; only.el.hidden = true;
  let filterBox: Floating | null = null;
  const clear = () => { Object.assign(p, { hideFull: false, hideNearEmpty: false, hideLaggy: false, min: "", max: "" }); changed(); };
  const clearAll = () => { filterBox?.close(); p.friendsOnly = false; only.set({ pressed: false }); clear(); filters.el.focus({ preventScroll: true }); };
  const filters = button({ label: "Filter", icon: iFilter, size: "s", onPress() {
    const tick = (id: string, label: string, key: "hideFull" | "hideNearEmpty" | "hideLaggy") => { const c = checkbox({ label, checked: p[key], onChange(on) { p[key] = on; changed(); } }); c.el.id = id; return c; };
    const num = (id: string, label: string, key: "min" | "max") => { const t = textField({ label, type: "number", value: p[key], maxLength: 4, onInput(v) { p[key] = v.trim(); changed(); } }); t.input.id = id; t.el.style.width = "96px"; return t; };
    const healthy = ctx.get("servers.health"), ticks = [tick("rx-hide-full", "Hide full", "hideFull"), ...(healthy ? [tick("rx-hide-empty", "Hide near-empty", "hideNearEmpty"), tick("rx-hide-laggy", "Hide laggy", "hideLaggy")] : [])], nums = [num("rx-min", "Min players", "min"), num("rx-max", "Max players", "max")];
    const reset = button({ label: "Clear filters", kind: "quiet", size: "s", onPress() { clear(); for (const t of ticks) t.set({ checked: false }); for (const n of nums) n.set({ value: "" }); } });
    filterBox = openPopover(filters.el, { label: "Filters", body: h("div", { style: { display: "grid", gap: "8px" } }, ticks.map((t) => t.el), h("div", { style: { display: "flex", gap: "8px" } }, nums.map((n) => n.el)), reset.el) });
  } });
  filters.el.id = "rx-filters";
  const refresh = iconButton({ icon: iRefresh, label: "Refresh", kind: "normal", size: "s", onPress: () => reload() });
  refresh.el.id = "rx-refresh";
  const privates = button({ label: "Private servers", size: "s", pressed: false, onPress: () => togglePrivate() });
  privates.el.id = "rx-priv-btn";
  const more = button({ label: "Load more", size: "s", onPress: () => { if (view().length > shown) { shown += PAGE; draw(); } else void load(false); } });
  const why = h("span", { class: "muted small" }), foot = h("div", { class: "foot", hidden: true }, more.el, why); // the line that says it to everyone is 1,500 px further up
  more.el.id = "rx-more";
  ui.box.append(h("section", { class: "all", "aria-label": "Server browser" }, h("div", { class: "tools" }, h("h2", null, "Servers"), only.el, filters.el, sort.el, privates.el, refresh.el), status, regionBox, privateBox, friendBox, recentBox, wait, list, none, foot));
  ctx.undo(() => filterBox?.close());

  // ── what is shown ──
  const friends = () => ctx.get("servers.friends") ? store.friends ?? [] : [];
  const rules = () => filtersOf(p, ctx.get("servers.health"), friends());
  const source = () => listed(p.sort, store, !!rules().friendIds);
  const view = () => sortServers(filterServers(source(), rules()), p.sort);
  const join = (press: MouseEvent, id: string) => { goTo(ctx, store, id, press).catch(oops); };

  const cards = new Map<string, Card>();
  const picture = heads(ctx), seen = new WeakSet<Card>(); // cards that were almost on screen: only they ask for pictures
  const faces = (id: string, c: Card) => picture(store.tokens.get(id) ?? [], c);
  const offs = new Map<string, () => void>(); // a card that goes is not waited for any more
  function drawCards(rows: readonly Srv[]): void {
    const names = new Map(friends().map((f) => [f.id, f.friends.map((x) => x.name)])), healthy = ctx.get("servers.health"), fresh = new Set<Card>();
    void reorder(list, () => {
      const keep = new Set(rows.map((s) => s.id));
      for (const [id, c] of cards) if (!keep.has(id)) { cards.delete(id); offs.get(id)?.(); offs.delete(id); c.el.remove(); } // one that comes back is drawn anew: this one is still fading out
      let at = list.firstElementChild;
      for (const server of rows) {
        const d = { server, friends: names.get(server.id) ?? [], health: healthy, tokens: store.tokens.get(server.id) ?? [] };
        let c = cards.get(server.id);
        if (c) c.set(d); else { cards.set(server.id, c = serverCard(ctx, placeId, d, join, (s) => region ? region.cell(s) : region === null ? null : h("div", { style: { height: "32px" } }))); c.el.style.containIntrinsicSize = `auto ${tall(region) - 32}px`; fresh.add(c); }
        while (at?.hasAttribute("data-rx-leaving")) at = at.nextElementSibling;
        if (at === c.el) at = at.nextElementSibling; else list.insertBefore(c.el, at);
      }
    });
    for (const { id } of rows) { const c = cards.get(id)!; if (fresh.has(c)) offs.set(id, ctx.near(c.el, () => { seen.add(c); faces(id, c); })); else if (seen.has(c)) faces(id, c); }
  }
  const show = (box: HTMLElement, on: boolean) => { if (box.hidden === on) void collapse(box, on); };

  // friends who are not on a card below: two rows or so, the rest at a press. Not beside Roblox's own "Servers My Friends Are In": that names the same servers, and stays
  const THEIRS = "#rbx-friends-running-games";
  let drawn = false; // Roblox's list is there: it needs two lookups in a row, ours one. Until then our rows wait, 3 s at most
  const theirs = () => { const el = document.querySelector(THEIRS); return el ? el.checkVisibility() || !root.checkVisibility() : !drawn; }; // behind another tab both are hidden
  const friendList = h("ul", { id: "rx-friends", class: "lines" }), friendTitle = h("h3");
  let friendRows = new Map<string, HTMLElement>(); // a row stays as long as its server does, only its words change
  let friendKey = "", everyFriend = false;
  const restOfFriends = button({ label: "Show all", kind: "quiet", size: "s", onPress() { everyFriend = true; draw(); } });
  restOfFriends.el.style.justifySelf = "start";
  friendBox.append(friendTitle, friendList, restOfFriends.el);
  function drawFriends(rows: readonly Srv[]): void {
    const seen = new Set(rows.map((s) => s.id)), all = theirs() ? [] : friends().filter((f) => !seen.has(f.id)), away = everyFriend ? all : all.slice(0, FRIENDS), key = JSON.stringify([all.length, away]);
    if (friends().length === 0 === !only.el.hidden) { only.el.hidden = !friends().length; if (!only.el.hidden) void enter(only.el, { from: "scale" }); }
    if (key !== friendKey) {
      friendKey = key;
      if (away.length) {
        friendTitle.textContent = `Friends' servers (${all.length})`;
        friendRows = new Map(away.map((f) => {
          const title = friendLabel(f.friends.map((x) => x.name)), sub = `${f.playing} of ${f.max} players${f.ping === null ? "" : ` · ${Math.round(f.ping)} ms`}`, had = friendRows.get(f.id);
          if (had) { had.querySelector(".rx-fr")!.textContent = title; had.querySelector(".rx-count")!.textContent = sub; }
          return [f.id, had ?? line({ id: f.id, title, private: "friends", class: "rx-fr", sub, end: [joinButton(f.id, "Join")] })];
        }));
        arrange(friendList, [...friendRows.values()]);
      }
    }
    restOfFriends.el.hidden = away.length === all.length;
    show(friendBox, away.length > 0);
  }
  const joinButton = (id: string, label: string) => { const b = button({ label, size: "s", href: joinUrl(placeId, id), onPress: (e) => { if (plain(e)) join(e, id); } }).el; b.classList.add(label === "Join" ? "rx-join" : "rx-go"); return b; };

  const drawRecent = uid ? recentPart(ctx, store, uid, recentBox, (id) => joinButton(id, "Rejoin"), (text) => { note = text; draw(); }) : () => {};

  function draw(): void {
    const all = view(), rows = all.slice(0, shown), loaded = source().length, f = rules(), n = filterCount(f);
    filters.set({ label: n ? `Filter (${n})` : "Filter", pressed: n ? true : null });
    if (loaded || (tried && !store.busy && !owed)) wait.remove();
    drawCards(rows);
    if (tried || Object.keys(store.lists).length) drawFriends(rows); // not before the first page: a server that is on it would show up above and leave again
    drawRecent();
    region?.shown(rows);
    const empty = all.length || store.busy ? "" : !loaded ? (!failed && store.lists[kindOf()] ? "Roblox lists no public servers of this game right now." : "") : f.min !== null && f.max !== null && f.min > f.max ? "Min is above max, so nothing can match."
      : p.hideFull && source().every(isFull) ? "Every loaded server is full. Try Fullest server in the menu on Play: it asks Roblox for servers with room." : "Your filters hide everything here.";
    const missing = failed && !loaded && !store.busy && !store.wait && !owed, key = missing ? "failed" : empty;
    if (key !== emptyKey) {
      emptyKey = key; none.hidden = !key;
      if (key) {
        const el = missing ? failure("Couldn't load the servers.", failed, () => void load(true)) : loaded ? noMatch(clearAll) : emptyState({ icon: iServer, title: "No servers", text: empty });
        if (!missing && loaded) el.querySelector("p")!.textContent = empty; // a better reason than the kit's
        none.replaceChildren(el); void enter(none);
      }
    }
    say(note || (missing ? "" : failed ? LOST : loaded ? (all.length ? `${rows.length} shown of ` : "") + `${loaded} loaded` : store.busy ? "Loading servers…" : ""));
    foot.hidden = !(all.length > shown || (!f.friendIds && store.lists[kindOf()]?.cursor)); // every friend's server is known already
    lock(all.length > shown);
  }
  let words = "", emptyKey = "", failed: unknown = null, due = false, tried = false, owed = false; // owed: Roblox made us wait, one try by itself follows
  const say = (text: string) => { const t = store.wait ? store.waitText : text; if (t !== words) { words = t; status.textContent = t; } };
  /** `here`: there are more to show without asking. */
  const lock = (here = view().length > shown) => {
    const off = store.wait > 0, reason = here || store.busy ? "" : off ? store.waitText : failed ? LOST : "";
    refresh.set({ disabled: off, busy: store.busy }); more.set({ disabled: off && !here, busy: store.busy && !here });
    if (why.textContent !== reason) why.textContent = reason;
    if (off) say("");
  };

  let asking: Promise<void> | null = null, asked = false; // asked: also when Roblox said no, which is not asked again by itself
  /** Draws when they are there; while a list is on its way, the end of that draws both. `again`: also when they are known, or a lost answer is still being waited for. */
  function askFriends(again: boolean): Promise<void> | null {
    if (!signedIn || !ctx.get("servers.friends")) { asked = false; return null; }
    if (!again && (store.friends || asked)) return asking;
    asked = true;
    const job = ctx.again(() => store.loadFriends(ctx)).then(() => { if (asking === job) asking = null; if (!ctx.signal.aborted && !store.busy) draw(); });
    return asking = job;
  }
  async function load(fresh: boolean, auto = false): Promise<void> {
    const ran = await store.alone(async () => {
      const again = tried && !source().length;
      note = ""; failed = null; owed = false; if (again) { list.before(wait); draw(); }
      if (!auto) shown = fresh ? PAGE : shown + PAGE; // by itself: the user stays where they were
      say("Loading servers…");
      const kind = kindOf(), friends = fresh ? askFriends(true) : null;
      try {
        await store.load(ctx, kind, fresh || !store.lists[kind]);
        if (fresh) store.lists = Object.fromEntries(Object.entries(store.lists).filter(([, l]) => Date.now() - l.at < OLD)); // "Best ping" shows the other orders too: not their servers from an hour ago
      } catch (e) { failed = e; owed = fresh && !auto && store.wait > 0; } // while Roblox makes us wait, the line above the list says so
      tried = true;
      // the friends' servers stand above the cards: a short wait draws both at once, so they push nothing down
      if (friends) { await Promise.race([friends, new Promise<void>((go) => { ctx.after(400, go); })]); if (!ctx.signal.aborted) draw(); } // a slow answer of theirs keeps no button busy
    });
    if (!ran && !auto) due ||= fresh; // asked for while another lookup ran: next in line
  }
  const reload = (auto = false) => { if (privateOpen) block?.refresh(); else late = true; return load(true, auto); };

  // ── private servers and regions have their own files ──
  let privateOpen = false, late = false /* Refresh was pressed while it was closed */, block: { el: HTMLElement; refresh(): void } | null = null;
  async function togglePrivate(): Promise<void> {
    privateOpen = !privateOpen; privates.set({ pressed: privateOpen });
    if (privateOpen && block && late) block.refresh();
    late = false;
    if (privateOpen && !block) {
      privates.set({ busy: true });
      try { block = (await import("../private/block")).block(ctx, store); if (!ctx.signal.aborted) privateBox.append(block.el); if (note) { note = ""; draw(); } }
      catch { privateOpen = false; privates.set({ pressed: false }); note = "Couldn't open private servers. Try again."; draw(); }
      privates.set({ busy: false });
    }
    show(privateBox, privateOpen);
  }
  const options = async () => {
    privates.el.hidden = !signedIn || !ctx.get("servers.private");
    if (privates.el.hidden && privateOpen) { privateOpen = false; privates.set({ pressed: false }); show(privateBox, false); }
    let lost: unknown = null;
    const file = regions() && !region ? await import("./region").catch((e: unknown) => { lost = e; return null; }) : null;
    if (ctx.signal.aborted) return;
    const next = regions() ? region ?? file?.regionPart(ctx, store) : null; // looked at again: it may have been switched while the file came
    if (next !== region) {
      region?.end(); region = next;
      regionBox.replaceChildren(...(region ? [region.bar] : [])); show(regionBox, !!region);
      for (const off of offs.values()) off();
      offs.clear(); cards.clear(); list.replaceChildren(); // every card gains or loses a line
    }
    draw();
    if (tried) void askFriends(false); // switched on just now
    if (lost) throw lost;
  };
  ctx.watch(["servers.health", "servers.recent", "servers.friends", "servers.private", "servers.region"], () => void ctx.again(options));

  ctx.place(root, { at: "#game-instances", where: "last" });
  ctx.each(THEIRS, draw);
  void ctx.find("#rbx-public-running-games", 3000).then(() => { drawn = true; if (!ctx.signal.aborted) draw(); });
  store.watch(ctx, () => { if ((due || owed) && !store.busy && !store.wait) { const auto = owed; due = owed = false; if (auto || stale()) void load(true, auto); } lock(); if (!store.busy || store.lists[kindOf()]) draw(); }, lock);
  let off = () => {}; // near: behind another tab of the page, the list waits until it is opened
  const look = () => { off(); off = ctx.near(root, () => void ctx.again(async () => {
    if (age() < OLD) return;
    if (store.wait) throw new Error(store.waitText);
    await reload(true);
    if (failed) throw failed;
  })); };
  ctx.back(0, look);
  await options().catch(() => { void ctx.again(options); }); // the servers don't wait for the regions
  await load(true);
  ctx.url(look); // back from another tab of the page
  void askFriends(false); // another lookup was running: the list came from there, the friends did not
};
