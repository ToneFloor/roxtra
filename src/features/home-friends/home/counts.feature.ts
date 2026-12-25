// How many play, "12.3K", on Home's game tiles that show no count. As soon as Roblox shows its own, ours goes.
// The idea comes from BTRoblox; code, look and icons are ROXTRA's own.
import { h, type Feature, type Start } from "../../../core";
import { number, players } from "../../../core/format";
import { ApiError, whoIs } from "../../../core/net";
import { enter, icon, pageCss } from "../../../ui";
import { iPerson } from "../../../ui/icons";
import { games } from "../data/api.shared";
import { chunk, num } from "../data/read";
import { universeFromHref } from "./row-model";

// the new tiles and the small classic cards carry the game in their link, the wide classic ones in their id
const TILES = [".sdui-game-tile", "li.hover-game-tile", "li.game-card.game-tile"].map((t) => `.game-home-page-container ${t}`).join(",");
export const feature: Feature = { on: "home.playerCounts", pages: ["home"], when: { near: TILES } };

const CSS = `.rx-pc{display:inline-flex;align-items:center;gap:3px;color:var(--rx-text-muted);font-size:12px;line-height:16px;white-space:nowrap}.rx-pc>.k-ic{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}`;
type Tile = { universe: number; chip: HTMLElement | null; off: () => void };
const OLD = 180_000; // ms: after that long the numbers are asked for again when the user comes back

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
    const title = `${number(n)} playing now`, text = players(n);
    if (t.chip?.isConnected) { if (t.chip.title !== title) { t.chip.title = title; t.chip.children[1]!.textContent = text; } return; }
    // right after the rating. On the classic tiles with Roblox's own classes, whose icon needs `.game-card-info` around it
    const info = el.querySelector(".wide-game-tile-metadata .game-card-info,.game-card-friend-info");
    t.chip = h("span", { class: "rx-pc", title }, info ? h("span", { class: "info-label icon-playing-counts-gray" }) : icon(iPerson, 16), h("span", { class: info && "info-label playing-counts-label" }, text));
    (info ?? el.querySelector(".sdui-game-tile-footer,.wide-game-tile-metadata") ?? el).append(t.chip);
    late.observe(el, { childList: true, subtree: true, characterData: true });
    void enter(t.chip, { from: "fade" });
  };
  const flush = () => {
    const left = hold - Date.now();
    if (left > 0) { flushing = ctx.after(left, flush); return; } // Roblox asked for a pause: the tiles seen since then wait for it together
    flushing = null;
    const now = [...want].filter((el) => tiles.has(el) && !native(el)), mine = new Set(now.map((el) => tiles.get(el)!.universe)), ids = [...mine].filter((u) => !asked.has(u));
    want.clear();
    for (const u of ids) asked.add(u);
    // A count is only decoration: a game that Roblox left out is not asked for again before the user comes back. After a lost answer it is, three times at most
    Promise.all(chunk(ids, 50).map((part) => games(ctx, part)
      .then((got) => { for (const [u, { playing }] of got) if (playing !== null) counts.set(u, playing); }, (e: unknown) => {
        if (e instanceof ApiError && e.status === 429) hold = Date.now() + (e.retryAfter ?? 2) * 1000 + 100;
        if (++lost <= 3) ctx.after(20_000, () => {
          for (const u of part) asked.delete(u);
          for (const [el, t] of tiles) if (part.includes(t.universe)) want.add(el);
          flushing ??= ctx.after(0, flush);
        });
      }))).then(() => {
      if (ctx.signal.aborted) return;
      for (const [el, t] of tiles) if (mine.has(t.universe)) paint(el); // also a second tile of the same game that came meanwhile
    }).catch(() => {}); // no count is better than a wrong one
  };
  // Roblox may fill in its own number later. Only tiles with our chip are watched.
  const late = new MutationObserver((records) => { for (const el of new Set(records.map((r) => (r.target instanceof Element ? r.target : r.target.parentElement)?.closest(TILES)))) if (el) paint(el); });
  ctx.undo(() => late.disconnect());

  const watch = (el: Element, t: Tile) => { t.off(); t.off = ctx.near(el, () => { want.add(el); flushing ??= ctx.after(150, flush); }); };
  // the tiles in sight at once, the others when they come into sight. The old numbers stay until then
  ctx.back(OLD, () => { asked.clear(); lost = 0; for (const [el, t] of tiles) watch(el, t); });

  ctx.each(TILES, (el) => {
    const universe = num(el.id) || (universeFromHref(el.querySelector("a[href]")?.getAttribute("href")) ?? 0);
    if (!universe || el.closest(".friend-carousel-container,[data-rx-cont]")) return;
    const t: Tile = { universe, chip: null, off() {} };
    tiles.set(el, t); watch(el, t);
    return () => { t.off(); tiles.delete(el); t.chip?.remove(); };
  }, { attrs: ["href", "id"] });
};
