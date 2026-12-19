// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-169.js:3121-3135 + 3380-3480 (hover controls: playlist / hide / random server buttons, bottom row with info and View Servers), src/main-1.js:144774-144789 (random server pick), styles/v2-main.css (.rg-game-hover-controls layout, 28-32 px round buttons)
// Game tile hover buttons, built as content/tile-ui.js and imported by tileHover.ts on the first hover over a game tile.
// ONE overlay element for the whole page, moved to the hovered tile (a child of the tile, positioned over its picture, never inside the
// tile's link and never over the title or the stats row). Shown by CSS while the tile is hovered or focused.
//   top:    Add to playlist (local playlists) · Hide from recommendations (local hidden list) · Random server · Play
//   bottom: friends in this game (stacked avatars, name tooltip, player card) · (i) game info · View Servers
// Requests: none to show the buttons. Play: an authentication ticket on click (shared/robloxLaunch.ts); a tile without a place id
// looks up its root place on hover (cached). Random server: one games.roblox.com servers/Public page on click (Roblox allows ~3 a
// minute). Info: games/v1/games for that universe on click (10 min cache, the same URL quick play and Charts use). Friends: the presence
// the Home friends row already fetched (shared().friendPresence); without it, ONE friends list + presence lookup on the first hover, asked
// again only on a later hover after 2 minutes (no timer). Player card: users + 3 friend counts, after a dwell on one avatar (10 min cache).
// RoGold differences: no gamejoin probe before a random join (ROXTRA never sends a join request itself), no backend, no gameplay preview.
import { h, injectStyle, closeAnimated } from "../shared/dom";
import { dock } from "../shared/dock";
import { icon, type IconName } from "../shared/icons";
import { ApiError, getFriends, getJoinableServers, getUser, rbx, thumb } from "../shared/api";
import { viewerId } from "../shared/session";
import { shared } from "../shared/shared";
import { joinGame, showLaunch, shownThumb } from "../shared/launch";
import { ensureStyle, hiddenOp, openAddToPlaylist, popAt, type GameRef } from "../shared/discoverUi";
import { normalizeServers, pickRandom } from "../shared/servers";
import { chunk, presenceMap } from "../shared/home";
import { formatDate } from "../shared/dateFormat";
import { cfgKey, friendsInGame, isStale, serversUrl, shortCount, stackOf, THUMB, tileIds, type TileCfg } from "../shared/tiles";

