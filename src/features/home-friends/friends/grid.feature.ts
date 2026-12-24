// Your own friends list on /users/friends: pins, Best friends, titles and categories on Roblox's cards, and a Filter and a Sort button.
// Roblox's list is never rebuilt: order and hiding are CSS. Nothing is asked before Online, In game, Recently online or Trusted is used.
import { h, type Feature, type Start } from "../../../core";
import { many } from "../../../core/format";
import { button, enter, icon, mask, mount, oops, pageCss, real, tip } from "../../../ui";
import type { Reorder } from "../../../ui";
import { openMenu, select } from "../../../ui/float.shared";
import { iFilter, iMore, iPin } from "../../../ui/icons";
import { categoriesOf, EMPTY_CATS, HEART, isBest, titleOf } from "../data/cats";
import { isObj } from "../data/read";
import type { Kind } from "../data/presence";
import { onSaved, readCats, readPins } from "../data/saved.shared";
import { readFor, watchFor, type Items } from "../../../core/store";
import { avatarBox, CARD, cardId, cardName, isBanned, onFriends, owner, putLast, putUnderName } from "./cards";
import { setGrid, type Grid } from "./tab.shared";
import { countAll, isOnline, needsPresence, plan, readView, seenText, SORTS, validKey, type Card, type Data, type FilterKey, type SortKey, type View } from "./plan";

export const feature: Feature = { on: "friends.categorize", pages: ["friends"], when: { near: CARD } };

const VIEW = "rx.fc.view"; // sessionStorage: the filter and sort of this tab
const OLD = 20_000; // ms: core shares an answer about who is online for that long
const CHECKING = "Checking who is online…", UNSURE = "Couldn't check who is online.", AGAIN = `${UNSURE} Trying again soon.`;
const SEEN = "rx.nt.lastSeen"; // written by the Notifications check (discover-chat), only read here
const CSS = `
ul[data-rx-flex]{display:flex!important;flex-wrap:wrap}
li[data-rx-out]{display:none!important}
[data-rx-av]{position:relative}
.rx-fc-btn{all:unset;box-sizing:border-box;position:absolute;top:6px;right:6px;z-index:2;display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:var(--rx-surface-2);color:var(--rx-text-strong);box-shadow:var(--rx-shadow-1);cursor:pointer;opacity:0;transition:opacity var(--rx-dur-1) var(--rx-ease),scale var(--rx-dur-1) var(--rx-ease)}
.rx-fc-btn .k-ic{display:block;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.rx-fc-btn:focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px}.rx-fc-btn:active{scale:.94}
li:is(:hover,:focus-within) .rx-fc-btn,.rx-fc-btn[aria-expanded=true]{opacity:1}
@media (hover:none){.rx-fc-btn{opacity:1}}
.rx-fc-marks{position:absolute;top:6px;left:6px;z-index:2;display:flex;gap:4px;pointer-events:none}
.rx-fc-marks>span{display:grid;place-items:center;width:22px;height:22px;border-radius:50%;background:var(--rx-surface-2);box-shadow:var(--rx-shadow-1)}
.rx-fc-marks .k-ic{display:block;fill:currentColor;stroke:currentColor;stroke-width:2;stroke-linejoin:round}
.rx-fc-star{color:var(--rx-text-strong)}.rx-fc-heart{color:var(--rx-neg)}
.rx-fc-title{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:16px;color:var(--rx-text-strong)}
.rx-fc-seen{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:16px;color:var(--rx-text-muted)}
.rx-fc-tags{display:flex;flex-wrap:wrap;gap:4px;max-width:100%;margin-top:6px}
.rx-fc-tags>span{box-sizing:border-box;max-width:100%;padding:2px 7px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;border-radius:var(--rx-r1);background:color-mix(in srgb,var(--c,var(--rx-text-muted)) 18%,var(--rx-surface-1));color:var(--rx-text-strong);font-size:12px;line-height:16px;font-weight:600}
.rx-fc-tags>span[style]::before{content:"";display:inline-block;width:6px;height:6px;margin-right:5px;border-radius:50%;vertical-align:1px;background:var(--c)}`; // the kit's badge, which can't stand outside our roots
const BAR = `.bar{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-end;gap:4px 12px;min-height:32px}.bar>p{margin:0}.tools{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px}`;

