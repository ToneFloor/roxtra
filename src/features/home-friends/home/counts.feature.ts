// How many play, "12K", on Home's game tiles that show no count. As soon as Roblox shows its own, ours goes.
// The idea comes from BTRoblox; code, look and icons are ROXTRA's own.
import { h, type Feature, type Start } from "../../../core";
import { ApiError, read, whoIs } from "../../../core/net";
import { enter, icon, pageCss } from "../../../ui";
import { iPerson } from "../../../ui/icons";
import { chunk, isObj, list, num } from "../data/read";
import { playingText, universeFromHref } from "./row-model";

// two kinds of tile: the new ones carry the game in their link, the classic ones in their id
const TILES = [".sdui-game-tile", "li.hover-game-tile"].map((t) => `.game-home-page-container ${t}`).join(",");
export const feature: Feature = { on: "home.playerCounts", pages: ["home"], when: { near: TILES } };

const CSS = `.rx-pc{display:inline-flex;align-items:center;gap:3px;color:var(--rx-text-muted);font-size:12px;line-height:16px;white-space:nowrap}.rx-pc>.k-ic{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}`;
const parse = (raw: unknown) => list(isObj(raw) ? raw["data"] : null).filter(isObj).flatMap((r) => { const u = num(r["id"]), n = r["playing"]; return u && typeof n === "number" && n >= 0 ? [[u, n] as const] : []; });
type Tile = { universe: number; chip: HTMLElement | null };

export const start: Start = async (ctx) => {
  if (!(await whoIs(ctx)) || ctx.signal.aborted) return;
  pageCss(CSS);
  const tiles = new Map<Element, Tile>(), counts = new Map<number, number>(), want = new Set<Element>(), asked = new Set<number>();
  let flushing: (() => void) | null = null, hold = 0, lost = 0;

  /** Roblox shows a count of its own. */
  const native = (el: Element): boolean => {
    if ([...el.querySelectorAll(".icon-filled-person-play,.icon-playing-counts-gray")].some((i) => !i.closest(".rx-pc") && (i.parentElement?.textContent ?? "").trim())) return true;
    const meta = el.matches("li") ? el.querySelector(".wide-game-tile-metadata,.game-card-info") : el.querySelector('[data-testid="tile-footer-right"]');
    const said = [...(meta?.childNodes ?? [])].filter((n) => !(n instanceof Element && n.matches(".rx-pc"))).map((n) => n.textContent).join("").trim();
    return el.matches("li") ? /playing/i.test(said) : !!said;
  };
  const paint = (el: Element) => {
    const t = tiles.get(el), n = t && counts.get(t.universe);
    if (!t) return;
    if (n === undefined || native(el)) { t.chip?.remove(); t.chip = null; return; }
    if (t.chip?.isConnected) return;
    // right after the rating. On the classic tiles with Roblox's own classes, whose icon needs `.game-card-info` around it
    const text = playingText(n), info = el.querySelector(".wide-game-tile-metadata .game-card-info");
    t.chip = h("span", { class: "rx-pc", title: `${n.toLocaleString()} playing now` }, info ? h("span", { class: "info-label icon-playing-counts-gray" }) : icon(iPerson, 16), h("span", { class: info && "info-label playing-counts-label" }, text));
    (info ?? el.querySelector(".sdui-game-tile-footer,.wide-game-tile-metadata") ?? el).append(t.chip);
    void enter(t.chip, { from: "fade" });
  };
  const flush = () => {
    const left = hold - Date.now();
    if (left > 0) { flushing = ctx.after(left, flush); return; } // Roblox asked for a pause: the tiles seen since then wait for it together
    flushing = null;
    const now = [...want].filter((el) => tiles.has(el) && !native(el)), ids = [...new Set(now.map((el) => tiles.get(el)!.universe))].filter((u) => !asked.has(u));
    want.clear();
    for (const u of ids) asked.add(u);
    // A count is only decoration: a game that Roblox left out is not asked for again. After a lost answer it is, three times on a page at most
    Promise.all(chunk(ids, 50).map((part) => read(ctx, `https://games.roblox.com/v1/games?universeIds=${part.join(",")}`, { retry: false, maxAge: 60_000, parse })
      .then((got) => { for (const [u, n] of got) counts.set(u, n); }, (e: unknown) => {
        const no = e instanceof ApiError ? e : null, status = no?.status ?? 0;
        if (status === 429) hold = Date.now() + (no?.retryAfter ?? 2) * 1000 + 100;
        else if (status > 399 && status < 500) return;
        if (++lost <= 3) ctx.after(20_000, () => {
          for (const u of part) asked.delete(u);
          for (const [el, t] of tiles) if (part.includes(t.universe)) want.add(el);
          flushing ??= ctx.after(0, flush);
        });
      }))).then(() => {
      if (ctx.signal.aborted) return;
      for (const [el, t] of tiles) { paint(el); if (t.chip) late.observe(el, { childList: true, subtree: true, characterData: true }); }
    }).catch(() => {}); // no count is better than a wrong one
  };
  // Roblox may fill in its own number later. Only tiles with our chip are watched.
  const late = new MutationObserver((records) => { for (const el of new Set(records.map((r) => (r.target instanceof Element ? r.target : r.target.parentElement)?.closest(TILES)))) if (el) paint(el); });
  ctx.undo(() => late.disconnect());

  ctx.each(TILES, (el) => {
    const universe = el.matches("li") ? num(el.id) : universeFromHref(el.querySelector("a[href]")?.getAttribute("href")) ?? 0;
    if (!universe || el.closest(".friend-carousel-container,[data-rx-cont]")) return;
    const t: Tile = { universe, chip: null };
    tiles.set(el, t);
    ctx.near(el, () => { if (tiles.get(el) !== t) return; want.add(el); flushing ??= ctx.after(150, flush); });
    return () => { if (tiles.get(el) === t) tiles.delete(el); t.chip?.remove(); };
  }, { attrs: ["href", "id"] });
};
