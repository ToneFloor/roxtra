// The friends row on Home: @username, status, your title, the heart and the pin on Roblox's own tiles, and the order of the row.
// Everything that happens (a new tile, a badge, an answer, a setting, a save) ends in `soon()`: one pass that writes only what is different.
import { h, type Feature, type Start } from "../../../core";
import { AGAIN, passes, shown } from "../../../core/again";
import { whoIs } from "../../../core/net";
import { enter, icon, mask, pageCss, real, tip } from "../../../ui";
import { reorder, tileButton } from "../../../ui/flow.shared";
import { iPin } from "../../../ui/icons";
import { toast } from "../../../ui/toast.shared";
import { people, placeNames, presences, presencesNow, type Person } from "../data/api.shared";
import { BEST_LABEL, EMPTY_CATS, HEART, isBest, titleOf, type CategoryState } from "../data/cats";
import { pinOrder, togglePinned } from "../data/pins";
import { presenceHref, statusLine, subplaceId, type Presence } from "../data/presence";
import { chunk } from "../data/read";
import { onSaved, readCats, readPins, setPin, whyNot } from "../data/store.shared";
import { LABELS, LINK, linkId, metaHeight, ROW, TILE, wrapOf } from "./dom";
import { friendRank, subplaceIds } from "./row-model";
import { useMotion } from "./row-motion.shared";

export const feature: Feature = {
  on: { any: ["home.usernames", "home.status", "home.pins", "home.friendsOrder", "friends.categorize"] }, pages: ["home"], when: { near: `${ROW} ${TILE}` },
};

/** People in one question, at most. */
const MOST = 100;
/** ms. Roblox changes the badges of one update within a few frames; under half a second still feels live. */
const BADGES = 400;
/** ms until whom Roblox left out is asked for again. Three times, 12 minutes in all. */
const LEFT_OUT = [60_000, 180_000, 480_000];

// The dot's shape differs too, for who can't tell the colours apart: online a ring, in a game a disc, in Studio a square. The link's see-through outline shows in high contrast mode, where backgrounds go.
// contain: a long name must not make Roblox's button wider. The pin is 24 px at the very top: the arrows start 29 px down (arrows.feature.ts)
const CSS = `[data-rx-tile]{position:relative}[data-rx-status] ${LABELS}>div.content-muted{display:none!important}
.rx-hm-title,.rx-home-meta{box-sizing:border-box;flex:none;align-self:stretch;contain:inline-size;overflow:hidden;text-align:center;font-size:12px;line-height:16px;color:var(--rx-text)}
.rx-hm-title{height:16px;font-weight:600;color:var(--rx-text-strong)}.rx-hm-title,.rx-hm-user{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rx-hm-user{height:16px;color:var(--rx-text-muted)}
.rx-hm-status{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;max-height:32px;overflow:hidden;overflow-wrap:anywhere;white-space:normal}.rx-hm-status[data-rx-kind=offline]{color:var(--rx-text-muted)}
.rx-hm-status:not([data-rx-kind=offline])::before{content:"";box-sizing:border-box;display:inline-block;width:8px;height:8px;margin-inline-end:5px;border:2px solid;border-radius:4px;color:var(--rx-text-strong)}
.rx-hm-status:is([data-rx-kind=ingame],[data-rx-kind=studio])::before{background:currentColor;color:var(--rx-pos)}.rx-hm-status[data-rx-kind=studio]::before{border-radius:1px;color:var(--rx-warn)}
.rx-hm-glink{cursor:pointer;border-radius:3px}.rx-hm-glink:hover{background:var(--rx-hover);color:var(--rx-text-strong)}.rx-hm-glink:focus-visible{outline:1px solid transparent;background:var(--rx-text-strong);color:var(--rx-surface-0)}
.rx-hm-best{position:absolute;inset:0 auto auto 0;z-index:1;box-sizing:border-box;padding:2px;border:2px solid var(--rx-surface-0);border-radius:50%;background:var(--rx-neg);color:var(--rx-on-neg);pointer-events:none}.rx-hm-best>.k-ic{display:block;fill:currentColor}
.rx-tile.rx-pin{position:absolute!important;inset:0 0 auto auto!important;z-index:1!important;width:24px!important;height:24px!important}
@media (hover:hover){[data-rx-tile]:not(:hover,:focus-within)>.rx-pin:not([aria-pressed=true]){opacity:0!important}}`;

