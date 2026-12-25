// Roblox's own Continue row in the order you really played, with the private games of the last 30 days. Roblox's tiles only get a CSS `order` or are hidden:
// none is moved, rebuilt or removed. Games it doesn't have get a copy of one of its tiles.
import { h, type Feature, type Start } from "../../../core";
import { passes } from "../../../core/again";
import { read, whoIs } from "../../../core/net";
import { icon, mask, pageCss } from "../../../ui";
import { reorder } from "../../../ui/flow.shared";
import { iLock } from "../../../ui/icons";
import { dayKey } from "../../servers/public";
import { gameIcon } from "../data/api.shared";
import { isObj } from "../data/read";
import { mergeContinue, parsePrivateUniverses, parseRecentlyVisited, privateCandidates, sameContinue, tileIds, type Game } from "./continue-model";
import { lastPlayedDays } from "./playtime-model";
import { myDays } from "./playtime-store";
import { recentUrl } from "./recent.shared";

const SECTIONS = ['[data-rx-hs="sort:continue"]', '[data-rx-hs="text:continue"]'];
export const feature: Feature = { on: { any: ["home.continueAccurate", "home.continuePrivate"] }, pages: ["home"], when: { near: SECTIONS.join(",") } };

const CONT = "data-rx-cont", OFF = "data-rx-cont-off";
// Roblox has two Homes (both in use, 2026-12-24): one of sdui tiles, and one of the classic game cards
const ITEM = '[id="collection-carousel-item"],li.game-card', TILE = ".sdui-game-tile,.game-card-container", LINK = "a:is(.sdui-game-tile-primary,.game-card-link)";
const NAME = '.text-title-medium[data-sdui-text="true"],.game-card-name', FOOT = ".sdui-game-tile-footer-row,.game-card-info";
const PICTURE = '[data-testid="sdui-tile-image-container"],.thumbnail-2d-container';
const MINUTE = typeof __RX_TEST__ !== "undefined" && __RX_TEST__ ? 1500 : 60_000;
const KEPT = 5 * 60_000; // switching the settings off and on asks nothing new
const CSS = `[${OFF}][${OFF}]{display:none!important}.rx-cont-lock{display:inline-flex;align-items:center;gap:4px;color:var(--rx-text-muted);font-size:12px;line-height:16px;white-space:nowrap}`;

/** One of Roblox's tiles. `el`: its outermost element, the container's own child. */
type Own = Game & { el: HTMLElement };

const ours = (el: Element) => !!el.closest(`[${CONT}]`);
const section = () => document.querySelector(SECTIONS[0]!) ?? document.querySelector(SECTIONS[1]!);

/** Roblox's row as it stands now; null while it can't be understood. */
function see(): { box: HTMLElement; tiles: Own[] } | null {
  const sec = section(), found = [...sec?.querySelectorAll<HTMLElement>(TILE) ?? []].filter((t) => !ours(t)), one = found[0];
  if (!sec || !one || [...sec.querySelectorAll(ITEM)].some((i) => !ours(i) && !i.querySelector(LINK))) return null;
  const flows = (el: Element) => /(flex|grid)$/.test(getComputedStyle(el).display);
  // several tiles: the first element around all of them. One alone doesn't show which that is, but the item's own parents do
  const item = one.closest(ITEM), holds = (el: Element) => (found.length > 1 ? found.every((t) => el.contains(t)) : !!item && el !== item && el.contains(item) && flows(el));
  let box: HTMLElement | null = one.parentElement;
  while (box && !holds(box)) box = box === sec ? null : box.parentElement;
  if (!box || !sec.contains(box) || !flows(box)) return null;
  const links = found.map((t) => t.querySelector(LINK)?.getAttribute("href") ?? ""), tiles: Own[] = [];
  if (links.includes("")) return null; // one is still without its game
  for (const [i, t] of found.entries()) {
    let el = t;
    while (el.parentElement && el.parentElement !== box) el = el.parentElement;
    if (tiles.some((x) => x.el === el)) return null; // two tiles in one place
    tiles.push({ ...tileIds(links[i]!), name: "", el });
  }
  return { box, tiles };
}

