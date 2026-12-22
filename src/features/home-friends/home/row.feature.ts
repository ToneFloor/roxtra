// The friends row on Home: @username, what a friend is doing, their title, the Best friend heart, pins, and the order by status.
// Only tiles on screen are dressed. Order is CSS on the tile's wrapper: Roblox's list is never rebuilt.
// Adapted from RoValra (GPL-3.0) content/features/home/friendsCarouselRedesign.js and content/features/sitewide/{friendUsernames,pinnedFriends}.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Subplaces and the order by status are derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant.
import { h, type Feature, type Start } from "../../../core";
import { whoIs } from "../../../core/net";
import { enter, icon, mask, pageCss, real, tip } from "../../../ui";
import { reorder, tileButton } from "../../../ui/flow.shared";
import { iPin } from "../../../ui/icons";
import { toast } from "../../../ui/toast.shared";
import { people, placeNames, presences, presencesNow, type Person } from "../data/api.shared";
import { EMPTY_CATS, HEART, isBest, titleOf } from "../data/cats";
import { pinOrder } from "../data/pins";
import { presenceHref, statusLine, subplaceId, type Presence } from "../data/presence";
import { onSaved, readCats, readPins, setPin, whyNot } from "../data/store.shared";
import { LABELS, LINK, linkId, metaHeight, ROW, TILE, wrapOf } from "./dom";
import { friendRank } from "./row-model";
import { useMotion } from "./row-motion.shared";

export const feature: Feature = {
  on: { any: ["home.usernames", "home.status", "home.pins", "home.friendsOrder", "friends.categorize"] },
  pages: ["home"], when: { near: `${ROW} ${TILE}` },
};

const BADGE = ".avatar-status>*";
const PART = 100; // people per request
const CSS = `
[data-rx-tile]{position:relative}
.rx-home-meta{max-width:92px;margin:0 auto;text-align:center;font-size:12px;line-height:16px;color:var(--rx-text-muted)}
.rx-home-meta>div{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-home-meta>.rx-hm-status{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;color:var(--rx-text)}
.rx-hm-status::before{content:"";display:inline-block;width:7px;height:7px;margin-right:4px;border-radius:50%;vertical-align:1px;background:var(--rx-dot,var(--rx-text-muted))}
.rx-s-ingame{--rx-dot:var(--rx-pos)}.rx-s-online{--rx-dot:var(--rx-text-strong)}.rx-s-studio{--rx-dot:var(--rx-warn)}
.rx-home-meta>.rx-s-offline,.rx-home-meta>.rx-s-unknown{color:var(--rx-text-muted)}.rx-s-offline::before,.rx-s-unknown::before{display:none}
.rx-hm-glink{cursor:pointer;border-radius:var(--rx-r1)}.rx-hm-glink:hover{text-decoration:underline;text-underline-offset:2px;color:var(--rx-text-strong)}
.rx-hm-glink:focus-visible{outline:2px solid var(--rx-focus);outline-offset:1px}
[data-rx-status] ${LABELS}>div.content-muted{display:none}
.rx-hm-title{max-width:92px;margin:0 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:center;font-size:12px;line-height:16px;color:var(--rx-text-strong)}
.rx-hm-best{position:absolute;top:0;left:0;z-index:3;width:22px;height:22px;display:grid;place-items:center;border-radius:50%;background:var(--rx-surface-2);color:var(--rx-neg);pointer-events:none}
.rx-hm-best>.k-ic{display:block;fill:currentColor;stroke:none}
[data-rx-tile]>.rx-tile.rx-pin{position:absolute!important;top:0!important;right:0!important;z-index:3!important;width:24px!important;height:24px!important;opacity:0!important;transition:opacity var(--rx-dur-1) var(--rx-ease),scale var(--rx-dur-1) var(--rx-ease)!important}
[data-rx-tile]:is(:hover,:focus-within)>.rx-tile.rx-pin,[data-rx-tile]>.rx-tile.rx-pin[aria-pressed=true]{opacity:1!important}
@media (hover:none){[data-rx-tile]>.rx-tile.rx-pin{opacity:1!important}}
[data-rx-add]{order:-99999!important}`;