type Badge = { key: string; kind: Presence["kind"]; name: string };
type Part = "title" | "user" | "status" | "box" | "heart";
type Tile = { [K in Part]?: HTMLElement } & {
  id: number; tile: HTMLElement; near: boolean; order: number; badge: Badge | null; href: string; on?: boolean; pin?: ReturnType<typeof tileButton>; column?: Element | null;
};

const say = (el: HTMLElement, words: string): void => { if (el.textContent !== words) { el.textContent = words; tip(el, "friends", words); } };
const drop = (t: Tile, ...parts: Part[]): void => { for (const p of parts) { t[p]?.remove(); delete t[p]; } };
/** Words that open the game's page. Inside Roblox's button a real link is not allowed, so this one does by hand what a link does. */
function gameLink(t: Tile): HTMLElement {
  const el = h("span", { class: "rx-hm-glink", role: "link", tabindex: "0" });
  const open = (aside: boolean) => { if (!t.href) return; if (aside) window.open(t.href, "_blank", "noopener"); else location.assign(t.href); };
  for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend", "click", "auxclick", "dblclick", "contextmenu"]) el.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  el.addEventListener("mousedown", (e) => { if (e.button === 1) e.preventDefault(); }); // the browser's scroll mode
  el.addEventListener("click", (e) => { e.preventDefault(); if (real(e)) open(e.ctrlKey || e.metaKey); });
  el.addEventListener("auxclick", (e) => { if (e.button === 1 && real(e)) { e.preventDefault(); open(true); } });
  for (const type of ["keydown", "keyup"] as const) el.addEventListener(type, (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.stopPropagation(); e.preventDefault(); // both: Roblox's button around it is pressed by the browser itself, by Space even when nothing bubbles
    if (e.key === "Enter" && type === "keydown" && !e.repeat && real(e)) open(e.ctrlKey || e.metaKey);
  });
  return el;
}
/** Title, then the chips of another feature, then our box, all behind Roblox's labels. Without labels: at the end of the tile. */
function put({ tile, title, box }: Tile): void {
  const labels = tile.querySelector(LABELS);
  const behind = (before: Element | null | undefined, el: HTMLElement) => {
    if (!before) { if (el.parentElement !== tile) tile.append(el); } else if (before.nextElementSibling !== el) before.after(el);
  };
  if (title) behind(labels, title);
  const chips = [...labels?.parentElement?.children ?? []].filter((el) => el.matches(".rx-rv-meta"));
  if (box) behind(chips.at(-1) ?? title ?? labels, box);
}

type Saved = { pins: number[]; cats: CategoryState };