/** A copy of Roblox's tile `from` with nothing left of its game, nor of what Roxtra put on it. */
function copyOf(from: HTMLElement, g: Game, secret: boolean, height: number): { el: HTMLElement; img: HTMLImageElement } {
  const el = from.cloneNode(true) as HTMLElement, all = () => [...el.querySelectorAll<HTMLElement>("*")];
  const link = el.querySelector<HTMLElement>(LINK)!, name = el.querySelector<HTMLElement>(NAME)!;
  let foot = el.querySelector<HTMLElement>(FOOT);
  if (!foot) { foot = h("div", { class: "sdui-game-tile-footer-row" }); link.closest(TILE)!.append(foot); }
  const keep = [link, name, foot, ...el.querySelectorAll(PICTURE)], drop = (x: Element) => { if (!keep.some((k) => x.contains(k))) x.remove(); };
  for (const x of all()) if (x.hasAttribute("data-rx") || [...x.classList].some((c) => c.startsWith("rx-"))) drop(x);
  const img = link.querySelector("img") ?? h("img");
  if (!link.contains(img)) (link.querySelector(".thumbnail-2d-container") ?? link.querySelector(PICTURE) ?? link).prepend(img);
  keep.push(img);
  for (const x of el.querySelectorAll('img,source,svg,video,canvas,button,[class*="icon-"],[data-sdui-text]')) drop(x);
  for (const x of [el, ...all()]) {
    if (x.hasAttribute("data-rx-private")) x.style.filter = "";
    for (const { name: k } of [...x.attributes]) if (k.startsWith("data-rx") || ["title", "aria-label", "aria-labelledby", "aria-describedby"].includes(k)) x.removeAttribute(k);
    for (const c of [...x.classList]) if (/^(rx|k)-/.test(c)) x.classList.remove(c);
    if (x.style.backgroundImage) x.style.backgroundImage = "";
    if (x.matches(".game-card-link")) x.id = String(g.universeId); // the classic card's id is its game
    if (x.matches("a")) x.setAttribute("href", `https://www.roblox.com/games/${g.placeId}?placeId=${g.placeId}&universeId=${g.universeId}`);
    for (const n of [...x.childNodes]) if (n.nodeType === Node.TEXT_NODE) n.remove();
  }
  for (const k of ["src", "srcset", "sizes"]) img.removeAttribute(k);
  img.alt = ""; // the name stands beside it
  img.addEventListener("error", () => img.removeAttribute("src")); // an empty place, never a broken picture
  name.textContent = g.name || "Game";
  foot.replaceChildren(...(secret ? [h("span", { class: "rx-cont-lock" }, icon(iLock, 12), "Private")] : []));
  if (height) Object.assign(foot.style, { boxSizing: "border-box", minHeight: `${height}px` }); // as high as with Roblox's numbers
  el.style.order = "";
  el.setAttribute(CONT, String(g.universeId));
  return { el: secret ? mask(el, "roxtra") : el, img };
}

/** Without a picture the place stays empty. */
async function fill(img: HTMLImageElement, picture: Promise<string | null>): Promise<void> {
  const src = await picture;
  if (src) img.src = src;
}

