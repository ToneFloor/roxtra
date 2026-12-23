// The server list on a game page, in the place of Roblox's own. Loads when the Servers tab comes on screen. One user action is one request at
// most: sorting and filtering use what is loaded.
// Adapted from RoValra (GPL-3.0) content/features/games/serverlist/recentservers.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type Start } from "../../../core";
import { button, enter, type Floating, iconButton, mount, oops } from "../../../ui";
import { chip, collapse, disclosure, emptyState, failed as failure, reorder, skeleton } from "../../../ui/flow.shared";
import { checkbox, textField } from "../../../ui/forms.shared";
import { openPopover, select } from "../../../ui/float.shared";
import { iClose, iFilter, iRefresh, iServer } from "../../../ui/icons";
import { ago } from "../../../core/format";
import { viewer } from "../../../core/net";
import { CARD_CSS, LINE_CSS, line, plain, serverCard, type Card } from "./card";
import { heads } from "./heads";
import { filterServers, friendLabel, isFull, joinUrl, sortServers, type Srv } from "./model.shared";
import { merged, STALE_MS, type Kind } from "./plan";
import { filterCount, filtersOf, PREFS_KEY, readPrefs, SORTS } from "./prefs";
import { normalizeRecent, openRecent, recentRows, removeRecent, type RecentState } from "./recent.model";
import type { RegionPart } from "./region";
import { changeSaved, goTo, readSaved, SAVED, serverStore, watchSaved } from "./store.shared";

export const feature: Feature = { on: "servers.enabled", pages: ["game"], when: { near: "#game-instances" } };

/** Cards added at a time: whole rows at 4, 3 or 2 a row. */
const PAGE = 24;
const CSS = `${CARD_CSS}${LINE_CSS}
.all{display:grid;gap:16px;margin:0 16px 16px}
.tools{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.tools>h2{flex:1}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:16px;position:relative}
.grid>.sv{content-visibility:auto;contain-intrinsic-size:auto 230px}
.part{display:grid;gap:8px}.head{display:flex;align-items:center;gap:8px}.head>h3{flex:1}`;