const CSS = `
:where([data-rx-tb]){position:relative}
.rx-tb{position:absolute;z-index:5;box-sizing:border-box;pointer-events:none;container-type:size;
 opacity:0;visibility:hidden;transition:opacity var(--rx-dur-1) var(--rx-ease-out),visibility 0s linear var(--rx-dur-1)}
[data-rx-tb]:is(:hover,:focus-within)>.rx-tb,.rx-tb:has([aria-expanded="true"]),.rx-tb.rx-tb-hold{opacity:1;visibility:visible;transition:opacity var(--rx-dur-2) var(--rx-ease),visibility 0s}
@starting-style{[data-rx-tb]:is(:hover,:focus-within)>.rx-tb{opacity:0}}
@media (hover:none){.rx-tb{display:none}}
.rx-tb *{box-sizing:border-box}
.rx-tb-in{--b:32px;--i:18px;--p:8px;--g:6px;height:100%;display:flex;flex-direction:column;justify-content:space-between;gap:var(--g);padding:var(--p);font:600 13px/1 var(--rx-font)}
.rx-tb-row{display:flex;align-items:center;gap:calc(var(--g) - 2px);min-width:0}
.rx-tb-sp{flex:1}
.rx-tb :is(.rx-tb-b,.rx-tb-pill){background:color-mix(in srgb,var(--rx-surface-0) 84%,transparent);color:var(--rx-text-strong)}
.rx-tb-b,.rx-tb-pill{pointer-events:auto;cursor:pointer;margin:0;border:1px solid var(--rx-line);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);box-shadow:var(--rx-shadow-1);
 transition:transform var(--rx-dur-1) var(--rx-ease),background-color var(--rx-dur-1) var(--rx-ease),color var(--rx-dur-1) var(--rx-ease)}
.rx-tb-b{flex:none;width:var(--b);height:var(--b);padding:0;border-radius:50%;display:grid;place-items:center}
.rx-tb-b svg{display:block;width:var(--i);height:var(--i);vertical-align:0!important}
.rx-tb :is(.rx-tb-b,.rx-tb-pill):hover{background:var(--rx-surface-0);color:var(--rx-text-strong)}
.rx-tb-b:hover{transform:scale(1.08)}
.rx-tb-b[data-act="hide"]:hover{color:var(--rx-neg)}
/* Play matches the other round buttons (owner: no red, no blue); a soft green ring on hover says "go" */
.rx-tb .rx-tb-play:hover{color:#3fbf6f}
/* the play path is already drawn optically centred (its centroid sits at the button centre): no extra nudge */
.rx-tb-solo .rx-tb-top{position:absolute;inset:0;justify-content:center;align-items:center;padding:0!important}
.rx-tb-solo .rx-tb-sp{display:none}
.rx-tb-solo .rx-tb-play{width:calc(var(--b) * 1.6);height:calc(var(--b) * 1.6);background:color-mix(in srgb,var(--rx-surface-0) 72%,transparent)!important;border-width:1.5px}
.rx-tb-solo .rx-tb-play svg{width:calc(var(--i) * 1.6);height:calc(var(--i) * 1.6)}
.rx-tb-solo .rx-tb-play:hover{transform:scale(1.1)}
.rx-tb-b[aria-busy="true"] svg{animation:rx-spin .9s linear infinite}
.rx-tb .rx-tb-pill{flex:0 1 auto;min-width:0;height:var(--b)!important;padding:0 14px!important;border-radius:var(--rx-pill);display:flex!important;align-items:center!important;justify-content:center!important;text-decoration:none!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:inherit;line-height:1!important}
.rx-tb-pill .rx-tb-s{display:none}
/* Roblox's own "..." tile menu (.game-tile-overflow-button) sits top-right: keep the top row clear of it */
.rx-tb-kebab .rx-tb-top,.hover-game-tile .rx-tb-top{padding-right:40px}
.rx-tb-b:focus-visible,.rx-tb-pill:focus-visible,.rx-tb-av:focus-visible{outline:2px solid var(--rx-brand);outline-offset:2px}
.rx-tb-fr{display:flex;align-items:center;align-self:flex-start;margin-top:auto;pointer-events:auto}
.rx-tb-fr:empty{display:none}
.rx-tb-av{flex:none;width:24px;height:24px;padding:0;margin:0 0 0 -7px;border:0;border-radius:50%;cursor:pointer;overflow:hidden;background:var(--rx-surface-3);box-shadow:0 0 0 2px var(--rx-surface-0);transition:transform var(--rx-dur-1) var(--rx-ease)}
.rx-tb-av:first-child{margin-left:0}
.rx-tb-av:hover{transform:translateY(-2px);z-index:1}
.rx-tb-av img{display:block;width:100%;height:100%;object-fit:cover}
.rx-tb-more{flex:none;margin-left:4px;padding:3px 6px;border-radius:var(--rx-pill);background:color-mix(in srgb,var(--rx-surface-0) 84%,transparent);color:var(--rx-text-strong);font:700 11px/1 var(--rx-font)}
@container (max-width:179px){.rx-tb-in{--b:28px;--i:16px;--p:6px;--g:6px;font-size:12px}.rx-tb-av{width:22px;height:22px}}
@container (max-width:139px){.rx-tb-in{--b:24px;--i:14px;--p:4px;--g:4px;font-size:11px}.rx-tb-pill .rx-tb-l{display:none}.rx-tb-pill .rx-tb-s{display:inline}.rx-tb .rx-tb-pill{padding:0 8px!important}}
@container (max-height:119px){.rx-tb-fr{display:none}}
#rx-tb-tip{position:fixed;z-index:2147483001;pointer-events:none;max-width:260px;padding:5px 8px;border-radius:var(--rx-r1);background:var(--rx-text-strong);color:var(--rx-surface-0);font:600 12px/16px var(--rx-font);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:var(--rx-shadow-1);
 opacity:0;transform:translateY(3px);transition:opacity var(--rx-dur-1) var(--rx-ease-out),transform var(--rx-dur-1) var(--rx-ease-out)}
#rx-tb-tip.rx-show{opacity:1;transform:none;transition-timing-function:var(--rx-ease)}
#rx-tb-card{position:fixed;z-index:2147483000;width:280px;max-width:calc(100vw - 16px);padding:12px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);border:1px solid var(--rx-line-strong);box-shadow:var(--rx-shadow-2);font:13px/1.35 var(--rx-font);
 display:none;opacity:0;transform:translateY(4px) scale(.98);transition:opacity var(--rx-dur-1) var(--rx-ease-out),transform var(--rx-dur-1) var(--rx-ease-out),display var(--rx-dur-1) allow-discrete}
#rx-tb-card.rx-show{display:block;opacity:1;transform:none;transition-duration:var(--rx-dur-2);transition-timing-function:var(--rx-ease)}
@starting-style{#rx-tb-card.rx-show{opacity:0;transform:translateY(4px) scale(.98)}}
#rx-tb-card .rx-pc-head{display:flex;gap:12px;align-items:center}
#rx-tb-card .rx-pc-av{flex:none;width:72px;height:72px;border-radius:var(--rx-r2);background:var(--rx-surface-3);object-fit:cover}
#rx-tb-card .rx-pc-who{min-width:0}
#rx-tb-card .rx-pc-dn{font-weight:700;font-size:16px;color:var(--rx-text-strong);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-tb-card .rx-pc-un,#rx-tb-card .rx-pc-at{color:var(--rx-text-muted);font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-tb-card .rx-pc-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-top:12px;padding:8px 0;border-top:1px solid var(--rx-line);border-bottom:1px solid var(--rx-line);text-align:center}
#rx-tb-card .rx-pc-stats b{display:block;font-size:15px;color:var(--rx-text-strong)}
#rx-tb-card .rx-pc-stats span{font-size:11px;color:var(--rx-text-muted)}
#rx-tb-card .rx-pc-foot{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:8px;font-size:12px;color:var(--rx-text-muted)}
#rx-tb-card .rx-pc-link{cursor:pointer;border:0;background:none;padding:0;color:var(--rx-link);font:600 12px var(--rx-font)}
#rx-tb-card .rx-pc-msg{padding:16px 4px;text-align:center;color:var(--rx-text-muted)}
#rx-tb-card .rx-pc-skel{height:72px;border-radius:var(--rx-r2);background:var(--rx-surface-3);opacity:.6}
.rx-tb-info .rx-tb-ig{display:grid;grid-template-columns:1fr 1fr;gap:6px 12px;margin:8px 0}
.rx-tb-info .rx-tb-ig span{display:block;font-size:11px;color:var(--rx-text-muted)}
.rx-tb-info .rx-tb-ig b{font-size:13px;color:var(--rx-text-strong)}
.rx-tb-info .rx-tb-desc{margin:0 0 8px;color:var(--rx-text);font-size:12px;line-height:1.4;white-space:pre-line;display:-webkit-box;-webkit-line-clamp:5;-webkit-box-orient:vertical;overflow:hidden}
.rx-tb-info .rx-tb-by{color:var(--rx-text-muted);font-size:12px}
#rx-tb-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:10060;display:flex;gap:12px;align-items:center;max-width:calc(100vw - 32px);padding:10px 10px 10px 16px;border-radius:var(--rx-r3);background:var(--rx-surface-2);color:var(--rx-text-strong);border:1px solid var(--rx-line);box-shadow:var(--rx-shadow-2);font:500 13px/1.3 var(--rx-font);animation:rx-toast-in var(--rx-dur-2) var(--rx-ease) both}
#rx-tb-toast span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-tb-toast button{flex:none;cursor:pointer;border:0;border-radius:var(--rx-pill);padding:6px 12px;background:var(--rx-primary);color:var(--rx-on-primary);font:700 13px/1 var(--rx-font)}
`;

