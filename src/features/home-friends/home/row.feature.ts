// The friends row on Home: @username, status, your title, a heart and a pin on each friend, and the order of the row. Roblox's tiles are dressed, never moved.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:112157-112182 (friends order), src/main-deferred/chunk-153.js:296-345 (place names)
import { h, type Feature, type Start } from "../../../core";
import { whoIs } from "../../../core/net";
import { enter, icon, mask, pageCss, real, tip } from "../../../ui";
import { reorder, tileButton } from "../../../ui/flow.shared";
import { iPin } from "../../../ui/icons";
import { toast } from "../../../ui/toast.shared";
import { people, placeNames, presences, presencesNow } from "../data/api.shared";
import { EMPTY_CATS, HEART, isBest, titleOf, type CategoryState } from "../data/cats";
import { pinOrder } from "../data/pins";
import { presenceHref, statusLine, subplaceId, type Presence } from "../data/presence";
import { chunk } from "../data/read";
import { onSaved, readCats, readPins, setPin, whyNot } from "../data/store.shared";
import { LABELS, LINK, linkId, metaHeight, ROW, TILE, wrapOf } from "./dom";
import { friendRank, subplaceIds } from "./row-model";
import { useMotion } from "./row-motion.shared";

export const feature: Feature = { on: { any: ["home.usernames", "home.status", "home.pins", "home.friendsOrder", "friends.categorize"] }, pages: ["home"], when: { near: `${ROW} ${TILE}` } };

// The heights are metaHeight's: 16 for the name, 32 for two lines of status. The pin ends at 24 px, above the arrows.
const CSS = `[data-rx-tile]{position:relative}[data-rx-status] ${LABELS} div.content-muted{display:none!important}
.rx-home-meta,.rx-hm-title{width:0;min-width:100%;text-align:center;font-size:12px;line-height:16px;font-weight:400;color:var(--rx-text-muted)}
.rx-hm-title,.rx-hm-user{height:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rx-hm-title{color:var(--rx-text-strong)}
.rx-hm-status{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere}
.rx-s-ingame,.rx-s-studio,.rx-s-online{color:var(--rx-text)}.rx-s-ingame{color:var(--rx-pos)}
.rx-s-ingame::before,.rx-s-studio::before,.rx-s-online::before{content:"";display:inline-block;width:6px;height:6px;margin-right:4px;border-radius:50%;vertical-align:1px;background:var(--rx-link)}.rx-s-ingame::before{background:var(--rx-pos)}.rx-s-studio::before{background:var(--rx-warn)}
.rx-hm-glink{cursor:pointer}.rx-hm-glink:hover{text-decoration:underline}.rx-hm-glink:focus-visible{outline:2px solid var(--rx-focus);outline-offset:-2px}
.rx-hm-best{position:absolute;top:0;left:0;z-index:1;display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:var(--rx-surface-2);color:var(--rx-neg);box-shadow:0 0 0 1px var(--rx-line);pointer-events:none}.rx-hm-best>.k-ic{fill:currentColor;stroke:none}
.rx-tile.rx-pin{position:absolute!important;top:0!important;right:0!important;z-index:1!important;width:24px!important;height:24px!important;opacity:0!important}
.rx-tile.rx-pin:is([data-rx-tile]:hover>*,[data-rx-tile]:focus-within>*,[aria-pressed=true]){opacity:1!important}@media (hover:none){.rx-tile.rx-pin{opacity:1!important}}`;

/** People per request, and how many are asked for at once. */
const BATCH = 100, AGAIN = [20_000, 60_000];
/** Roblox changes several badges in one go: long enough to catch them all, short enough to feel live. */
const BADGE_WAIT = 500;