export const start: Start = async (ctx) => {
  const me = await whoIs(ctx);
  if (!me || ctx.signal.aborted) return;
  pageCss(CSS);
  const tiles = new Map<Element, Tile>(), names = new Map<number, Person>(), doing = new Map<number, Presence>(), spots = new Map<number, string>();
  let queued = true, rowNear = false; // true: nothing is drawn before the end of `start`
  function soon(): void { if (!queued) { queued = true; queueMicrotask(draw); } }

  let saved: Partial<Saved> = {};
  const hear = (news: Partial<Saved>) => { saved = { ...saved, ...news }; soon(); };
  onSaved(ctx, me, { pins: (pins) => hear({ pins }), cats: (cats) => hear({ cats }) });
  // What can't be read counts as nothing saved; an edit then refuses by itself
  await Promise.all([
    readPins(me).catch(() => []).then((pins) => { saved = { pins, ...saved }; }), // heard meanwhile: that is newer
    readCats(me).catch(() => EMPTY_CATS).then((cats) => { saved = { cats, ...saved }; }),
  ]);
  if (ctx.signal.aborted) return;
  const cats = () => saved.cats ?? EMPTY_CATS;
  /** Pins on their way to being saved: user id to pinned or not. */
  const saving = new Map<number, boolean>();
  const setTo = (pins: number[], id: number, on: boolean) => pins.includes(id) === on ? pins : togglePinned(pins, id);
  const pinned = (): number[] => ctx.get("home.pins") ? [...saving].reduce((pins, [id, on]) => setTo(pins, id, on), saved.pins ?? []) : [];
  const press = (id: number) => {
    if (saving.has(id)) return; // a double click means it once
    const on = !pinned().includes(id);
    saving.set(id, on); soon();
    setPin(me, id, on).then(() => { saved.pins = setTo(saved.pins ?? [], id, on); }, (e) => { toast({ text: whyNot(e), kind: "bad" }); }) // only this friend: two saves can end in either order
      .finally(() => { saving.delete(id); soon(); });
  };

  // ── one tile ──
  function dress(t: Tile, mine: readonly number[]): void {
    const { id, tile } = t, fresh: HTMLElement[] = [], sorted = ctx.get("friends.categorize"), withNames = ctx.get("home.usernames"), withStatus = ctx.get("home.status");
    /** There while it is wanted. What is new fades in. */
    const part = (key: Part, wanted: boolean, make: () => HTMLElement): HTMLElement | undefined => {
      if (!wanted) drop(t, key); else if (!t[key]) fresh.push(t[key] = mask(make(), "friends"));
      return t[key];
    };
    const line = (key: Part, words: string) => { const el = part(key, !!words, () => h("div", { class: `rx-hm-${key}` })); if (el) say(el, words); };
    line("title", sorted && ctx.get("friends.titles") ? titleOf(cats(), id) : "");
    const name = withNames && names.get(id)?.name;
    line("user", name ? `@${name}` : "");

    const p = withStatus ? doing.get(id) : undefined, now = statusLine(p, Date.now(), ctx.get("home.subplace") ? spots.get(subplaceId(p)) : undefined);
    t.href = (ctx.get("home.presenceLinks") && presenceHref(p)) || "";
    const status = part("status", !!now.text, () => h("div", { class: "rx-hm-status" }));
    if (status) {
      if (status.getAttribute("data-rx-kind") !== now.kind) status.setAttribute("data-rx-kind", now.kind);
      let words = status.firstElementChild as HTMLElement | null; // kept while it stays a link or stays none: it can have the focus
      if (!words || words.matches(".rx-hm-glink") !== !!t.href) status.replaceChildren(words = t.href ? gameLink(t) : h("span"));
      if (t.href && words.getAttribute("data-href") !== t.href) words.setAttribute("data-href", t.href); // shows where it goes; a press uses t.href
      say(words, now.text);
    }

    if (t.user || t.status) {
      const box = t.box ??= h("div", { class: "rx-home-meta", "data-rx-uid": id });
      box.style.height = `${metaHeight(withNames, withStatus)}px`; // also with one line missing: nothing below moves when it comes
      if (t.user && t.user.parentElement !== box) box.prepend(t.user);
      if (t.status && t.status.parentElement !== box) box.append(t.status);
    } else drop(t, "box");
    put(t);

    const heart = part("heart", sorted && isBest(cats(), id), () => h("span", { class: "rx-hm-best", role: "img", "aria-label": BEST_LABEL }, icon(HEART, 12)));
    if (heart && heart.parentElement !== tile) tile.append(heart);
    if (ctx.get("home.pins")) {
      const on = mine.includes(id), state = { label: on ? "Unpin" : "Pin to the front", pressed: on };
      if (!t.pin) { t.pin = tileButton({ icon: iPin, ...state, onPress: () => press(id) }); t.pin.el.classList.add("rx-pin"); } else if (t.on !== on) t.pin.set(state);
      t.on = on;
      if (t.pin.el.parentElement !== tile) tile.append(t.pin.el);
    } else unpin(t);
    mark(t);
    for (const el of fresh) void enter(el, { from: "fade" });
  }
  const unpin = (t: Tile) => { t.pin?.el.remove(); delete t.pin; };
  /** Tells the CSS, here and in sections.feature.ts (which keeps room in the column until our box is there), what of ours is on the tile. */
  function mark(t: Tile): void {
    const column = t.box?.closest("#friend-tile-button>*") ?? null;
    if (t.column !== column) { t.column?.removeAttribute("data-rx-in"); column?.setAttribute("data-rx-in", ""); t.column = column; }
    t.tile.toggleAttribute("data-rx-status", !!t.status);
    t.tile.toggleAttribute("data-rx-tile", [t.title, t.box, t.heart, t.pin].some(Boolean));
  }
  const undress = (t: Tile) => { drop(t, "title", "user", "status", "box", "heart"); unpin(t); mark(t); };

  // ── the order ──
  /** What we wrote on which wrapper, and the wrappers whose first place has been seen: only those glide. */
  let written = new Map<HTMLElement, number>();
  const settled = new WeakSet<HTMLElement>();
  function arrange(mine: readonly number[]): void {
    const next = new Map<HTMLElement, number>(), wraps: HTMLElement[] = [], how = ctx.get("home.friendsOrder");
    for (const t of tiles.values()) {
      const wrap = wrapOf(t.tile);
      t.order = pinOrder(mine, t.id) || friendRank(how, doing.get(t.id)?.kind);
      if (!wrap) continue;
      wraps.push(wrap); if (t.order) next.set(wrap, t.order);
    }
    const add = document.querySelector(`${ROW} ${TILE} .add-friends-icon-container`)?.closest(TILE), first = add && wrapOf(add);
    if (first && mine.length) next.set(first, -mine.length - 1); // the first pin has -mine.length
    const other = [...new Set([...written.keys(), ...next.keys()])].filter((w) => written.get(w) !== next.get(w));
    written = next;
    if (other.length) {
      const write = () => { for (const w of other) w.style.order = String(next.get(w) ?? ""); }, list = wraps[0]?.parentElement;
      if (list && wraps.some((w) => settled.has(w))) void reorder(list, write); else write();
    }
    if (!uses.order() || doing.size) for (const w of wraps) settled.add(w);
  }
  /** The tiles as they stand in the row. */
  const row = (): Tile[] => [...document.querySelectorAll(LINK)].flatMap((a) => tiles.get(a) ?? []).sort((a, b) => a.order - b.order);

  // ── asking ──
  const uses = {
    names: () => ctx.get("home.usernames"),
    order: () => friendRank(ctx.get("home.friendsOrder"), "offline") > 0,
    status: () => ctx.get("home.status") || uses.order(),
    places: () => ctx.get("home.subplace") && ctx.get("home.status"),
  };
  /** Those a good answer left out. After a pause, longer each time, `free` lets them be asked for again; in the end nobody does. */
  function patience(free: (id: number) => void) {
    const times = new Map<number, number>(), waiting = new Set<number>();
    const release = (ids: Iterable<number>) => { for (const id of ids) if (waiting.delete(id)) free(id); };
    return {
      wait(ids: readonly number[]): void {
        const turns = new Map<number, number[]>(); // one timer for all with the same pause: they are asked for together
        for (const id of ids) {
          const n = times.get(id) ?? 0;
          if (n >= LEFT_OUT.length) continue;
          times.set(id, n + 1); waiting.add(id); turns.set(n, [...turns.get(n) ?? [], id]);
        }
        for (const [n, group] of turns) ctx.after(LEFT_OUT[n]!, () => ctx.undo(shown(() => { release(group.filter((id) => times.get(id) === n + 1)); soon(); })));
      },
      /** The user is back: no need to wait longer. It still counts as one of the few times. */
      cut(): void { release([...waiting]); },
      forget(id: number): void { times.delete(id); waiting.delete(id); },
    };
  }
  type Topic<V> = { wanted(): boolean; everybody(): boolean; ask(ids: number[]): Promise<ReadonlyMap<number, V>>; known: Map<number, V> };
  /** Gives what a pass calls: it asks for those who are near (or everybody) and have no question yet, filled up with who stands behind them. */
  function asker<V>({ wanted, everybody, ask, known }: Topic<V>): (mine: readonly number[]) => void {
    const taken = new Set<number>(), left = patience((id) => taken.delete(id));
    const send = (group: Set<number>) => ctx.again(async () => {
      const here = new Set(wanted() ? Array.from(tiles.values(), (t) => t.id) : []);
      for (const id of group) if (!here.has(id)) { group.delete(id); taken.delete(id); } // switched off or gone while this waited: a later pass asks for them
      if (!group.size) return;
      const answer = await ask([...group]);
      if (ctx.signal.aborted) return;
      answer.forEach((v, id) => known.set(id, v));
      left.wait([...group].filter((id) => !answer.has(id)));
      soon();
    });
    return (mine) => {
      if (!wanted()) return;
      const open = row().filter((t) => !taken.has(t.id)), must = open.map((t) => everybody() || t.near || mine.includes(t.id)); // a pinned tile can be hidden, and would never come near
      const needed = open.filter((_, i) => must[i]), room = Math.ceil(needed.length / MOST) * MOST;
      if (!room) return;
      const ids = new Set([...needed, ...open.slice(must.lastIndexOf(true))].map((t) => t.id));
      for (const group of chunk([...ids].slice(0, room), MOST)) { group.forEach((id) => taken.add(id)); void send(new Set(group)); }
    };
  }
  const askNames = asker({ wanted: uses.names, everybody: () => false, ask: (ids) => people(ctx, ids), known: names });
  const askStatus = asker({ wanted: uses.status, everybody: uses.order, ask: (ids) => presences(ctx, ids), known: doing });

  const placing = new Set<number>();
  /** placeNames keeps what it knows, for as long as it counts: asking it again mostly sends nothing. */
  function askPlaces(): void {
    if (!uses.places()) return;
    const here = new Map([...tiles.values()].flatMap((t) => { const p = doing.get(t.id); return p ? [[t.id, p] as const] : []; })), ids = subplaceIds(here).filter((p) => !placing.has(p));
    if (!ids.length) return;
    for (const p of ids) placing.add(p);
    const done = () => { for (const p of ids) placing.delete(p); };
    void ctx.again(async () => {
      if (!uses.places()) { done(); return; }
      const got = await placeNames(ctx, ids);
      done();
      let news = false;
      for (const [p, name] of got) if (spots.get(p) !== name) { spots.set(p, name); news = true; }
      if (news) soon();
    });
  }

  // ── Roblox's badges, which are live ──
  const hadBadge = new Set<number>(), filled = new WeakSet<Element>();
  /** What each friend's badge said last, and whose badge had its question. */
  const says = new Map<number, string | undefined>(), dealt = new Set<number>(), unanswered = patience((id) => dealt.delete(id));
  function look(t: Tile): void {
    const mark = t.tile.querySelector(".avatar-status")?.firstElementChild;
    if (mark) { hadBadge.add(t.id); filled.add(t.tile); }
    const kind = mark ? mark.matches(".icon-game") ? "ingame" : mark.matches(".icon-studio") ? "studio" : "online" : hadBadge.has(t.id) || filled.has(t.tile) ? "offline" : null; // null: Roblox may not have filled it yet
    const name = kind === "ingame" || kind === "studio" ? (mark?.getAttribute("title") ?? "").trim() : "";
    t.badge = kind && { key: `${kind} ${name}`, kind, name };
    if (says.get(t.id) !== t.badge?.key) { says.set(t.id, t.badge?.key); dealt.delete(t.id); late.delete(t.id); unanswered.forget(t.id); }
  }
  const outdated = (t: Tile): boolean => {
    const p = doing.get(t.id), b = t.badge;
    return !!p && !!b && !dealt.has(t.id) && (b.kind !== p.kind || (!!b.name && b.name !== p.location && b.name !== spots.get(subplaceId(p))));
  };
  /** Whose answer was lost. Any question takes them along, but by themselves they start one only after a pause. */
  const late = new Set<number>();
  let asking = false, losses = 0, waiting = false;
  function follow(): void {
    if (asking || !uses.status() || !row().some((t) => outdated(t) && !late.has(t.id))) return;
    asking = true; losses = 0;
    ctx.after(BADGES, askBadges);
  }
  function askBadges(): void {
    asking = true;
    void ctx.again(async () => {
      const all = document.hidden || !uses.status() ? [] : row().filter(outdated).map((t) => t.id), ids = all.slice(0, MOST);
      late.clear();
      if (!ids.length) return;
      for (const id of all) dealt.add(id); // an answer that still says something else is taken as it is
      try {
        const now = await presencesNow(ctx, ids);
        if (ctx.signal.aborted) return;
        for (const [id, p] of now) doing.set(id, p);
        unanswered.wait(ids.filter((id) => !now.has(id) && dealt.has(id))); // not dealt: the badge changed meanwhile and gets its own question
      } catch (e) {
        if (ctx.signal.aborted || !passes(e)) throw e;
        for (const id of all) if (dealt.delete(id)) late.add(id);
        const ms = AGAIN[losses];
        if (waiting || !ms) return; // given up: with the next badge, or when the user comes back
        losses++; waiting = true;
        ctx.after(ms, () => ctx.undo(shown(() => { waiting = false; if (!asking) askBadges(); })));
      } finally { for (const id of all.slice(MOST)) dealt.delete(id); }
    }).then(() => { asking = false; soon(); }); // soon: more than 100, or what changed meanwhile
  }

  // ── all of it ──
  function draw(): void {
    queued = false;
    if (ctx.signal.aborted) return;
    const mine = pinned();
    for (const t of tiles.values()) { look(t); if (t.near) dress(t, mine); }
    arrange(mine);
    if (!rowNear || document.hidden) return; // pinned friends and those on screen in one question; a hidden tab asks nothing
    askNames(mine); askStatus(mine); askPlaces(); follow();
  }
  ctx.undo(useMotion(reorder));
  ctx.undo(() => { for (const w of written.keys()) w.style.order = ""; });
  ctx.watch(["home.usernames", "home.status", "home.subplace", "home.presenceLinks", "home.pins", "home.friendsOrder", "friends.categorize", "friends.titles"], soon);
  ctx.back(5_000, () => { unanswered.cut(); late.clear(); draw(); }); // "5m ago" has moved on, and badges may have changed
  ctx.each<HTMLElement>(ROW, (el) => {
    // badges, chips, labels drawn anew. What we write ourselves is no news
    const seen = new MutationObserver((list) => { if (list.some((r) => !(r.target as Element).closest(".rx-home-meta,.rx-hm-title,.rx-hm-best,.rx-pin"))) soon(); });
    seen.observe(el, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "title"] });
    const off = ctx.near(el, () => { rowNear = true; soon(); });
    return () => { seen.disconnect(); off(); };
  });
  ctx.each(LINK, (a) => {
    const id = linkId(a), tile = a.closest<HTMLElement>(TILE);
    if (!id || !tile) return;
    const t: Tile = { id, tile, href: "", badge: null, order: 0, near: false };
    const away = ctx.near(tile, () => { t.near = true; soon(); });
    tiles.set(a, t); soon();
    return () => { away(); tiles.delete(a); undress(t); soon(); };
  }, { attrs: ["href"] });
  queued = false; soon();
};