const PRESENCE_URL = "https://presence.roblox.com/v1/presence/users";
const MAX_FRIENDS = 400;
const NAME = '.game-card-name, [data-sdui-text].text-title-medium, .game-card-name-secondary';
const LINK = 'a[href*="/games/"], a[href*="placeId="]';
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

let cfg: TileCfg | null = null;
let key = "";
let ov: HTMLElement | null = null; // the one overlay
let card: HTMLElement | null = null; // the tile it sits on
const grow = new ResizeObserver(() => { if (card && ov?.parentElement === card) place(); });

// ── the tile, read at the moment it is needed (Roblox reuses tile elements for other games) ──────────────────
type Game = { placeId: number; universeId: number; name: string };
const thumbOf = (c: Element) => c.querySelector<HTMLElement>(THUMB);
function gameOf(c: Element): Game {
  const a = c.querySelector<HTMLAnchorElement>(LINK);
  const ids = tileIds(a?.getAttribute("href"), c.querySelector("a.game-card-link[id]")?.id ?? null);
  const n = c.querySelector<HTMLElement>(NAME);
  const name = (n?.getAttribute("title") || n?.textContent || c.querySelector<HTMLImageElement>(`${THUMB} img`)?.alt || "").trim();
  return { ...ids, name };
}
/** Fill in a missing universe or root place (one cached lookup each). */
async function complete(g: Game): Promise<Game> {
  if (!g.universeId && g.placeId) {
    const r = await rbx<{ universeId?: number }>(`https://apis.roblox.com/universes/v1/places/${g.placeId}/universe`, { ttl: 3_600_000, retry429: false }).catch(() => null);
    g = { ...g, universeId: Number(r?.universeId) || 0 };
  }
  if (!g.placeId && g.universeId) {
    const r = await rbx<{ data?: { rootPlaceId?: number }[] }>(`https://games.roblox.com/v1/games?universeIds=${g.universeId}`, { ttl: 600_000, retry429: false }).catch(() => null);
    g = { ...g, placeId: Number(r?.data?.[0]?.rootPlaceId) || 0 };
  }
  return g;
}