export const start: Start = async (ctx) => {
  const me = await whoIs(ctx);
  if (!me || ctx.signal.aborted) return;
  pageCss(CSS);
  // what is shown. null: not known, or its setting is off
  let recent: Game[] | null = null, priv: Game[] | null = null, day: ReadonlyMap<number, string> = new Map();
  const touched = new Set<HTMLElement>(), built = new Map<string, HTMLElement>(); // Roblox's tiles that we changed, and our own
  const secrets = new Set<number>(); // still private, and masked, once Roblox lists it as played last and it is no longer asked about
  let height = 0;

  const put = (el: HTMLElement, order: string, off: boolean) => {
    el.style.order = order; el.toggleAttribute(OFF, off);
    if (order || off) touched.add(el); else touched.delete(el);
  };
  ctx.undo(() => { // whatever the row looks like by now
    for (const el of touched) put(el, "", false);
    for (const el of document.querySelectorAll(`[${CONT}]`)) el.remove();
  });

  const paint = () => {
    if (ctx.signal.aborted || !(recent || priv || touched.size || built.size)) return;
    const row = see();
    if (!row) return;
    const { box, tiles } = row, out = mergeContinue(tiles, recent, priv, day), same = sameContinue(tiles, out), places = new Map<HTMLElement, string>();
    const secret = (g: Game) => secrets.has(g.universeId), keyOf = (g: Game) => `${g.universeId}${secret(g) ? " private" : ""}`;
    const fresh = same ? [] : out.filter((g) => !("el" in g) && !built.has(keyOf(g)));
    if (fresh.length) {
      const whole = tiles.filter(({ el }) => el.querySelector(NAME)), from = (whole.find(({ el }) => !el.hasAttribute(OFF) && el.querySelector(`${LINK} img[src]`)) ?? whole[0])?.el;
      if (!from) return; // still being drawn
      height = from.querySelector<HTMLElement>(FOOT)?.offsetHeight || height; // 0 while it is hidden
      for (const g of fresh) {
        const { el, img } = copyOf(from, g, secret(g), height);
        built.set(keyOf(g), el);
        void fill(img, gameIcon(ctx, g.universeId)); // asked for in this turn, so all of them go in one request
      }
    }
    if (!same) out.forEach((g, i) => places.set("el" in g ? (g as Own).el : built.get(keyOf(g))!, String(i)));
    const off = (el: HTMLElement) => !same && !places.has(el), order = (el: HTMLElement) => places.get(el) ?? "", now = new Set(tiles.map((t) => t.el));
    if ([...now].every((el) => (el.style.order || "") === order(el) && el.hasAttribute(OFF) === off(el)) && [...touched].every((el) => now.has(el))
      && [...built.values()].every((el) => places.has(el) && el.parentElement === box && el.style.order === order(el))) return;
    void reorder(box, () => {
      for (const el of touched) if (!now.has(el)) put(el, "", false);
      for (const el of now) put(el, order(el), off(el));
      for (const [k, el] of built) {
        if (!places.has(el)) { el.remove(); built.delete(k); continue; }
        el.style.order = order(el);
        if (el.parentElement !== box) box.append(el);
      }
    });
  };

  // `anew`: a kept answer won't do, after a lost one or when the user comes back
  const anew = { list: false, games: false };
  let newest = 0, asked = 0, first = true, owed: (() => void) | null = null;
  /** Asks and orders. `back`: the user came back, so without a new list everything stays as it is. */
  const look = (back = false) => {
    const turn = ++newest, over = () => turn !== newest || ctx.signal.aborted;
    owed = null;
    void ctx.again(async () => {
      if (over()) return;
      if (!first && !see()) { owed = () => look(back); throw new Error("Roblox is drawing the Continue row"); } // asked when it is back, or by `again`
      first = false; owed = null;
      const lost: unknown[] = [], log = ctx.get("home.continuePrivate") ? myDays(me).catch(() => null) : null;
      let list: Game[] | null = null, games: Game[] | null = null, last = day;
      if (ctx.get("home.continueAccurate")) {
        asked = Date.now();
        try {
          list = await read(ctx, recentUrl(ctx.page), { private: true, retry: false, maxAge: anew.list ? 0 : KEPT, parse: (raw) => {
            const got = parseRecentlyVisited(raw);
            if (!got) throw new Error("no recently visited list");
            return got;
          } });
          if (over()) return;
          anew.list = false;
        } catch (e) {
          if (over()) return;
          anew.list = true;
          if (back) throw e;
          lost.push(e); list = recent;
        }
      }
      if (log) {
        const days = await log;
        if (over()) return;
        if (!days) games = priv; // can't be read: none, or those that stand there
        else {
          last = lastPlayedDays(days, dayKey(Date.now()));
          const ids = privateCandidates(last, new Set(list?.map((g) => g.universeId)));
          try {
            games = ids.length ? await read(ctx, `https://develop.roblox.com/v1/universes/multiget?${ids.map((u) => `ids=${u}`).join("&")}`, { private: true, retry: false, maxAge: anew.games ? 0 : KEPT, parse: (raw) => {
              if (!isObj(raw) || !Array.isArray(raw["data"])) throw new Error("no list of games");
              return parsePrivateUniverses(raw, ids);
            } }) : [];
            if (over()) return;
            anew.games = false;
            for (const u of ids) secrets.delete(u);
            for (const g of games) secrets.add(g.universeId);
          } catch (e) {
            if (over()) return;
            anew.games = true; lost.push(e);
            games = ids.flatMap((u) => priv?.filter((g) => g.universeId === u) ?? []); // those we had, in the new order
          }
        }
      }
      recent = list; priv = games; day = last;
      paint();
      if (lost.length) throw lost.find(passes) ?? lost[0];
    });
  };

  let waiting: (() => void) | null = null;
  /** Not within a minute of the last question: then as soon as that is over, or a short game would never count. */
  const refresh = () => {
    waiting?.(); waiting = null;
    if (!ctx.get("home.continueAccurate") || !ctx.get("home.continueRefresh")) return;
    const left = asked + MINUTE - Date.now();
    if (left > 0) { waiting = ctx.after(left, () => { waiting = null; if (!document.hidden) refresh(); }); return; } // hidden: the next return does it. Seen without the focus counts, because getting that is no return of its own
    anew.list = anew.games = true;
    look(true);
  };
  ctx.back(0, refresh);
  ctx.watch(["home.continueAccurate", "home.continuePrivate"], () => {
    if (!ctx.get("home.continueAccurate")) recent = null;
    if (!ctx.get("home.continuePrivate")) priv = null;
    paint(); // what was switched off goes at once
    look();
  });

  let soon = false;
  const redrawn = () => {
    if (soon) return;
    soon = true;
    queueMicrotask(() => { // still in the frame of the change, once for all of them
      soon = false;
      if (ctx.signal.aborted) return;
      paint();
      if (owed && see()) owed();
    });
  };
  // Tiles everywhere on Home: the tag on their section can come after them. The heading, because the tag comes with it
  ctx.each(`${TILE},${LINK},[data-testid="section-header-title-subtitle-container"]`, (el) => { if (ours(el)) return; redrawn(); return redrawn; }, { attrs: ["href"] });
  look();
};