type Entry = { readonly li: HTMLElement; readonly id: number; name: string; button: HTMLButtonElement | null; parts: Map<string, { sig: string; el: HTMLElement }> };

export const start: Start = async (ctx) => {
  const me = await owner(ctx);
  if (!me || ctx.signal.aborted) return; // everything here belongs to an account
  pageCss(CSS);

  const entries = new Map<HTMLElement, Entry>(), doing = new Map<number, Kind>(), asked = new Set<number>(), heard = new Map<number, number>(), gone = new Set<number>();
  let seen: Items = {}; // person -> when the Notifications check last saw them online
  const data = { pins: [] as number[], cats: EMPTY_CATS, presence: null, trusted: null } as { -readonly [K in keyof Data]: Data[K] };
  let view: View = { key: "all", sort: "pinned" }, native: HTMLElement | null = null, note = "", drawn = false;
  const titles = () => ctx.get("friends.titles");

  // ── one card ──
  /** Puts, changes or removes one of our elements. The same content leaves the element alone, so nothing blinks. */
  const part = (e: Entry, key: string, sig: string, make: () => HTMLElement, put: (el: HTMLElement) => void) => {
    const old = e.parts.get(key);
    if (old?.sig === sig && old.el.isConnected) return;
    old?.el.remove(); e.parts.delete(key);
    if (!sig) return;
    const el = make();
    put(el); e.parts.set(key, { sig, el });
    if (!old && drawn) void enter(el, { from: "fade" });
  };
  const dress = (e: Entry) => {
    const { li, id } = e, box = avatarBox(li), pinned = data.pins.includes(id), best = isBest(data.cats, id), title = titles() ? titleOf(data.cats, id) : "", mine = categoriesOf(data.cats, id);
    box.setAttribute("data-rx-av", "");
    const label = `Organize ${e.name = cardName(li)}: pin, best friend, title, categories`;
    // in Roblox's own card, so no root of its own: the look is a few rules above
    e.button ??= h("button", { type: "button", class: "rx-fc-btn", title: "Organize", onclick: (ev: MouseEvent) => {
      ev.preventDefault(); ev.stopPropagation(); // the card around it is a link
      if (real(ev) && e.button) void organize(e.button, id, cardName(li)).catch(oops);
    } }, icon(iMore, 18));
    if (e.button.getAttribute("aria-label") !== label) e.button.setAttribute("aria-label", label);
    if (e.button.parentElement !== box) box.append(e.button);
    part(e, "marks", `${pinned ? "p" : ""}${best ? "b" : ""}`, () => mask(h("div", { class: "rx-fc-marks" },
      pinned && h("span", { class: "rx-fc-star", role: "img", "aria-label": "Pinned", title: "Pinned" }, icon(iPin, 12)),
      best && h("span", { class: "rx-fc-heart", role: "img", "aria-label": "Best friend", title: "Best friend" }, icon(HEART, 12))), "friends"), (el) => box.append(el));
    part(e, "title", title, () => mask(tip(h("div", { class: "rx-fc-title" }, title), "friends", title), "friends"), (el) => putUnderName(li, el));
    const at = ctx.get("friends.lastSeen") && !isOnline(doing.get(id)) ? seenText(seen[id], Date.now()) : "";
    part(e, "seen", at && `${at}${title}`, () => h("div", { class: "rx-fc-seen", title: "From the last time the Notifications check saw them online" }, at), (el) => { const t = e.parts.get("title")?.el; if (t) t.after(el); else putUnderName(li, el); });
    part(e, "tags", mine.map((c) => `${c.id}:${c.name}:${c.color}`).join("|"), () => {
      const more = mine.slice(2);
      return mask(h("div", { class: "rx-fc-tags" }, mine.slice(0, 2).map((c) => tip(h("span", { style: `--c:${c.color}` }, c.name), "friends", `Your category: ${c.name}`)),
        more.length > 0 && tip(h("span", null, `+${more.length}`), "friends", more.map((c) => c.name).join(", "))), "friends");
    }, (el) => { putLast(li, el); lineUp(el); });
  };
  const sides = new Map<string, string>(); // the caption's classes -> where its text stands. Read once, not once per card
  const lineUp = (el: HTMLElement) => {
    const box = el.parentElement;
    if (!box) return;
    let side = sides.get(box.className);
    if (!side) { const a = getComputedStyle(box).textAlign; side = /center/.test(a) ? "center" : /right|end/.test(a) ? "flex-end" : "flex-start"; sides.set(box.className, side); }
    el.style.justifyContent = side;
  };
  const undress = (e: Entry) => {
    for (const p of e.parts.values()) p.el.remove();
    e.parts.clear(); e.button?.remove(); e.button = null;
    e.li.querySelector("[data-rx-av]")?.removeAttribute("data-rx-av");
    e.li.removeAttribute("data-rx-out"); e.li.style.order = "";
  };

  // ── the bar ──
  const host = h("div", { id: "rx-fc-bar" }), root = mount(host, { signal: ctx.signal, css: BAR });
  const said = h("p", { class: "muted small", role: "status", hidden: true });
  const sort = select<SortKey>({ label: "Sort", hideLabel: true, size: "s", value: view.sort, choices: SORTS.map((s) => ({ value: s.key, label: s.label })), onChange: (v) => void choose(chosen().key, v) });
  const filter = button({ label: "Filter", icon: iFilter, size: "s", onPress: () => {
    sync(); // counts that got old meanwhile
    const row = (i: Offer) => ({ label: i.label, ...(i.count === undefined ? {} : { hint: String(i.count) }), checked: i.key === view.key, onPress: () => void choose(i.key === view.key ? "all" : i.key, chosen().sort) });
    const own = offers.filter((i) => i.key.startsWith("cat:")), rest = offers.filter((i) => !own.includes(i));
    const menu = openMenu(filter.el, { label: "Filter the friends on this page", items: [...rest.map(row), ...(own.length && rest.length ? ["line" as const] : []), ...own.map(row),
      ...(view.key === "all" ? [] : ["line" as const, { label: "Clear filters", onPress: () => void choose("all", chosen().sort) }])] });
    for (const el of [...menu.el.querySelectorAll<HTMLElement>("button")].slice(rest.length, offers.length)) mask(el, "friends"); // the names you gave your categories
  } });
  const clear = button({ label: "Clear filters", kind: "quiet", size: "s", onPress: () => { void choose("all", chosen().sort); filter.el.focus({ preventScroll: true }); } });
  const tools = h("div", { class: "tools" }, clear.el, filter.el, sort.el);
  root.box.append(h("div", { class: "bar", role: "group", "aria-label": "Your friends on this page" }, said, tools));
  type Offer = { key: FilterKey; label: string; count: number | undefined };
  let offers: Offer[] = [];
  const drawBar = (cards: Card[], left: number) => {
    const count = countAll(cards, cards.some((c) => !c.banned && old(c.id)) ? { ...data, presence: null } : data), all: [FilterKey, string][] = [["pinned", "Pinned"], ["best", "Best friends"], ...(native ? [] : [["trusted", "Trusted"] as [FilterKey, string]]), ["online", "Online"], ["ingame", "In game"], ["banned", "Banned"]];
    // nobody in it: not offered. The user's own categories always are, and so is a count nobody asked for yet
    offers = [...all.filter(([key]) => count[key] !== 0 || key === view.key), ...data.cats.defs.map((d): [FilterKey, string] => [`cat:${d.id}`, d.name])].map(([key, label]) => ({ key, label, count: count[key] }));
    const now = offers.find((i) => i.key === view.key);
    filter.set({ label: now ? "Filter (1)" : "Filter", pressed: now ? true : null, disabled: !offers.length });
    tip(filter.el, "friends", now ? `${now.label}${now.count === undefined ? "" : ` (${now.count})`}` : "");
    sort.set({ value: chosen().sort });
    if (!asking) missed = cards.filter((c) => !c.banned && !doing.has(c.id)).length; // while we ask, the number of the last answer stays
    const unsure = needsPresence(view.key, "pinned") && (asking ? CHECKING : missed > 0 && UNSURE);
    const nobody = !note && cards.length > 0 && !left;
    clear.el.hidden = !nobody || !!unsure;
    tell(note || (nobody ? unsure || "No friends on this page match this filter." : unsure && missed ? `Couldn't check ${many(missed, "friend")}, so they are hidden.` : ""));
  };
  const tell = (line: string) => { if (said.textContent !== line) said.textContent = line; said.hidden = !line; };

  // ── the grid ──
  let grid: Grid | null = null, left = false;
  const extra = new Map<HTMLElement, number>(); // what stands above the cards, and its rank
  const list = (): Entry[] => [...entries.values()].filter((e) => e.li.isConnected);
  // Roblox writes a name after its card is there, and a banned friend's real one comes later still: labels and the order by name change
  const names = new MutationObserver(() => { if (list().some((e) => e.name !== cardName(e.li))) soon(); });
  const attach = (ul: HTMLElement) => {
    const d = getComputedStyle(ul).display;
    ul.toggleAttribute("data-rx-flex", !/flex|grid/.test(d)); // CSS order needs one of those
    const put = (el: HTMLElement, rank: number) => {
      const next = [...extra].filter(([e, r]) => r > rank && e.isConnected).sort((a, b) => a[1] - b[1])[0]?.[0] ?? ul;
      extra.set(el, rank); next.before(el);
    };
    names.observe(ul, { childList: true, characterData: true, subtree: true });
    grid = { ul, put, tools, card: (user) => list().find((e) => e.id === user)?.li, remove(users) { for (const u of users) gone.add(u); sync(true); } };
    seat();
    setGrid(grid);
  };
  /** At the end of Roblox's own row of pills when it is there, so ours takes no row; else above the cards. */
  const seat = () => {
    const row = native?.parentElement;
    if (row ? host.parentElement === row : extra.has(host)) return;
    host.style.cssText = row ? "min-width:0;margin-inline-start:auto" : "clear:both;margin-block:8px";
    if (row) { extra.delete(host); row.append(host); } else grid?.put(host, 2);
  };
  const detach = () => {
    if (!grid) return;
    names.disconnect(); grid.ul.removeAttribute("data-rx-flex");
    grid = null; setGrid(null); left = true;
    for (const e of entries.values()) undress(e);
    for (const el of extra.keys()) el.remove();
    host.remove();
    extra.clear(); drawn = false;
  };
  ctx.undo(detach);
  /** Brings cards, order and bar in line with what we know. `glide`: the user changed something, so cards on screen move to their new place. */
  const sync = (glide = false) => {
    const now = list(), ul = onFriends() ? now[0]?.li.parentElement ?? (grid?.ul.isConnected ? grid.ul : null) : null; // between two pages of the list there are no cards: the bar stays
    if (!ul) return detach();
    if (grid?.ul !== ul || !host.isConnected) { detach(); attach(ul); } else seat();
    const at = new Map([...ul.children].map((c, i) => [c, i])), first = new Set<number>(), byId = new Map<number, Entry>();
    const cards: Card[] = now.filter((e) => !first.has(e.id) && first.add(e.id)).map((e) => { byId.set(e.id, e); return { id: e.id, name: cardName(e.li), idx: at.get(e.li) ?? 0, banned: isBanned(e.li) }; });
    view = { key: validKey(view.key, data.cats), sort: view.sort };
    for (const e of now) dress(e);
    // no answer about anybody yet: everybody is shown, and the line says why
    const p = plan(cards, data, note.startsWith(UNSURE) && needsPresence(view.key, "pinned") && !cards.some((c) => doing.has(c.id)) ? "all" : view.key, view.sort), out = (id: number) => p.hidden.has(id) || gone.has(id);
    const move = () => { for (const [id, e] of byId) { const o = String(p.order.get(id) ?? 0); if (e.li.style.order !== o) e.li.style.order = o; e.li.toggleAttribute("data-rx-out", out(id)); } };
    if (glide && drawn && slide) void slide(ul, move); else move();
    const here = cards.filter((c) => !gone.has(c.id));
    // before the bar, which says that we are asking
    if (needsPresence(view.key, view.sort) && cards.some((c) => !asked.has(c.id))) void loadPresence().then((ok) => { if (!ok && !note && needsPresence(view.key, view.sort)) lost(); if (!ctx.signal.aborted) sync(true); });
    drawBar(here, here.filter((c) => !out(c.id)).length);
    drawn = true;
    if (left) { left = false; refresh(); }
  };
  // The motion comes with the first sign that something will move: the pointer or the focus on the bar or on a card's button.
  let slide: Reorder | null = null;
  const ready = () => { import("../../../ui/flow.shared").then((m) => { slide = m.reorder; }, () => {}); };
  for (const type of ["pointerover", "focusin"] as const) ctx.on(host, type, ready, { once: true });
  let due = false;
  /** Many cards arrive at once: one pass for all of them, still before the paint. */
  const soon = () => { if (due) return; due = true; queueMicrotask(() => { due = false; if (!ctx.signal.aborted) sync(); }); };

  // ── what Roblox knows, only when a filter needs it ──
  let asking = 0, missed = 0; // missed: on this page, and Roblox did not say if they are online
  /** No answer about this person yet, or one from too long ago: a count with them in it is not known. */
  const old = (i: number, now = Date.now()) => now - (heard.get(i) ?? 0) >= OLD;
  const loadPresence = async (again = false): Promise<boolean> => {
    const ids = [...new Set(list().map((e) => e.id))], now = Date.now(), need = ids.filter((i) => !asked.has(i) || (again && (!doing.has(i) || old(i, now))));
    for (const i of need) asked.add(i); // by itself only once per visit; a press asks again for those Roblox left out, and for old answers
    if (need.length) {
      asking++;
      const got = await import("./lookups").then((m) => m.kinds(ctx, need)).catch(() => new Map<number, Kind>());
      asking--;
      if (got.size) for (const i of need) { const k = got.get(i); if (k) { doing.set(i, k); heard.set(i, Date.now()); } else { doing.delete(i); heard.delete(i); } } // left out this time: not known any more
    }
    if (doing.size) data.presence = doing; // no answer at all stays unknown: no filter says 0
    return !ids.length || ids.some((i) => doing.has(i) && !(again && old(i, now)));
  };
  let checking = false;
  /** The user is back at a list that shows who is online. The old answers stay until the new ones are here. */
  const refresh = () => {
    if (checking) return;
    checking = true;
    void ctx.again(async () => {
      if (!grid || !needsPresence(view.key, view.sort)) return;
      if (!await loadPresence(true)) throw new Error("no answer");
      if (note.startsWith(UNSURE)) note = "";
      sync(true);
    }).finally(() => { checking = false; if (ctx.signal.aborted) return; if (note === AGAIN) note = UNSURE; sync(); }); // three times no answer: the next try is when the user comes back. The bar no longer says that it is asking
  };
  /** Nobody said who is online. The filter and the order stay, and take hold when the answer is there. */
  const lost = () => { note = AGAIN; ctx.after(15_000, refresh); };
  const loadTrusted = async (): Promise<boolean> => {
    if (data.trusted) return true;
    const got = await import("./lookups").then((m) => m.trustedFriends(ctx, me)).catch(() => null);
    data.trusted = got;
    return !!got;
  };
  let turn = 0, next: View | null = null; // next: chosen, and Roblox has not answered yet
  const chosen = () => next ?? view;
  const choose = async (key: FilterKey, by: SortKey) => {
    const mine = ++turn, who = needsPresence(key, by), b = key === view.key ? null : filter;
    note = ""; next = null;
    // wait for the answer first, so the grid is never empty in between
    if (who || key === "trusted") {
      next = { key, sort: by };
      b?.set({ busy: true });
      if (!b && who) tell(note = CHECKING); // a select can't show that it waits
      const known = !who || await loadPresence(true), trusted = key !== "trusted" || await loadTrusted();
      if (ctx.signal.aborted) return;
      b?.set({ busy: false });
      if (mine !== turn) return; // something else was chosen meanwhile
      note = ""; next = null;
      if (!known) lost();
      if (key === "trusted" && native) key = "all"; // Roblox's own came meanwhile, and ours is gone
      else if (!trusted) { note = "Couldn't load your Trusted friends from Roblox."; key = view.key === "trusted" ? "all" : view.key; }
    }
    view = { key, sort: by };
    save(); sync(true);
  };
  const save = () => { try { sessionStorage.setItem(VIEW, JSON.stringify(view)); } catch { /* blocked: only this page remembers it */ } };

  const organize = async (anchor: HTMLElement, id: number, name: string) => { ready(); (await import("./organize")).openOrganize(ctx, anchor, { me, id, name }); };

  // ── start ──
  // A list we can't read shows Roblox's own cards; an edit then says why it was refused.
  const open = (v: Items): Items => (isObj(v[SEEN]) ? v[SEEN] : {});
  await Promise.all([readPins(me).then((p) => { data.pins = p; }, () => {}), readCats(me).then((c) => { data.cats = c; }, () => {}), readFor(me, [SEEN]).then((v) => { seen = open(v); }, () => {})]);
  if (ctx.signal.aborted) return;
  try { view = readView(sessionStorage.getItem(VIEW), data.cats); } catch { /* blocked */ }
  if (view.key === "trusted") view = { ...view, key: "all" }; // needs its own request: only after a press
  onSaved(ctx, me, { pins(p) { data.pins = p; sync(true); }, cats(c) { data.cats = c; sync(true); } });
  ctx.undo(watchFor(me, [SEEN], (v) => { seen = open(v); sync(); }));
  ctx.each(CARD, (li) => {
    const id = cardId(li);
    if (!id) return;
    const e: Entry = { li, id, name: "", button: null, parts: new Map() };
    entries.set(li, e); soon();
    return () => { undress(e); if (entries.get(li) === e) entries.delete(li); soon(); };
  }, { attrs: ["id"] });
  // Roblox is rolling out its own Trusted filter: then ours goes
  ctx.each<HTMLButtonElement>(".friends-content .container-header>.chip-filters-container>button[aria-pressed]", (b) => {
    if (b.textContent?.trim() !== "Trusted" || b.disabled || !b.checkVisibility({ visibilityProperty: true })) return;
    native = b; note = "";
    if (view.key === "trusted") { view = { ...view, key: "all" }; save(); }
    soon();
    return () => { if (native === b) { native = null; soon(); } };
  }, { attrs: ["disabled", "hidden"] });
  ctx.url(() => soon());
  ctx.back(5_000, refresh);
  ctx.watch(["friends.titles", "friends.lastSeen"], () => sync());
};