// ── overlay ──────────────────────────────────────────────────────────────────
const btn = (act: string, tip: string, ic: IconName, cls = "") =>
  h("button", { type: "button", class: `rx-tb-b ${cls}`.trim(), "data-act": act, "data-tip": tip, "aria-label": tip }, icon(ic, 18));

function build(c: TileCfg): HTMLElement {
  const top = h("div", { class: "rx-tb-row rx-tb-top" },
    c.playlist && btn("playlist", "Add to playlist", "list-plus"),
    c.hide && btn("hide", "Hide from recommendations", "close"),
    c.random && btn("random", "Join a random server", "dice"),
    h("span", { class: "rx-tb-sp" }),
    // Roblox's own Play colours (the classes of its Play button); brand red only if Roblox's classes are missing
    c.play && btn("play", "Play", "play", "rx-tb-play"));
  const bottom = h("div", { class: "rx-tb-row rx-tb-bot" },
    c.info && btn("info", "Game info", "info"),
    c.servers && h("a", { class: "rx-tb-pill", "data-act": "servers", href: "#", "aria-label": "View servers" },
      h("span", { class: "rx-tb-l" }, "View Servers"), h("span", { class: "rx-tb-s" }, "Servers")));
  // Play alone (the owner's default): one big round button in the middle of the picture, like a video's play button
  const solo = c.play && !c.playlist && !c.hide && !c.random && !c.info && !c.servers && !c.friends;
  const el = h("div", { class: solo ? "rx-tb rx-tb-solo" : "rx-tb", role: "group", "aria-label": "Game actions" }, h("div", { class: "rx-tb-in" },
    top, h("div", { class: "rx-tb-fr", "aria-label": "Friends in this game" }), bottom.childElementCount ? bottom : null));
  el.addEventListener("click", onClick);
  el.addEventListener("pointerover", (e) => { tipOver(e); avOver(e); });
  el.addEventListener("pointerout", (e) => { tipOut(e); avOut(e); });
  el.addEventListener("focusin", tipOver);
  el.addEventListener("focusout", tipOut);
  return el;
}

/** Over the tile's picture, in the tile's own coordinates (padding box). */
function place() {
  const t = card && thumbOf(card);
  if (!card || !ov || !t) return;
  const c = card.getBoundingClientRect(), r = t.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const z = (card as HTMLElement & { currentCSSZoom?: number }).currentCSSZoom || 1; // a zoomed game row (Game card size): rects are screen px
  Object.assign(ov.style, { left: `${(r.left - c.left) / z - card.clientLeft}px`, top: `${(r.top - c.top) / z - card.clientTop}px`, width: `${r.width / z}px`, height: `${r.height / z}px` });
}

function detach() {
  grow.disconnect();
  hideTip();
  card?.removeAttribute("data-rx-tb");
  ov?.remove();
  card = null;
}

/** Called by the gate on every new hover (and focus) of a game tile. */
export function show(c: HTMLElement, conf: TileCfg) {
  update(conf);
  if (!cfg?.on || !ov || !c.isConnected || !thumbOf(c)) return;
  if (card !== c) {
    detach();
    card = c;
    c.setAttribute("data-rx-tb", "");
    c.append(ov);
    grow.observe(c);
    grow.observe(thumbOf(c)!);
  }
  place();
  // Roblox draws its "..." tile menu top-right on hover (sometimes a moment later): leave room for it
  const kebab = () => { if (card === c) ov?.classList.toggle("rx-tb-kebab", !!c.querySelector(".game-tile-overflow-button")); };
  kebab(); // classic wide tiles (.hover-game-tile) always get Roblox's menu, so CSS reserves that room up front: no jump
  const g = gameOf(c);
  const pill = ov.querySelector<HTMLAnchorElement>(".rx-tb-pill");
  if (pill) pill.href = g.placeId ? serversUrl(g.placeId) : "#";
  if (!g.placeId && g.universeId && (cfg.play || cfg.random)) void complete(g); // Play needs the root place: look it up on hover (cached), not after the click
  if (cfg.friends) void drawFriends(c, g);
}

