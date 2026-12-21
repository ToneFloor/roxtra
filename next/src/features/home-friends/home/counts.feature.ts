// "12K playing" on Home's game tiles that show no count. As soon as Roblox shows its own, ours goes.
// The idea comes from BTRoblox; code, look and icons are ROXTRA's own.
import { h, type Feature, type Start } from "../../../core";
import { whoIs } from "../../../core/net";
import { enter, icon, pageCss } from "../../../ui";
import { iPerson } from "../../../ui/icons";
import { games } from "../data/api.shared";
import { num } from "../data/read";
import { playingText, universeFromHref } from "./row-model";

// two kinds of tile: the new ones carry the game in their link, the classic ones in their id
const TILES = [".sdui-game-tile", "li.hover-game-tile"].map((t) => `.game-home-page-container ${t}`).join(",");
export const feature: Feature = { on: "home.playerCounts", pages: ["home"], when: { near: TILES } };

const CSS = `.rx-pc{display:inline-flex;align-items:center;gap:3px;margin-left:auto;color:var(--rx-text-muted);font-size:12px;line-height:16px;white-space:nowrap}.rx-pc>.k-ic{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}`;
type Tile = { universe: number; chip: HTMLElement | null };

export const start: Start = async (ctx) => {
  if (!(await whoIs(ctx)) || ctx.signal.aborted) return;
  pageCss(CSS);
  const tiles = new Map<Element, Tile>(), counts = new Map<number, number>(), want = new Set<Element>();
  let flushing: (() => void) | null = null;

  /** Roblox shows a count of its own. */
  const native = (el: Element): boolean => {
    if ([...el.querySelectorAll(".icon-filled-person-play")].some((i) => !i.closest(".rx-pc") && (i.parentElement?.textContent ?? "").trim())) return true;
    const meta = el.matches("li") ? el.querySelector(".wide-game-tile-metadata,.game-card-info") : el.querySelector('[data-testid="tile-footer-right"]');
    const said = [...(meta?.childNodes ?? [])].filter((n) => !(n instanceof Element && n.matches(".rx-pc"))).map((n) => n.textContent).join("").trim();
    return el.matches("li") ? /playing/i.test(said) : !!said;
  };
  const paint = (el: Element) => {
    const t = tiles.get(el), n = t && counts.get(t.universe);
    if (!t) return;
    if (n === undefined || native(el)) { t.chip?.remove(); t.chip = null; return; }
    if (t.chip?.isConnected) return;
    const text = playingText(n);
    t.chip = h("span", { class: "rx-pc", title: `${n.toLocaleString()} playing now` }, icon(iPerson, 14), text);
    (el.querySelector(".sdui-game-tile-footer,.wide-game-tile-metadata") ?? el).append(t.chip);
    void enter(t.chip, { from: "fade" });
  };
  const flush = () => {
    flushing = null;
    const now = [...want].filter((el) => tiles.has(el) && !native(el)), ids = [...new Set(now.map((el) => tiles.get(el)!.universe))].filter((u) => !counts.has(u));
    want.clear();
    (ids.length ? games(ctx, ids) : Promise.resolve(new Map())).then((got) => {
      for (const [u, g] of got) if (g.playing !== null) counts.set(u, g.playing);
      for (const el of now) { paint(el); const t = tiles.get(el); if (t?.chip) late.observe(el, { childList: true, subtree: true, characterData: true }); }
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
