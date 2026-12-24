// The one set of buttons over the picture of the game card you are on. Each button is a feature of its own that hands its part in here, and takes it
// away when its setting goes off. The game is read from the card each time: Roblox uses the same card again for another game.
import { h, type Ctx } from "../../../core";
import { id, rows } from "../../../core/lookups";
import { read } from "../../../core/net";
import { enter, exit, icon, oops, pageCss, real } from "../../../ui";
import { THUMB, TILE, tileIds } from "./logic";

export type Game = { placeId: number; universeId: number; name: string };
export interface Part {
  row: "top" | "middle" | "bottom";
  /** Low ones first. */
  order: number;
  el: HTMLElement;
  /** The buttons came to a card, or the card got another game. */
  show?(card: HTMLElement, game: Game): unknown;
  /** Small, in a corner: Play still counts as alone beside it. */
  corner?: boolean;
}

// ── the game on a card ──
const NAME = ".game-card-name,[data-sdui-text].text-title-medium,.game-card-name-secondary,.item-card-name", MENU = ".game-tile-overflow-button";
/** The first link that says what the card is; an event is no game, whatever else its link names. Not our own pill. */
function linkOf(card: Element): Element | null {
  const a = card.querySelector(':is(a[href*="/games/"],a[href*="placeId="],a[href*="/events/"]):not(.rx-tb-pill)');
  return a && !/^[^?#]*\/events\//.test(a.getAttribute("href") ?? "") ? a : null;
}
export const pictureOf = (card: Element): HTMLImageElement | null => card.querySelector(THUMB)?.querySelector("img") ?? null;
export function gameOf(card: Element): Game {
  const a = linkOf(card), n = card.querySelector(NAME);
  return { ...tileIds(a?.getAttribute("href"), a?.matches(".game-card-link") ? a.id : null), name: n?.getAttribute("title")?.trim() || n?.textContent?.trim() || pictureOf(card)?.alt.trim() || "" };
}
const usable = (v: unknown): number => { const n = id(v); if (!n) throw new Error("no id"); return n; }; // throwing: the answer is not kept, so the next press asks again
/** With the missing id looked up; it stays 0 when that fails. `retry: false`: hovering asks too, and a press waits for it, so a 429 ends it at once. */
export async function complete(ctx: Pick<Ctx, "signal">, game: Game): Promise<Game> {
  const { placeId, universeId } = game;
  try {
    if (placeId && !universeId) return { ...game, universeId: await read(ctx, `https://apis.roblox.com/universes/v1/places/${placeId}/universe`, { retry: false, maxAge: Infinity, parse: (v) => usable((v as { universeId?: unknown } | null)?.universeId) }) }; // a place never changes its universe
    // not `experience`: that keeps a record without a start place too. Its answers are still used here: same address, same cache. Ten minutes: a start place rarely changes
    if (universeId && !placeId) return { ...game, placeId: await read(ctx, `https://games.roblox.com/v1/games?universeIds=${universeId}`, { retry: false, maxAge: 600_000, parse: (v) => usable(rows(v)[0]?.["rootPlaceId"]) }) };
  } catch { /* stays unknown */ }
  return game;
}
/** At once when the link names the place: Play must start inside the press. */
export function placeOf(ctx: Pick<Ctx, "signal">, card: Element): Game | Promise<Game> { const g = gameOf(card); return g.placeId ? g : complete(ctx, g); }

// ── how it looks ──
const PAD = 4, GAP = 4, MARK = "data-rx-tb";
const ANY = ":is(.rx-tb-b,.rx-tb-pill)";
// !important: Roblox styles buttons and links by tag, with states. :where: a card that Roblox places itself keeps its own position.
// z-index: above the price tag (2) and Quick play (4)
const CSS = `:where([${MARK}]){position:relative}
.rx-tb{position:absolute;z-index:5;box-sizing:border-box;margin:0;padding:0;pointer-events:none}
.rx-tb-in{position:absolute;inset:0;box-sizing:border-box;display:flex;flex-direction:column;justify-content:flex-end;gap:${GAP}px;padding:${PAD}px}
.rx-tb-row{display:flex;align-items:center;gap:${GAP}px;min-width:0}.rx-tb-row:empty,.rx-tb-flat .rx-tb-mid{display:none}
.rx-tb-top{margin:var(--down,0) var(--free,0) auto 0}
.rx-tb ${ANY}{all:unset!important;box-sizing:border-box!important;flex:none!important;display:grid!important;place-items:center!important;width:var(--s,var(--b))!important;height:var(--s,var(--b))!important;border-radius:50%!important;background:var(--rx-surface-2)!important;color:var(--rx-text-strong)!important;box-shadow:0 0 0 1px var(--rx-line-strong),var(--rx-shadow-1)!important;cursor:pointer!important;pointer-events:auto!important;user-select:none!important;-webkit-tap-highlight-color:transparent!important;transition:background-color var(--rx-dur-1) var(--rx-ease),scale var(--rx-dur-1) var(--rx-ease)!important}
.rx-tb ${ANY}:hover{background:color-mix(in srgb,var(--rx-text-strong) 14%,var(--rx-surface-2))!important}
.rx-tb ${ANY}:active{background:color-mix(in srgb,var(--rx-text-strong) 22%,var(--rx-surface-2))!important;scale:.94!important}
.rx-tb :is(.rx-tb-b,.rx-tb-pill,.rx-tb-av):focus-visible{outline:2px solid var(--rx-focus)!important;outline-offset:1px!important;box-shadow:0 0 0 4px var(--rx-surface-0)!important}
.rx-tb ${ANY}[aria-busy=true]{cursor:progress!important}.rx-tb ${ANY}[aria-busy=true]>*{opacity:.45}
.rx-tb-b>.k-ic{display:block;width:calc(var(--s,var(--b))*.6);height:calc(var(--s,var(--b))*.6);pointer-events:none}.rx-tb-play>.k-ic{fill:currentColor}
.rx-tb .rx-tb-play{margin-left:auto!important}.rx-tb-solo .rx-tb-play{--s:var(--big);position:absolute!important;inset:0!important;margin:auto!important}
.rx-tb .rx-tb-pill{flex:0 1 auto!important;width:auto!important;min-width:0!important;padding:0 5px!important;overflow:hidden!important;border-radius:var(--rx-pill)!important;font:600 12px/1 var(--rx-font)!important;white-space:nowrap!important}
.rx-tb-long .rx-tb-pill{padding:0 10px!important}.rx-tb-long .rx-tb-s,.rx-tb:not(.rx-tb-long) .rx-tb-l{display:none}`;

// ── the set ──
const parts: Part[] = [];
let set: HTMLElement | null = null, inner: HTMLElement, lines: Record<Part["row"], HTMLElement>, ears: AbortController | null = null, watch: ResizeObserver;
/** `card`: has the buttons. `host`: the set stands in it, maybe still fading out. `under`: what the mouse or pen is on. */
let card: HTMLElement | null = null, host: HTMLElement | null = null, pic: Element | null = null, under: Element | null = null, shown = "", holds = 0;
let at = { x: 0, y: 0, w: 100, h: 100 }; // the set's own px

function build(): HTMLElement {
  pageCss(CSS);
  const row = (name: string) => h("div", { class: `rx-tb-row rx-tb-${name}` });
  lines = { top: row("top"), middle: row("mid"), bottom: row("bot") };
  inner = h("div", { class: "rx-tb-in" }, lines.top, lines.middle, lines.bottom);
  const el = h("div", { class: "rx-tb", role: "group", "aria-label": "Options for this game" }, inner);
  // a press on a button is never one on the card. Other keys go on: Escape closes what is open
  for (const type of ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend", "click", "auxclick", "dblclick"]) el.addEventListener(type, (e) => e.stopPropagation(), { passive: true });
  for (const type of ["keydown", "keyup"] as const) el.addEventListener(type, (e) => { if (e.key === "Enter" || e.key === " ") e.stopPropagation(); });
  at = { x: 0, y: 0, w: 100, h: 100 };
  Object.assign(el.style, { left: "0px", top: "0px", width: "100px", height: "100px" });
  return el;
}
function arrange(): void {
  if (!set) return;
  for (const name of ["top", "middle", "bottom"] as const) parts.filter((p) => p.row === name).forEach((p, i) => { const now = lines[name].children[i]; if (now !== p.el) lines[name].insertBefore(p.el, now ?? null); });
  const main = parts.filter((p) => !p.corner);
  set.classList.toggle("rx-tb-solo", main.length === 1 && main[0]!.el.classList.contains("rx-tb-play"));
}
/** Exactly over the picture. Where the set is now says how many screen pixels one of its own is: that holds in any zoomed or scaled row. */
function place(): void {
  if (!set || !card || !pic) return;
  const p = pic.getBoundingClientRect(), now = set.getBoundingClientRect(), k = now.width / at.w, ready = p.width > 0 && p.height > 0 && k > 0;
  const menu = card.querySelector(MENU), m = menu?.getBoundingClientRect(), there = m && m.width > 0; // asked before the first change below: later the page would lay out twice
  set.style.visibility = ready ? "" : "hidden"; // no size yet: `watch` tells
  if (!ready) return;
  at = { x: at.x + (p.left - now.left) / k, y: at.y + (p.top - now.top) / k, w: p.width / k, h: p.height / k };
  Object.assign(set.style, { left: `${at.x}px`, top: `${at.y}px`, width: `${at.w}px`, height: `${at.h}px` });
  // from here on in screen pixels: 24 is the least a finger or a shaky hand can hit, 32 the kit's small control, and four fit side by side
  inner.style.zoom = Math.abs(k - 1) < .01 ? "" : String(1 / k);
  const { width: w, height: high } = p, count = (el: Element) => el.childElementCount, n = count(lines.top) || 1, b = Math.min(32, Math.max(24, Math.min(.16 * w, .3 * high)), (w - 2 * PAD - (n - 1) * GAP) / n), run = (n: number) => n * b + (n - 1) * GAP;
  // the corner with Roblox's menu: beside it when the top row fits there, else under it
  const corner = there ? (m.left < p.right && m.top < p.bottom && m.bottom > p.top ? { w: p.right - m.left, h: m.bottom - p.top } : null) : menu || card.matches(".hover-game-tile") ? { w: 36, h: 36 } : null;
  const beside = !!corner && run(n) + PAD + GAP + corner.w <= w, down = corner && !beside ? corner.h + GAP - PAD : 0;
  const px = { "--b": b, "--big": Math.min(48, Math.max(b, Math.min(.34 * w, .5 * high))), "--free": corner && beside ? corner.w + GAP - PAD : 0, "--down": down };
  for (const [name, v] of Object.entries(px)) set.style.setProperty(name, `${v}px`);
  set.classList.toggle("rx-tb-flat", run(1 + Number(count(lines.top) > 0) + Number(count(lines.bottom) > 0)) + 2 * PAD + down > high);
  set.classList.toggle("rx-tb-long", w - 2 * PAD - (count(lines.bottom) - 1) * (b + GAP) >= 113); // "View servers" takes about 95, more in a wide font
}
const tell = (p: Part, game: Game): void => { try { if (card) p.show?.(card, game); } catch (e) { oops(e); } };

/** The card around it that can have the buttons: a picture, and a game we can name. */
function cardOf(el: Element | null): HTMLElement | null {
  const c = el?.closest<HTMLElement>(TILE);
  if (!c?.isConnected || !c.querySelector(THUMB)) return null;
  const g = gameOf(c);
  return g.placeId || g.universeId ? c : null;
}
/** Focus from the keyboard only: a press with the mouse or a finger leaves one too. */
const keyed = (): HTMLElement | null => { const el = document.activeElement; return el?.matches(":focus-visible") ? cardOf(el) : null; };

function show(next: HTMLElement): void {
  set ??= build();
  const came = card !== next, back = !card, game = gameOf(next), key = `${game.placeId}:${game.universeId}`, picture = next.querySelector(THUMB);
  card = next;
  if (host !== next) host?.removeAttribute(MARK);
  host = next; next.setAttribute(MARK, "");
  arrange();
  if (set.parentElement !== next) next.append(set);
  if (came || pic !== picture) { pic = picture; watch.disconnect(); if (pic) watch.observe(pic); watch.observe(next); }
  place();
  if (back) void enter(set, { from: "fade" });
  if (!came && key === shown) return;
  shown = key;
  for (const p of [...parts]) tell(p, game);
}
function leave(): void {
  if (!set || !card) return;
  card = pic = null; watch.disconnect();
  void exit(set, { to: "fade" }).then((gone) => { if (gone && !card) { host?.removeAttribute(MARK); host = null; } });
}
/** `first`: the card of what just happened. Without one they stay where they are as long as the pointer or the keyboard is there. */
function settle(first: HTMLElement | null = null): void {
  if (holds || !parts.length || !matchMedia("(any-hover:hover)").matches) return;
  const mouse = cardOf(under), key = keyed(), next = first ?? (card && (mouse === card || key === card) ? card : mouse ?? key);
  if (next) show(next); else leave();
}

function listen(): void {
  ears = new AbortController();
  const o = { capture: true, passive: true, signal: ears.signal };
  watch = new ResizeObserver(() => {
    if (!card || pic?.isConnected) return place();
    if (under && !under.isConnected && card.isConnected) under = card; // Roblox drew the card anew under the pointer
    settle();
  });
  const point = (e: PointerEvent) => {
    if (e.pointerType === "touch" || e.target === under && (!card || card.contains(under))) return;
    under = e.target instanceof Element ? e.target : null;
    settle(cardOf(under));
  };
  document.addEventListener("pointerover", point, o);
  document.addEventListener("pointermove", point, o); // back to a pointer that rested while the keyboard took them elsewhere, or that was there before us
  document.addEventListener("pointerout", (e) => { if (e.pointerType !== "touch" && !e.relatedTarget) { under = null; settle(); } }, o); // out of the window
  document.addEventListener("transitionend", (e) => { if (e.target instanceof Element && card?.contains(e.target) && !set?.contains(e.target)) place(); }, o); // a card that grew by a transform: `watch` does not see that
  document.addEventListener("focusin", () => settle(keyed()), o);
  document.addEventListener("focusout", (e) => { if (!e.relatedTarget) queueMicrotask(settle); }, o); // later: moving the set takes the focus from its button too
}
function end(): void {
  ears?.abort(); watch.disconnect(); set?.remove(); host?.removeAttribute(MARK);
  ears = set = card = host = pic = under = null;
}

export function tilePart(ctx: Ctx, part: Part): void {
  if (ctx.signal.aborted) return;
  parts.push(part); parts.sort((a, b) => a.order - b.order);
  if (!ears) listen();
  ctx.undo(() => { parts.splice(parts.indexOf(part), 1); part.el.remove(); if (parts.length) { arrange(); place(); } else end(); });
  if (card) { arrange(); place(); tell(part, gameOf(card)); return; }
  // we load on the first hover, so the pointer is mostly there already. After a tap :hover stays too; a tap is a press, so then the next move of a mouse decides
  if (!under && ctx.hit?.matches(":hover") && !(navigator.maxTouchPoints && navigator.userActivation.isActive)) under = ctx.hit;
  settle();
}

/** A round button. `onPress` runs for a real press only, with the card it is on. */
export function tileBtn(act: string, label: string, path: string, onPress: (e: MouseEvent, card: HTMLElement) => unknown): HTMLButtonElement {
  const el = h("button", { type: "button", class: `rx-tb-b${act === "play" ? " rx-tb-play" : ""}`, "data-act": act, "aria-label": label }, icon(path, 16));
  el.addEventListener("click", (e) => {
    e.preventDefault();
    if (!card?.contains(el) || !real(e)) return;
    const work = onPress(e, card);
    if (work instanceof Promise) work.catch(oops);
  });
  return el;
}
export const letGo = (): void => leave();
/** They stay where they are until the result is called. */
export function hold(): () => void {
  let on = true;
  holds++;
  return () => { if (!on) return; on = false; holds--; settle(); };
}