/** Settings changed: rebuild what the overlay shows, or take it away. */
export function update(conf: TileCfg) {
  cfg = conf;
  if (!conf.on) { detach(); ov = null; key = ""; return; }
  const k = cfgKey(conf);
  if (k === key && ov) return;
  key = k;
  injectStyle("rx-tb-style", CSS);
  const was = card;
  detach();
  ov = build(conf);
  if (was?.isConnected && was.matches(":hover,:focus-within")) show(was, conf);
}

// ── tooltip (one element, like Roblox's own: small, above the button, fades) ──
let tip: HTMLElement | null = null;
let tipFor: Element | null = null;
function showTip(el: Element, text: string) {
  tip ??= document.body.appendChild(h("div", { id: "rx-tb-tip", role: "tooltip" }));
  tipFor = el;
  tip.textContent = text;
  const r = el.getBoundingClientRect();
  const w = tip.offsetWidth, ht = tip.offsetHeight;
  const above = r.top - ht - 8;
  tip.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px`;
  tip.style.top = `${above >= 8 ? above : r.bottom + 8}px`;
  tip.classList.add("rx-show");
}
function hideTip() { tip?.classList.remove("rx-show"); tipFor = null; }
function tipOver(e: Event) {
  const el = (e.target as Element).closest?.("[data-tip]");
  if (el && el !== tipFor) showTip(el, el.getAttribute("data-tip") ?? "");
}
function tipOut(e: Event) {
  const el = (e.target as Element).closest?.("[data-tip]");
  if (el && !el.contains((e as PointerEvent).relatedTarget as Node | null)) hideTip();
}

// ── actions ──────────────────────────────────────────────────────────────────
function onClick(e: MouseEvent) {
  const el = (e.target as Element).closest<HTMLElement>("[data-act]");
  const c = card;
  if (!el || !c) return;
  const act = el.dataset.act!;
  if (act === "servers") { // a real link (middle click opens a tab); only stop it from reaching the tile
    e.stopPropagation();
    const g = gameOf(c);
    if (!g.placeId) e.preventDefault(); else el.setAttribute("href", serversUrl(g.placeId));
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  hideTip();
  if (act === "playlist") void addToPlaylist(el, c);
  else if (act === "hide") void hideTile(c);
  else if (act === "info") void openInfo(el, c);
  else if ((act === "play" || act === "random") && e.isTrusted) { if (act === "play") play(c); else randomServer(el, c); } // trusted clicks only: they launch
  else if (act === "friend") openProfile(Number(el.dataset.uid));
}

const notice = (c: Element, kind: "auto" | "server") =>
  showLaunch({ kind, title: gameOf(c).name, thumb: shownThumb(c.querySelector<HTMLImageElement>(`${THUMB} img`)) });
/** The tile's place: from its link when it has one (no wait), else the cached root-place lookup show() already started on hover. */
const placeOfTile = (c: HTMLElement) => { const g = gameOf(c); return g.placeId ? Promise.resolve(g) : complete(g); };

/** Play: Roblox's own launch (shared/launch.ts joinGame), started inside the click; the place lookup (if any) runs alongside the ticket. */
function play(c: HTMLElement) {
  void joinGame(placeOfTile(c).then((g) => {
    if (!g.placeId) { say("Couldn't find this game's place."); return null; }
    notice(c, "auto");
    return { kind: "public" as const, placeId: g.placeId };
  }));
}

let rolling = false;
function randomServer(b: HTMLElement, c: HTMLElement) {
  if (rolling) return;
  rolling = true;
  b.setAttribute("aria-busy", "true");
  const pick = (async () => {
    try {
      const g = await placeOfTile(c);
      if (!g.placeId) { say("Couldn't find this game's place."); return null; }
      // one page of open public servers (Roblox skips full ones), then a random one of those; laggy servers only when nothing else is left
      const r = await getJoinableServers(g.placeId, "Desc");
      const s = pickRandom(normalizeServers(r?.data));
      if (!s) { say("No public server with room right now."); return null; }
      notice(c, "server");
      return { kind: "server" as const, placeId: g.placeId, jobId: s.id };
    } catch (err) {
      say(err instanceof ApiError && err.status === 429 ? "Roblox limits server lookups. Try again in a minute." : "Couldn't load servers.");
      return null;
    }
  })();
  void joinGame(pick).finally(() => { rolling = false; b.removeAttribute("aria-busy"); }); // the ticket request starts with the click, beside the server lookup
}

async function addToPlaylist(b: HTMLElement, c: HTMLElement) {
  const g = await complete(gameOf(c));
  if (!g.universeId || !g.placeId) return say("Couldn't read this game.");
  const ref: GameRef = { universeId: g.universeId, rootPlaceId: g.placeId, name: g.name };
  await openAddToPlaylist(b, ref).catch(() => say("Couldn't open your playlists."));
}

// hide: the tile fades and folds away, then the game goes on the local hidden list (tileHover.ts hides every tile of it from then on)
function collapse(c: HTMLElement): Promise<void> {
  if (reduced() || !c.getClientRects().length) { c.style.display = "none"; return Promise.resolve(); }
  const cs = getComputedStyle(c), w = c.offsetWidth;
  c.style.overflow = "hidden";
  c.style.pointerEvents = "none";
  const fade = c.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.94)" }], { duration: 140, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" });
  return fade.finished.then(() => c.animate([
    { width: `${w}px`, minWidth: `${w}px`, flexBasis: `${w}px`, marginLeft: cs.marginLeft, marginRight: cs.marginRight },
    { width: "0px", minWidth: "0px", flexBasis: "0px", marginLeft: "0px", marginRight: "0px" },
  ], { duration: 180, easing: "cubic-bezier(.2,0,0,1)", fill: "forwards" }).finished).then(() => { c.style.display = "none"; }, () => { c.style.display = "none"; });
}
function restore(c: HTMLElement) {
  for (const a of c.getAnimations()) a.cancel();
  c.style.removeProperty("display"); c.style.removeProperty("overflow"); c.style.removeProperty("pointer-events");
  if (!reduced()) c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "cubic-bezier(.2,0,0,1)" });
}
async function hideTile(c: HTMLElement) {
  const g = await complete(gameOf(c));
  if (!g.universeId) return say("Couldn't read this game.");
  detach();
  let undone = false, saved = false;
  const folding = collapse(c);
  toast(`Hidden from recommendations${g.name ? `: ${g.name}` : ""}`, "Undo", async () => {
    undone = true;
    restore(c);
    if (saved) await hiddenOp({ type: "unhide", universeId: g.universeId }).catch(() => say("Couldn't undo. Use the Hidden list on Charts."));
  });
  await folding;
  if (undone) return;
  try { await hiddenOp({ type: "hide", universeId: g.universeId, name: g.name }); saved = true; }
  catch (err) { restore(c); say((err as Error).message || "Couldn't hide this game."); }
}

// ── info (game details popover) ──────────────────────────────────────────────
type GameInfo = { name?: string; description?: string; creator?: { name?: string; type?: string }; playing?: number; visits?: number; favoritedCount?: number; maxPlayers?: number; genre?: string; created?: string; updated?: string };
// "Date format" (ui.dateFormat, shared/dateFormat.ts): read straight from storage so this module does not carry the settings runtime
let dateFmt: unknown;
const readFmt = (v: unknown) => { dateFmt = (v as Record<string, unknown> | undefined)?.["ui.dateFormat"]; };
void chrome.storage.local.get("roxtra.settings").then((g) => readFmt(g["roxtra.settings"]), () => {});
chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && c["roxtra.settings"]) readFmt(c["roxtra.settings"].newValue); });
const day = (iso?: string) => formatDate(iso, dateFmt) || "-";
let infoClose: (() => void) | null = null;
async function openInfo(b: HTMLElement, c: HTMLElement) {
  if (infoClose) { infoClose(); if (b.getAttribute("aria-expanded") === "true") return; }
  ensureStyle();
  const body = h("div", { class: "rx-dc-msg" }, "Loading…");
  const pop = h("div", { class: "rx-dc-pop rx-tb-info", role: "dialog", "aria-label": "Game info" }, body);
  b.setAttribute("aria-expanded", "true");
  infoClose = popAt(b, pop, { onClose: () => { b.setAttribute("aria-expanded", "false"); infoClose = null; } });
  const g = await complete(gameOf(c));
  const r = g.universeId ? await rbx<{ data?: GameInfo[] }>(`https://games.roblox.com/v1/games?universeIds=${g.universeId}`, { ttl: 600_000, retry429: false }).catch(() => null) : null;
  const d = r?.data?.[0];
  if (!d) { body.textContent = "Couldn't load this game's details."; return; }
  const stat = (label: string, v: string) => h("div", null, h("span", null, label), h("b", null, v));
  body.className = "";
  body.replaceChildren(
    h("h4", null, d.name || g.name),
    h("div", { class: "rx-tb-by" }, d.creator?.name ? `By ${d.creator.name}` : ""),
    h("div", { class: "rx-tb-ig" },
      stat("Playing", shortCount(d.playing)), stat("Visits", shortCount(d.visits)), stat("Favorites", shortCount(d.favoritedCount)),
      stat("Server size", d.maxPlayers ? String(d.maxPlayers) : "-"), stat("Created", day(d.created)), stat("Updated", day(d.updated))),
    d.description ? h("p", { class: "rx-tb-desc" }, d.description) : "",
    h("div", { class: "rx-dc-row" },
      g.placeId ? h("a", { class: "rx-dc-btn primary", href: `https://www.roblox.com/games/${g.placeId}/` }, "Open game page") : null,
      g.placeId && cfg?.servers ? h("a", { class: "rx-dc-btn", href: serversUrl(g.placeId) }, "View Servers") : null));
}