type Tile = {
  id: number; tile: HTMLElement; wrap: HTMLElement; near: boolean;
  title: HTMLElement | null; best: HTMLElement | null; meta: HTMLElement | null; user: HTMLElement | null; status: HTMLElement | null; said: string;
  pin: ReturnType<typeof tileButton> | null;
  /** The badge we last had a fresh answer for. Forgotten as soon as the badge says anything else. */
  settled: string | null;
};

/** A link inside Roblox's tile button, where an <a> is not allowed. It opens the game's page and never joins. */
function gameLink(href: string, text: string): HTMLElement {
  const el = h("span", { class: "rx-hm-glink", role: "link", tabindex: 0, "data-href": href }, text);
  const go = (e: MouseEvent | KeyboardEvent) => {
    e.preventDefault();
    if (!real(e)) return;
    if (e.ctrlKey || e.metaKey || e.type === "auxclick") open(href, "_blank", "noopener"); else location.assign(href);
  };
  for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "auxclick", "keydown", "keyup"] as const) el.addEventListener(type, (e) => {
    e.stopPropagation(); // Roblox's tile is one big button
    if (type === "click" || type === "auxclick" && (e as MouseEvent).button === 1 || type === "keydown" && (e as KeyboardEvent).key === "Enter" && !(e as KeyboardEvent).repeat) go(e as MouseEvent);
    else if (type === "mousedown" && (e as MouseEvent).button === 1) e.preventDefault(); // no scroll mode of the browser
  });
  return el;
}