type Tile = { readonly id: number; readonly el: HTMLElement; readonly wrap: HTMLElement; shown: boolean; pin: ReturnType<typeof tileButton> | null; parts: Map<string, { sig: string; el: HTMLElement }> };

export const start: Start = async (ctx) => {
  const me = await whoIs(ctx);
  if (!me || ctx.signal.aborted) return; // pins and titles belong to an account
  pageCss(CSS);
  ctx.undo(useMotion(reorder));

  const tiles = new Map<Element, Tile>(), names = new Map<number, Person>(), doing = new Map<number, Presence>(), subs = new Map<number, string>();
  const asked = new Set<number>(); // once per visit, and twice more when it failed: a row of 190 friends must not hammer Roblox
  let pins: number[] = [], cats = EMPTY_CATS, at = Date.now();

  // ── one tile ──
  /** Puts, changes or removes one of our elements. The same text leaves the element alone, so nothing blinks. */
  const part = (t: Tile, key: string, sig: string, make: () => HTMLElement, put: (el: HTMLElement) => void) => {
    const old = t.parts.get(key);
    if (old?.sig === sig && old.el.isConnected) return;
    old?.el.remove(); t.parts.delete(key);
    if (!sig) return;
    const el = make();
    put(el); t.parts.set(key, { sig, el });
    if (!old) void enter(el, { from: "fade" });
  };
  const status = (id: number): HTMLElement | null => {
    const p = doing.get(id), line = statusLine(p, at, ctx.get("home.subplace") ? subs.get(subplaceId(p)) ?? "" : "");
    if (!line.text) return null;
    const href = ctx.get("home.presenceLinks") ? presenceHref(p) : null, box = tip(h("div", { class: `rx-hm-status rx-s-${line.kind}` }), "friends", line.text);
    if (!href) { box.append(line.text); return box; }
    // Roblox's tile is one big button and a link inside a button is not allowed. It only opens the game's page: it never joins.
    const go = (e: MouseEvent | KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation();
      if (!real(e)) return;
      if (e.ctrlKey || e.metaKey || ("button" in e && e.button === 1)) window.open(href, "_blank", "noopener"); else location.assign(href);
    };
    const quiet = (e: Event) => e.stopPropagation();
    box.append(h("span", {
      class: "rx-hm-glink", role: "link", tabindex: 0, "data-href": href, onclick: go, onmousedown: quiet, onpointerdown: quiet,
      onauxclick: (e: MouseEvent) => { if (e.button === 1) go(e); }, onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter") go(e); },
    }, line.text));
    return box;
  };
  const draw = (t: Tile) => {
    if (!t.shown || !t.el.isConnected) return;
    const labels = t.el.querySelector<HTMLElement>(LABELS), put = (after: string) => (el: HTMLElement) => { const a = after ? t.el.querySelector(after) : null; if (a) a.after(el); else if (labels) labels.after(el); else t.el.append(el); };
    const organize = ctx.get("friends.categorize"), title = organize && ctx.get("friends.titles") ? titleOf(cats, t.id) : "";
    part(t, "title", title, () => mask(tip(h("div", { class: "rx-hm-title" }, title), "friends", title), "friends"), put(""));
    part(t, "heart", organize && isBest(cats, t.id) ? "on" : "", () => mask(h("span", { class: "rx-hm-best", role: "img", "aria-label": "Best friend", title: "Best friend" }, icon(HEART, 13)), "friends"), (el) => t.el.append(el));

    const name = ctx.get("home.usernames") ? names.get(t.id)?.name ?? "" : "", line = ctx.get("home.status") ? status(t.id) : null, high = metaHeight(ctx.get("home.usernames"), ctx.get("home.status"));
    part(t, "meta", name || line ? `${name}|${line?.className}|${line?.textContent}|${line?.firstElementChild?.getAttribute("data-href")}|${high}` : "", () => mask(h("div", { class: "rx-home-meta", "data-rx-uid": t.id, style: `min-height:${high}px` },
      name ? tip(h("div", { class: "rx-hm-user" }, `@${name}`), "friends", `@${name}`) : null, line), "friends"),
      put(t.el.querySelector(".rx-rv-meta") ? ".rx-rv-meta" : ".rx-hm-title")); // name, title, a banned friend's chip, then this
    const meta = t.parts.get("meta")?.el;
    meta?.parentElement?.setAttribute("data-rx-in", ""); // the space kept for it is used now
    t.el.toggleAttribute("data-rx-status", !!meta && !!line); // Roblox prints the same game in grey: not twice

    const want = ctx.get("home.pins"), on = pins.includes(t.id), label = on ? "Unpin from the front of the row" : "Pin to the front of the row";
    if (!want) { t.pin?.el.remove(); t.pin = null; return; }
    if (!t.pin) {
      t.pin = tileButton({ icon: iPin, label, pressed: on, onPress: () => { setPin(me, t.id, !pins.includes(t.id)).catch((e) => { toast({ text: whyNot(e), kind: "bad" }); }); } });
      t.pin.el.classList.add("rx-pin");
      t.el.append(t.pin.el); // beside Roblox's button, not in it
    } else t.pin.set({ label, pressed: on });
  };
  const clear = (t: Tile) => {
    for (const p of t.parts.values()) p.el.remove();
    t.parts.clear(); t.pin?.el.remove(); t.pin = null;
    t.el.removeAttribute("data-rx-tile"); t.el.removeAttribute("data-rx-status");
    t.el.querySelector("[data-rx-in]")?.removeAttribute("data-rx-in");
    t.wrap.style.order = "";
  };

  // ── order: pins first, then by status when the user chose one ──
  const place = (t: Tile): string => String((ctx.get("home.pins") ? pinOrder(pins, t.id) : 0) || friendRank(ctx.get("home.friendsOrder"), doing.get(t.id)?.kind) || "");
  const arrange = (glide: boolean) => {
    const moved = [...tiles.values()].filter((t) => t.wrap.style.order !== place(t)), list = moved[0]?.wrap.parentElement;
    if (!list) return;
    const go = () => { for (const t of moved) t.wrap.style.order = place(t); };
    if (glide) void reorder(list, go); else go();
  };
  const redraw = () => { for (const t of tiles.values()) draw(t); };

  // ── what Roblox knows ──
  const heard = async (got: Map<number, Presence>) => {
    at = Date.now();
    for (const [i, p] of got) doing.set(i, p);
    const inside = ctx.get("home.subplace") && ctx.get("home.status") ? [...got.values()].map(subplaceId).filter(Boolean) : [];
    if (inside.length) for (const [i, n] of await placeNames(ctx, inside)) subs.set(i, n);
  };
  const wantStatus = () => ctx.get("home.status") || !!ctx.get("home.friendsOrder");
  /** `later`: when to ask again for whom Roblox gave no answer about, ms. */
  const load = async (ids: readonly number[], later: readonly number[] = [20_000, 60_000]) => {
    const need = ids.filter((i) => !asked.has(i));
    if (!need.length) return;
    for (const i of need) asked.add(i);
    const drawn = () => { if (!ctx.signal.aborted) { redraw(); arrange(!!ctx.get("home.friendsOrder")); } }; // each as it comes: a slow one holds nothing back
    await Promise.all([
      ctx.get("home.usernames") ? people(ctx, need).then((got) => { for (const [i, p] of got) names.set(i, p); }).catch(() => {}).then(drawn) : null,
      wantStatus() ? presences(ctx, need).then(heard).catch(() => {}).then(drawn) : null,
    ]);
    if (ctx.signal.aborted) return;
    const lost = need.filter((i) => (ctx.get("home.usernames") && !names.has(i)) || (wantStatus() && !doing.has(i)));
    if (lost.length && later.length) ctx.after(later[0]!, () => { for (const i of lost) asked.delete(i); void load(lost, later.slice(1)); });
  };
  /** Roblox keeps its own badge live. Ours was asked once: a friend whose badge now says something else is asked for again. */
  const outdated = (t: Tile): boolean => {
    const p = doing.get(t.id), badge = t.el.querySelector<HTMLElement>(BADGE);
    const kind = !badge ? "offline" : badge.matches(".icon-game") ? "ingame" : badge.matches(".icon-studio") ? "studio" : "online";
    const where = kind === "ingame" || kind === "studio" ? badge!.title.trim() : "";
    return !!p && (p.kind !== kind || (!!where && p.location !== where));
  };
  let due = false;
  const recheck = () => {
    if (due) return;
    due = true;
    ctx.after(500, () => {
      due = false;
      if (!wantStatus()) return;
      const ids = [...tiles.values()].filter(outdated).map((t) => t.id).slice(0, PART);
      if (ids.length) void presencesNow(ctx, ids).then(heard).then(() => { if (ctx.signal.aborted) return; redraw(); arrange(!!ctx.get("home.friendsOrder")); }).catch(() => {});
    });
  };
  let queue: Tile[] = [];
  /** Tiles that came on screen in the same frame ask together, and take the friends after them along: 190 friends are two requests, not twenty. */
  const show = (t: Tile) => {
    if (queue.push(t) > 1) return;
    ctx.frame(() => {}, () => {
      const seen = queue; queue = [];
      const row = [...document.querySelectorAll(LINK)].map(linkId), first = Math.min(...seen.map((s) => row.indexOf(s.id)).filter((i) => i >= 0));
      const ahead = Number.isFinite(first) ? row.slice(first).filter((i) => i && !asked.has(i)).slice(0, PART) : [];
      if (seen.some((s) => !asked.has(s.id))) void load([...new Set([...seen.map((s) => s.id), ...ahead])].slice(0, PART));
      for (const s of seen) draw(s);
    });
  };

  // ── start ──
  const store = Promise.all([readPins(me).then((p) => { pins = p; }), readCats(me).then((c) => { cats = c; })]).catch(() => {}); // unreadable: the row stays Roblox's
  onSaved(ctx, me, { pins(p) { pins = p; redraw(); arrange(true); }, cats(c) { cats = c; redraw(); } });
  await store;
  if (ctx.signal.aborted) return;
  let glide = false;
  ctx.each(LINK, (a) => {
    const el = a.closest<HTMLElement>(TILE), wrap = el && wrapOf(el), id = linkId(a);
    if (!el || !wrap || !id) return;
    const t: Tile = { id, el, wrap, shown: false, pin: null, parts: new Map() };
    tiles.set(a, t);
    el.setAttribute("data-rx-tile", "");
    wrap.style.order = place(t);
    ctx.near(el, () => { if (tiles.get(a) !== t) return; t.shown = true; show(t); }); // Roblox reuses tiles for other people: an old answer never lands here
    if (glide && ctx.get("home.friendsOrder")) void load([id]);
    return () => { if (tiles.get(a) === t) tiles.delete(a); clear(t); };
  }, { attrs: ["href"] });
  glide = true;
  ctx.each(`${ROW} ${BADGE}`, () => { recheck(); return recheck; }, { attrs: ["class", "title"] });
  // Roblox's own "Add Friends" tile stays in front of the pins
  ctx.each(`${ROW} .add-friends-icon-container`, (el) => { const w = wrapOf(el); w?.setAttribute("data-rx-add", ""); return () => w?.removeAttribute("data-rx-add"); });

  const order = () => { if (ctx.get("home.friendsOrder")) void load([...tiles.values()].map((t) => t.id)); arrange(true); };
  if (ctx.get("home.friendsOrder")) order();
  ctx.watch(["home.pins", "home.friendsOrder", "home.usernames", "home.status", "home.subplace", "home.presenceLinks", "friends.categorize", "friends.titles"], () => {
    // a line that was off was never asked for
    const lack = (ctx.get("home.usernames") && !names.size) || ((ctx.get("home.status") || ctx.get("home.friendsOrder")) && !doing.size) || (ctx.get("home.subplace") && !subs.size);
    if (lack) { asked.clear(); void load([...tiles.values()].filter((t) => t.shown).map((t) => t.id)); }
    redraw(); order();
  });
};