// ── friends in this game ─────────────────────────────────────────────────────
let asking: Promise<void> | null = null;
/** Friends' presence: the Home row's answer when there is a fresh one, else ONE friends list + presence lookup (not on a timer). */
function presence(uid: number): Promise<void> {
  const fp = shared().friendPresence;
  if (fp && fp.uid === uid && !isStale(fp.at, Date.now())) return Promise.resolve();
  return (asking ??= (async () => {
    const fr = await getFriends(uid);
    const names = new Map<number, string>();
    for (const f of fr?.data ?? []) if (Number.isSafeInteger(f?.id) && f.id > 0) names.set(f.id, f.displayName || f.name);
    const ids = [...names.keys()].slice(0, MAX_FRIENDS);
    const replies = await Promise.all(chunk(ids, 100).map((c) =>
      rbx<unknown>(PRESENCE_URL, { method: "POST", body: { userIds: c }, private: true, ttl: 20_000, retry429: false }).catch(() => null)));
    shared().friendPresence = { at: Date.now(), uid, map: presenceMap(replies), names };
  })().catch(() => { const cur = shared().friendPresence; if (!cur || cur.uid !== uid) shared().friendPresence = { at: Date.now(), uid, map: new Map(), names: new Map() }; })
    .finally(() => { asking = null; }));
}