export const start: Start = async (ctx) => {
  const known = serverStore(ctx);
  if (!known) return;
  const store = known, { placeId } = store, uid = viewer(), signedIn = !!uid;
  const p = readPrefs((() => { try { return localStorage.getItem(PREFS_KEY); } catch { return null; } })());
  const save = () => { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* for this visit only */ } };
  let shown = PAGE, note = "", recent: RecentState = {}, region: RegionPart | null = null;

  // ── the frame ──
  ctx.style("#game-instances:has(>#rx-servers) #rbx-public-running-games,#game-instances:has(>#rx-servers)>.section-content-off{display:none}");
  const root = h("div", { id: "rx-servers" }), ui = mount(root, { signal: ctx.signal, css: CSS });
  const status = h("div", { class: "muted small rx-msg", role: "status", style: { minHeight: "16px" } });
  const list = h("ul", { id: "rx-list", class: "grid", "aria-label": "Servers" }), none = h("div", { role: "status", hidden: true }), wait = skeleton("box", { count: 8, height: 230 });
  wait.classList.add("grid");
  const part = (id: string) => h("div", { id, class: "part", hidden: true });
  const friendBox = part("rx-friends-box"), recentBox = part("rx-recent-box"), privateBox = part("rx-priv-box"), regionBox = part("rx-region-box");

  // ── tools ──
  const kindOf = (): Kind => p.sort === "most" ? "Desc" : p.sort === "fewest" ? "Asc" : store.lists.Desc && !store.lists.Asc ? "Desc" : "Asc";
  const stale = () => Date.now() - (store.lists[kindOf()]?.at ?? 0) >= STALE_MS;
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
  const filters = button({ label: "Filter", icon: iFilter, size: "s", onPress() {
    const tick = (id: string, label: string, key: "hideFull" | "hideNearEmpty" | "hideLaggy") => { const c = checkbox({ label, checked: p[key], onChange(on) { p[key] = on; changed(); } }); c.el.id = id; return c; };
    const num = (id: string, label: string, key: "min" | "max") => { const t = textField({ label, type: "number", value: p[key], maxLength: 4, onInput(v) { p[key] = v.trim(); changed(); } }); t.input.id = id; t.el.style.width = "96px"; return t; };
    const healthy = ctx.get("servers.health"), ticks = [tick("rx-hide-full", "Hide full", "hideFull"), ...(healthy ? [tick("rx-hide-empty", "Hide near-empty", "hideNearEmpty"), tick("rx-hide-laggy", "Hide laggy", "hideLaggy")] : [])], nums = [num("rx-min", "Min players", "min"), num("rx-max", "Max players", "max")];
    const clear = button({ label: "Clear filters", kind: "quiet", size: "s", onPress() { Object.assign(p, { hideFull: false, hideNearEmpty: false, hideLaggy: false, min: "", max: "" }); for (const t of ticks) t.set({ checked: false }); for (const n of nums) n.set({ value: "" }); changed(); } });
    filterBox = openPopover(filters.el, { label: "Filters", body: h("div", { style: { display: "grid", gap: "8px" } }, ticks.map((t) => t.el), h("div", { style: { display: "flex", gap: "8px" } }, nums.map((n) => n.el)), clear.el) });
  } });
  filters.el.id = "rx-filters";
  const refresh = iconButton({ icon: iRefresh, label: "Refresh", kind: "normal", size: "s", onPress() { void load(true); if (privateOpen) block?.refresh(); else late = true; } });
  refresh.el.id = "rx-refresh";
  const privates = button({ label: "Private servers", size: "s", pressed: false, onPress: () => void togglePrivate() });
  privates.el.id = "rx-priv-btn";
  const more = button({ label: "Load more", wide: true, onPress: () => { if (view().length > shown) { shown += PAGE; draw(); } else void load(false); } });
  more.el.id = "rx-more"; more.el.hidden = true;
  ui.box.append(h("section", { class: "all", "aria-label": "Server browser" }, h("div", { class: "tools" }, h("h2", null, "Servers"), only.el, filters.el, sort.el, privates.el, refresh.el), status, regionBox, privateBox, friendBox, recentBox, wait, list, none, more.el));
  ctx.undo(() => filterBox?.close());

  // ── what is shown ──
  const friends = () => ctx.get("servers.friends") ? store.friends ?? [] : [];
  /** Roblox's own order, or everything that is loaded until that order is there. The friends' servers alone are not a list. */
  const source = (): Srv[] => {
    const { Asc, Desc, Open } = store.lists;
    if (!Asc && !Desc && !Open) return [];
    return p.sort === "fewest" && Asc ? [...Asc.servers] : p.sort === "most" && (Desc || Open) ? merged(Desc, Open) : store.all;
  };
  const rules = () => filtersOf(p, ctx.get("servers.health"), friends());
  const view = () => sortServers(filterServers(source(), rules()), p.sort);
  const join = (press: MouseEvent, id: string) => { goTo(ctx, store, id, press).catch(oops); };

  const cards = new Map<string, Card>();
  const picture = heads(ctx), seen = new WeakSet<Card>(); // cards that were almost on screen: only they ask for pictures
  const faces = (id: string, c: Card) => picture(store.tokens.get(id) ?? [], c.face);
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
        if (c) c.set(d); else { cards.set(server.id, c = serverCard(ctx, placeId, d, join, (s) => region?.cell(s) ?? null)); fresh.add(c); }
        while (at?.hasAttribute("data-rx-leaving")) at = at.nextElementSibling;
        if (at === c.el) at = at.nextElementSibling; else list.insertBefore(c.el, at);
      }
    });
    for (const { id } of rows) { const c = cards.get(id)!; if (fresh.has(c)) offs.set(id, ctx.near(c.el, () => { seen.add(c); faces(id, c); })); else if (seen.has(c)) faces(id, c); }
  }
  const show = (box: HTMLElement, on: boolean) => { if (box.hidden === on) void collapse(box, on); };

  // friends who are not on a card below, eight at most
  const friendList = h("ul", { id: "rx-friends", class: "lines" }), friendTitle = h("h3");
  friendBox.append(friendTitle, friendList);
  let friendKey = "";
  function drawFriends(rows: readonly Srv[]): void {
    const seen = new Set(rows.map((s) => s.id)), away = friends().filter((f) => !seen.has(f.id)).slice(0, 8), key = JSON.stringify(away);
    if (friends().length === 0 === !only.el.hidden) { only.el.hidden = !friends().length; if (!only.el.hidden) void enter(only.el, { from: "scale" }); }
    if (key !== friendKey) {
      friendKey = key;
      if (away.length) { friendTitle.textContent = `Friends' servers (${away.length})`; void reorder(friendList, () => friendList.replaceChildren(...away.map((f) => line({ id: f.id, title: friendLabel(f.friends.map((x) => x.name)), private: "friends", class: "rx-fr", sub: `${f.playing} of ${f.max} players${f.ping === null ? "" : ` · ${Math.round(f.ping)} ms`}`, end: [joinButton(f.id, "Join")] })))); }
    }
    show(friendBox, away.length > 0);
  }
  const joinButton = (id: string, label: string) => { const b = button({ label, size: "s", href: joinUrl(placeId, id), onPress: (e) => { if (plain(e)) join(e, id); } }).el; b.classList.add(label === "Join" ? "rx-join" : "rx-go"); return b; };

  // servers you joined with ROXTRA
  const recentList = h("ul", { id: "rx-recent", class: "lines" });
  const forget = (id?: string) => void (uid ? changeSaved(uid, SAVED.recent, openRecent, (now) => removeRecent(now, placeId, id)) : Promise.reject()).catch(() => { note = "Couldn't change your recent servers."; draw(); });
  const clear = button({ label: "Clear", kind: "quiet", size: "s", onPress: () => void import("./ask").then((m) => m.sureClear()).then((yes) => { if (yes && !ctx.signal.aborted) forget(); }, () => { note = "Couldn't ask. Nothing was cleared."; draw(); }) });
  clear.el.id = "rx-recent-clear";
  const recents = disclosure({ label: "Recent servers", body: h("div", { class: "part" }, recentList, h("div", null, clear.el)) });
  recentBox.append(recents.el);
  let recentKey = "";
  function drawRecent(): void {
    const rows = ctx.get("servers.recent") ? recentRows(recent[placeId] ?? [], store.all).slice(0, 4) : [], now = Date.now();
    const key = JSON.stringify([rows, Math.floor(now / 60_000)]);
    if (key !== recentKey && rows.length) {
      recentKey = key;
      const title = recents.el.querySelector("button>span"); if (title) title.textContent = `Recent servers (${rows.length})`;
      void reorder(recentList, () => {
        const old = new Map([...recentList.children].map((e) => [(e as HTMLElement).dataset["key"], e]));
        recentList.replaceChildren(...rows.map((r) => {
          const k = JSON.stringify([r.id, r.live, ago(r.t, now)]), same = old.get(k);
          if (same && !same.hasAttribute("data-rx-leaving")) return same;
          const el = line({ id: r.id, title: `Joined ${ago(r.t, now)}`, sub: r.live ? `${r.live.playing} of ${r.live.max} players` : "Not in the loaded servers", end: [r.live ? joinButton(r.id, "Rejoin") : null, iconButton({ icon: iClose, label: "Forget this server", size: "s", onPress: () => forget(r.id) }).el] });
          el.dataset["key"] = k;
          return el;
        }));
      });
    }
    show(recentBox, rows.length > 0);
  }

  function draw(): void {
    const all = view(), rows = all.slice(0, shown), loaded = source().length, f = rules(), n = filterCount(f);
    filters.set({ label: n ? `Filter (${n})` : "Filter", pressed: n ? true : null });
    if (loaded || (tried && !store.busy && !owed)) wait.remove();
    drawCards(rows); drawFriends(rows); drawRecent();
    region?.shown(rows);
    const empty = !loaded || all.length || store.busy ? "" : f.min !== null && f.max !== null && f.min > f.max ? "Min is above max, so nothing can match."
      : p.hideFull && source().every(isFull) ? "Every loaded server is full. Try Fullest server in the menu on Play: it asks Roblox for servers with room." : "Loosen a filter.";
    const missing = failed && !loaded && !store.busy && !store.wait && !owed, key = missing ? "failed" : empty;
    if (key !== emptyKey) {
      emptyKey = key; none.hidden = !key;
      if (key) { none.replaceChildren(missing ? failure("Couldn't load the servers.", failed, () => void load(true)) : emptyState({ icon: iServer, title: "No servers match", text: empty })); void enter(none); }
    }
    say(note || (missing ? "" : failed ? "Couldn't load the servers." : loaded ? (all.length ? `${rows.length} of ${all.length} shown · ` : "") + `${loaded} loaded` : store.busy ? "Loading servers…" : store.lists[kindOf()] ? "No servers found." : ""));
    more.el.hidden = !(all.length > shown || store.lists[kindOf()]?.cursor);
  }
  let words = "", emptyKey = "", failed: unknown = null, due = false, tried = false, owed = false; // owed: Roblox made us wait, one try by itself follows
  const say = (text: string) => { const t = store.wait ? store.waitText : text; if (t !== words) { words = t; status.textContent = t; } };
  const lock = () => { const off = store.wait > 0; refresh.set({ disabled: off, busy: store.busy }); more.set({ disabled: off, busy: store.busy }); if (off) say(""); };

  async function load(fresh: boolean, auto = false): Promise<void> {
    const ran = await store.alone(async () => {
      const again = tried && !source().length;
      note = ""; failed = null; owed = false; if (again) { list.before(wait); draw(); }
      shown = fresh ? PAGE : shown + PAGE; say("Loading servers…");
      const kind = kindOf(), friends = fresh && signedIn && ctx.get("servers.friends") ? ctx.again(() => store.loadFriends(ctx)) : null;
      try { await store.load(ctx, kind, fresh || !store.lists[kind]); }
      catch (e) { failed = e; owed = fresh && !auto && store.wait > 0; } // while Roblox makes us wait, the line above the list says so
      tried = true;
      // the friends' servers stand above the cards: a short wait draws both at once, so they push nothing down
      if (friends) { await Promise.race([friends, new Promise<void>((go) => { ctx.after(400, go); })]); if (!ctx.signal.aborted) draw(); void friends.then(() => { if (!ctx.signal.aborted) draw(); }); } // a slow answer of theirs keeps no button busy
    });
    if (!ran) due ||= fresh; // asked for while another lookup ran: next in line
  }

  // ── private servers and regions have their own files ──
  let privateOpen = false, late = false /* Refresh was pressed while it was closed */, block: { el: HTMLElement; refresh(): void } | null = null;
  async function togglePrivate(): Promise<void> {
    privateOpen = !privateOpen; privates.set({ pressed: privateOpen });
    if (privateOpen && block && late) block.refresh();
    late = false;
    if (privateOpen && !block) {
      privates.set({ busy: true });
      try { block = (await import("../private/block")).block(ctx, store); if (!ctx.signal.aborted) privateBox.append(block.el); }
      catch { privateOpen = false; privates.set({ pressed: false }); note = "Couldn't open private servers. Try again."; draw(); }
      privates.set({ busy: false });
    }
    show(privateBox, privateOpen);
  }
  const options = async () => {
    privates.el.hidden = !signedIn || !ctx.get("servers.private");
    if (privates.el.hidden && privateOpen) { privateOpen = false; privates.set({ pressed: false }); show(privateBox, false); }
    const on = signedIn && ctx.get("servers.region");
    let lost: unknown = null;
    const next = on === !!region ? region : on ? await import("./region").then((m) => m.regionPart(ctx, store)).catch((e: unknown) => { lost = e; return null; }) : null;
    if (ctx.signal.aborted) return;
    if (next !== region) {
      region = next;
      regionBox.replaceChildren(...(region ? [region.bar] : [])); show(regionBox, !!region);
      cards.clear(); list.replaceChildren(); // every card gains or loses a line
    }
    draw();
    if (lost) throw lost;
  };
  ctx.watch(["servers.health", "servers.recent", "servers.friends", "servers.private", "servers.region"], () => void ctx.again(options));

  ctx.place(root, { at: "#game-instances", where: "last" });
  store.watch(ctx, () => { if ((due || owed) && !store.busy && !store.wait) { const auto = owed; due = owed = false; if (auto || stale()) void load(true, auto); } lock(); if (!store.busy || store.lists[kindOf()]) draw(); }, lock);
  if (uid) {
    readSaved(uid, SAVED.recent, normalizeRecent).then((r) => { recent = r; drawRecent(); }, () => { /* nothing to show; nothing is saved over them */ });
    ctx.undo(watchSaved(uid, SAVED.recent, (raw) => { recent = normalizeRecent(raw); drawRecent(); }));
  }
  await options().catch(() => { void ctx.again(options); }); // the servers don't wait for the regions
  await load(true);
};