export const start: Start = async (ctx) => {
  const me = await whoIs(ctx);
  if (!me || ctx.signal.aborted) return;
  pageCss(CSS);
  const front = ctx.style(""), tiles = new Map<Element, Tile>();
  ctx.undo(useMotion(reorder));

  // ── saved on this device ──
  let pins: readonly number[] | null = null, cats: CategoryState | null = null;
  onSaved(ctx, me, { pins(p) { pins = p; if (tiles.size) { changed(); wantSoon(); } }, cats(s) { cats = s; for (const t of tiles.values()) draw(t); } });
  const [savedPins, savedCats] = await Promise.all([readPins(me).catch(() => []), readCats(me).catch(() => EMPTY_CATS)]);
  if (ctx.signal.aborted) return;
  pins ??= savedPins; cats ??= savedCats;

  // ── asking ──
  /** Asks for every id once, 100 at a time. A lost request goes out again (Ctx.again). Who is missing in a good answer is asked for twice more, then left alone. */
  const topic = <T>(wanted: () => boolean, ask: (ids: number[]) => Promise<ReadonlyMap<number, T>>, then: () => void) => {
    const got = new Map<number, T>(), asked = new Set<number>();
    const send = (ids: number[], turn: number): Promise<void> => ctx.again(async () => {
      if (!wanted()) { for (const id of ids) asked.delete(id); return; } // switched off meanwhile
      const answer = await ask(ids);
      if (ctx.signal.aborted) return;
      for (const [id, v] of answer) got.set(id, v);
      if (answer.size) then();
      const left = ids.filter((id) => !got.has(id)), wait = AGAIN[turn];
      if (left.length && wait) ctx.after(wait, () => { void send(left, turn + 1); });
    });
    return { got, asked, want(ids: readonly number[]) {
      const fresh = [...new Set(ids)].filter((id) => !asked.has(id));
      for (const part of chunk(fresh, BATCH)) { for (const id of part) asked.add(id); void send(part, 0); }
    } };
  };
  const byStatus = () => friendRank(ctx.get("home.friendsOrder"), "online") > 0, wantsStatus = () => ctx.get("home.status") || byStatus(), wantsPlaces = () => ctx.get("home.status") && ctx.get("home.subplace");
  const drawAll = () => { for (const t of tiles.values()) draw(t); };
  const names = topic(() => ctx.get("home.usernames"), (ids) => people(ctx, ids), drawAll);
  const places = topic(wantsPlaces, (ids) => placeNames(ctx, ids), drawAll);
  const heard = () => { drawAll(); if (byStatus()) arrange(true); if (wantsPlaces()) places.want(subplaceIds(status.got)); };
  const status = topic<Presence>(wantsStatus, (ids) => presences(ctx, ids), () => { heard(); look(); });

  let onScreen = false;
  /** Its own row hides a pinned friend's tile, so that never comes on screen: the whole row counts for it. Any sooner, and it would be asked for alone. The badge in it stays live. */
  const wantsPinned = (t: Tile) => onScreen && ctx.get("home.pins") && !!pins?.includes(t.id);
  /** Tiles on screen, pinned friends, and the friends behind those on screen up to a full request. With an order by status everybody. */
  const want = () => {
    const row = [...document.querySelectorAll(LINK)].map((a) => tiles.get(a)).filter((t) => t !== undefined);
    const next = (asked: ReadonlySet<number>): number[] => {
      const open = row.filter((t) => !asked.has(t.id)), first = open.findIndex((t) => t.near), near = open.filter((t) => t.near || wantsPinned(t));
      return [...new Set([...near, ...first < 0 ? [] : open.slice(first)])].slice(0, Math.max(near.length, BATCH)).map((t) => t.id);
    };
    if (ctx.get("home.usernames")) names.want(next(names.asked));
    if (wantsStatus()) status.want(byStatus() ? row.map((t) => t.id) : next(status.asked));
    if (wantsPlaces()) places.want(subplaceIds(status.got));
  };

  // ── Roblox's own badge is live: when it says something else than our line, only those people are asked for again ──
  let looking = false;
  /** Who and where a badge was seen. Before that an empty box says nothing: Roblox may still have to fill it. */
  const badged = new Set<number>(), spots = new WeakSet<Element>();
  const badgeOf = (t: Tile) => {
    const badge = t.tile.querySelector(".avatar-status")?.firstElementChild, kind = !badge ? "offline" : badge.matches(".icon-game") ? "ingame" : badge.matches(".icon-studio") ? "studio" : "online", game = badge?.getAttribute("title")?.trim(), says = `${kind} ${game}`;
    if (badge) { badged.add(t.id); spots.add(t.tile).add(t.wrap); }
    if (says !== t.settled) t.settled = null;
    return { kind, game, says, sure: !!badge || badged.has(t.id) || spots.has(t.tile) || spots.has(t.wrap) };
  };
  /** The badge, when it says something else than `p` and was not asked about yet. */
  const outdated = (t: Tile, p: Presence): string | null => {
    const { kind, game, says, sure } = badgeOf(t);
    if (!sure || says === t.settled) return null;
    return kind !== p.kind || (kind === "ingame" || kind === "studio") && !!game && game !== p.location ? says : null;
  };
  const look = () => {
    if (looking || !wantsStatus()) return;
    looking = true;
    ctx.after(BADGE_WAIT, () => { looking = false; void ctx.again(async () => { // a lost answer is asked for again, for those who are still out of date by then
      const old = new Map<Tile, string>();
      for (const t of tiles.values()) { const p = status.got.get(t.id), says = p && old.size < BATCH ? outdated(t, p) : null; if (says) old.set(t, says); }
      if (!old.size || document.hidden || !wantsStatus()) return; // hidden: one question when the user is back, not one per badge
      const now = await presencesNow(ctx, [...new Set([...old.keys()].map((t) => t.id))]);
      if (ctx.signal.aborted) return;
      for (const [t, says] of old) if (now.has(t.id)) t.settled = says;
      for (const [id, p] of now) status.got.set(id, p);
      heard();
      if (old.size === BATCH && now.size) look(); // there may be more
    }); });
  };
  const badges = new MutationObserver(() => { for (const t of tiles.values()) badgeOf(t); look(); });
  ctx.undo(() => badges.disconnect());

  // ── drawing ──
  /** The same words leave a line alone, a new one fades in. `put` keeps it at its place. */
  const line = (old: HTMLElement | null, cls: string, text: string, put: (el: HTMLElement) => void): HTMLElement | null => {
    if (!text) { old?.remove(); return null; }
    const el = old ?? mask(h("div", { class: cls }), "friends");
    if (el.textContent !== text) { el.textContent = text; tip(el, "friends", text); }
    put(el);
    if (!old) void enter(el, { from: "fade" });
    return el;
  };
  const after = (at: Element) => (el: HTMLElement) => { if (at.nextElementSibling !== el) at.after(el); };
  const draw = (t: Tile) => {
    const atEnd = (el: HTMLElement) => { if (el.parentElement !== t.tile) t.tile.append(el); }; // Roblox renamed its labels
    const labels = t.tile.querySelector(LABELS), mine = cats;
    if (!t.near || !mine) return;
    const own = ctx.get("friends.categorize"), withName = ctx.get("home.usernames"), withStatus = ctx.get("home.status");
    t.title = line(t.title, "rx-hm-title", own && ctx.get("friends.titles") ? titleOf(mine, t.id) : "", labels ? after(labels) : atEnd);

    const best = own && isBest(mine, t.id);
    if (best && !t.best) { t.best = mask(h("span", { class: "rx-hm-best", role: "img", "aria-label": "Best friend" }, icon(HEART, 12)), "friends"); t.tile.append(t.best); void enter(t.best, { from: "fade" }); }
    else if (!best) { t.best?.remove(); t.best = null; }

    const pinned = !!pins?.includes(t.id);
    if (ctx.get("home.pins")) {
      const said = { label: pinned ? "Unpin from the front of the row" : "Pin to the front of the row", pressed: pinned };
      if (t.pin) t.pin.set(said);
      else {
        t.pin = tileButton({ icon: iPin, ...said, onPress: () => {
          const on = !pins?.includes(t.id);
          t.pin?.set({ pressed: on }); // at once: saving can take a second, and a second press then would undo it
          setPin(me, t.id, on).catch((e) => { draw(t); toast({ text: whyNot(e), kind: "bad" }); });
        } });
        t.pin.el.classList.add("rx-pin");
        t.tile.append(t.pin.el);
      }
    } else { t.pin?.el.remove(); t.pin = null; }

    const name = withName ? names.got.get(t.id)?.name : "", p = withStatus ? status.got.get(t.id) : undefined, { kind, text } = statusLine(p, Date.now(), places.got.get(wantsPlaces() ? subplaceId(p) : 0)), href = ctx.get("home.presenceLinks") ? presenceHref(p) : null;
    if (name || text) {
      const meta = t.meta ??= h("div", { class: "rx-home-meta", "data-rx-uid": t.id });
      meta.style.height = `${metaHeight(withName, withStatus)}px`;
      let at: Element | null = t.title ?? labels;
      while (at?.nextElementSibling?.matches(".rx-rv-meta")) at = at.nextElementSibling; // a banned friend's chip comes first
      (at ? after(at) : atEnd)(meta);
      t.user = line(t.user, "rx-hm-user", name ? `@${name}` : "", (el) => { if (meta.firstChild !== el) meta.prepend(el); });
      const said = `${kind} ${href} ${text}`, old = t.status;
      if (!text) { old?.remove(); t.status = null; t.said = ""; }
      else if (t.said !== said) {
        const el = t.status ??= mask(h("div"), "friends");
        el.className = `rx-hm-status rx-s-${kind}`; el.replaceChildren(href ? gameLink(href, text) : text); tip(el, "friends", text);
        t.said = said;
        if (!old) { meta.append(el); void enter(el, { from: "fade" }); }
      }
    } else { t.meta?.remove(); t.meta = t.user = t.status = null; t.said = ""; }
    t.tile.toggleAttribute("data-rx-status", !!t.status);
    t.tile.toggleAttribute("data-rx-tile", !!(t.title || t.best || t.pin || t.meta));
    labels?.closest("#friend-tile-button>div")?.toggleAttribute("data-rx-in", !!t.meta);
  };
  const undress = (t: Tile) => {
    for (const el of [t.title, t.best, t.meta, t.pin?.el]) el?.remove();
    for (const a of ["data-rx-status", "data-rx-tile"]) t.tile.removeAttribute(a);
    t.tile.querySelector("[data-rx-in]")?.removeAttribute("data-rx-in");
    t.wrap.style.order = "";
  };

  // ── order: CSS only, on Roblox's own wrapper of each tile ──
  let glides = false, arranging = false, first = true;
  const place = () => {
    arranging = false;
    if (ctx.signal.aborted) return;
    const pinning = ctx.get("home.pins"), order = ctx.get("home.friendsOrder"), sorted = byStatus(), moves: (() => void)[] = [];
    for (const t of tiles.values()) {
      const n = (pinning && pinOrder(pins ?? [], t.id)) || (sorted ? friendRank(order, status.got.get(t.id)?.kind) : 0), css = n ? String(n) : "";
      if (t.wrap.style.order !== css) moves.push(() => { t.wrap.style.order = css; });
    }
    front(sorted || pinning && pins?.length ? "[data-rx-add]{order:-9999!important}" : ""); // Add Friends stays in front of the pins
    const list = [...tiles.values()][0]?.wrap.parentElement, run = () => { for (const m of moves) m(); };
    if (moves.length && list) { if (glides && !first) void reorder(list, run); else run(); }
    if (tiles.size && (!sorted || status.got.size)) first = false; // the order they are dressed in; by status that one needs the answer
    glides = false;
  };
  const arrange = (glide: boolean) => { glides ||= glide; if (!arranging) { arranging = true; queueMicrotask(place); } };
  function changed(): void { drawAll(); arrange(true); }

  // ── the tiles ──
  let wanting = false;
  const wantSoon = () => { if (!wanting) { wanting = true; queueMicrotask(() => { wanting = false; if (!ctx.signal.aborted) want(); }); } }; // tiles that come together ask together
  ctx.each(ROW, (el) => ctx.near(el, () => { onScreen = true; wantSoon(); })); // the browser says this together with the tiles
  ctx.each(LINK, (a) => {
    const tile = a.closest<HTMLElement>(TILE), wrap = tile && wrapOf(tile), id = linkId(a);
    if (!tile || !wrap || !id) return;
    const t: Tile = { id, tile, wrap, near: false, title: null, best: null, meta: null, user: null, status: null, said: "", pin: null, settled: null };
    tiles.set(a, t);
    const off = ctx.near(tile, () => { t.near = true; draw(t); wantSoon(); });
    if (a.parentElement) badges.observe(a.parentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "title"] });
    arrange(false); if (byStatus() || wantsPinned(t)) wantSoon();
    badgeOf(t); look(); // it may come with a badge that is newer than our answer
    return () => { off(); tiles.delete(a); undress(t); };
  }, { attrs: ["href"] });
  // Roblox writes the labels anew, or another feature puts its chip there: our lines go behind them again
  ctx.each(`${ROW} ${TILE} ${LABELS},${ROW} ${TILE} .rx-rv-meta`, (el) => { const a = el.closest(TILE)?.querySelector(LINK), t = a && tiles.get(a); if (t) draw(t); });
  ctx.each(`${ROW} ${TILE} .add-friends-icon-container`, (el) => { const wrap = wrapOf(el); wrap?.setAttribute("data-rx-add", ""); return () => wrap?.removeAttribute("data-rx-add"); });
  ctx.watch(["home.usernames", "home.status", "home.pins", "home.friendsOrder", "home.subplace", "home.presenceLinks", "friends.categorize", "friends.titles"], () => { want(); changed(); });
  ctx.back(5_000, () => { drawAll(); look(); }); // "Last online 5m ago" has moved on, and so have the badges
};