async function drawFriends(c: HTMLElement, g: Game) {
  const box = ov?.querySelector<HTMLElement>(".rx-tb-fr");
  if (!box) return;
  const paint = () => {
    if (card !== c || !ov) return;
    const fp = shared().friendPresence;
    const now = gameOf(c); // the tile may show another game by now
    if (now.placeId !== g.placeId || now.universeId !== g.universeId) return;
    const list = fp ? friendsInGame(fp.map.values(), g) : [];
    const { shown, more } = stackOf(list, 3);
    if (box.dataset.k === `${g.universeId}:${g.placeId}:${list.map((p) => p.userId).join(",")}`) return;
    box.dataset.k = `${g.universeId}:${g.placeId}:${list.map((p) => p.userId).join(",")}`;
    box.replaceChildren(...shown.map((p) => {
      const name = fp?.names.get(p.userId) || "A friend";
      const img = h("img", { alt: "", decoding: "async" });
      void thumb("users/avatar-headshot", p.userId, "48x48").then((u) => { if (u) img.src = u; });
      return h("button", { type: "button", class: "rx-tb-av", "data-act": "friend", "data-uid": String(p.userId), "data-tip": name, "aria-label": `${name} is playing. Open profile` }, img);
    }), ...(more ? [h("span", { class: "rx-tb-more", "data-tip": `${more} more friend${more === 1 ? "" : "s"} playing` }, `+${more}`)] : []));
  };
  box.replaceChildren(); delete box.dataset.k;
  paint();
  const uid = await viewerId({ trustNoUser: true });
  if (!uid || card !== c) return;
  await presence(uid);
  paint();
}

// ── player card (hover a friend's avatar) ────────────────────────────────────
let pcard: HTMLElement | null = null;
let pcTimer = 0, pcHide = 0, pcToken = 0;
function ensureCard(): HTMLElement {
  if (pcard) return pcard;
  pcard = h("div", { id: "rx-tb-card", role: "dialog", "aria-label": "Player card" });
  pcard.addEventListener("mouseenter", () => clearTimeout(pcHide));
  pcard.addEventListener("mouseleave", () => { pcHide = window.setTimeout(closeCard, 220); });
  document.body.append(pcard);
  return pcard;
}
/** Closes the card; the Escape and scroll listeners exist only while it is open. */
function closeCard() {
  clearTimeout(pcTimer); pcToken++;
  pcard?.classList.remove("rx-show"); ov?.classList.remove("rx-tb-hold");
  document.removeEventListener("keydown", onKey); window.removeEventListener("scroll", onScroll);
}
function placeCard(anchor: Element) {
  const c = pcard!, r = anchor.getBoundingClientRect();
  const w = c.offsetWidth, ht = c.offsetHeight;
  c.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.left))}px`;
  c.style.top = `${r.bottom + 8 + ht > window.innerHeight - 8 ? Math.max(8, r.top - ht - 8) : r.bottom + 8}px`;
}
const count = (url: string) => rbx<{ count?: number }>(url, { ttl: 600_000, retry429: false }).then((r) => (typeof r?.count === "number" ? r.count : null)).catch(() => null);
async function openCard(anchor: HTMLElement, uid: number) {
  const my = ++pcToken;
  const c = ensureCard();
  hideTip();
  ov?.classList.add("rx-tb-hold"); // keep the buttons up while the pointer travels to the card
  c.replaceChildren(h("div", { class: "rx-pc-skel" }));
  c.classList.add("rx-show");
  document.addEventListener("keydown", onKey); window.addEventListener("scroll", onScroll, { passive: true });
  placeCard(anchor);
  const F = "https://friends.roblox.com/v1/users/" + uid;
  const [user, friends, followers, following] = await Promise.all([getUser(uid).catch(() => null), count(`${F}/friends/count`), count(`${F}/followers/count`), count(`${F}/followings/count`)]);
  if (my !== pcToken) return;
  if (!user) { c.replaceChildren(h("div", { class: "rx-pc-msg" }, "Couldn't load this player.")); return; }
  const av = h("img", { class: "rx-pc-av", alt: "", decoding: "async" });
  void thumb("users/avatar", uid, "150x150").then((u) => { if (u && my === pcToken) av.src = u; });
  const n = (v: number | null, label: string) => h("div", null, h("b", null, shortCount(v)), h("span", null, label));
  c.replaceChildren(
    h("div", { class: "rx-pc-head" }, av,
      h("div", { class: "rx-pc-who" }, h("div", { class: "rx-pc-dn" }, user.displayName || user.name), h("div", { class: "rx-pc-un" }, `@${user.name}`))),
    h("div", { class: "rx-pc-stats" }, n(friends, "Friends"), n(followers, "Followers"), n(following, "Following")),
    h("div", { class: "rx-pc-foot" }, h("span", null, `Joined ${day(user.created)}`),
      h("button", { type: "button", class: "rx-pc-link", onclick: () => openProfile(uid) }, "View profile ", icon("arrow-right", 12))));
  placeCard(anchor);
}
function openProfile(uid: number) { if (Number.isSafeInteger(uid) && uid > 0) location.href = `https://www.roblox.com/users/${uid}/profile`; }

// on the overlay itself (built in build()): the avatars only ever sit inside it
function avOver(e: PointerEvent) {
  const a = (e.target as Element).closest<HTMLElement>(".rx-tb-av");
  if (!a || a.contains(e.relatedTarget as Node | null)) return;
  clearTimeout(pcTimer); clearTimeout(pcHide);
  const uid = Number(a.dataset.uid);
  pcTimer = window.setTimeout(() => void openCard(a, uid), 450);
}
function avOut(e: PointerEvent) {
  const a = (e.target as Element).closest<HTMLElement>(".rx-tb-av");
  if (!a || a.contains(e.relatedTarget as Node | null) || (e.relatedTarget as Element | null)?.closest?.("#rx-tb-card")) return;
  clearTimeout(pcTimer);
  pcHide = window.setTimeout(closeCard, 220);
}
const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeCard(); };
const onScroll = () => { hideTip(); closeCard(); };

// ── messages ─────────────────────────────────────────────────────────────────
let toastEl: HTMLElement | null = null;
let toastTimer = 0;
function toast(text: string, action?: string, run?: () => void) {
  if (toastEl) { clearTimeout(toastTimer); toastEl.remove(); }
  const el = h("div", { id: "rx-tb-toast", role: "status" }, h("span", { title: text }, text),
    action && run ? h("button", { type: "button", onclick: () => { clearTimeout(toastTimer); closeAnimated(el, { remove: true }); run(); } }, action) : null);
  toastEl = el;
  dock(el, "center"); // centred, above Roblox's chat and other ROXTRA cards when they share the bottom line (shared/dock.ts)
  toastTimer = window.setTimeout(() => closeAnimated(el, { remove: true }), action ? 6000 : 3500);
}
function say(text: string) { toast(text); }
