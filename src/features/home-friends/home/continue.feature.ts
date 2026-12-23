// The Continue row in the order you really played, with your private games in it. Roblox's own tiles are reused and never removed.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:195217-195384 (accurate Continue, private games)
import { h, type Feature, type Start } from "../../../core";
import { passes } from "../../../core/again";
import { read, whoIs } from "../../../core/net";
import { icon, mask, pageCss } from "../../../ui";
import { reorder } from "../../../ui/flow.shared";
import { iLock } from "../../../ui/icons";
import { dayKey } from "../../servers/public";
import { gameIcon } from "../data/api.shared";
import { lastPlayedDays } from "./playtime-model";
import { myDays } from "./playtime-store";
import { recentUrl } from "./recent.shared";
import { mergeContinue, parsePrivateUniverses, parseRecentlyVisited, privateCandidates, sameContinue, tileIds, type Game } from "./continue-model";

// `sections` names Home's sections. The link /charts/v2/Continue is the same in every language; the title is only for pages without that link.
const SECTION = '[data-rx-hs="sort:continue"],[data-rx-hs="text:continue"]';
export const feature: Feature = { on: { any: ["home.continueAccurate", "home.continuePrivate"] }, pages: ["home"], when: { near: SECTION } }; // home/ask.feature.ts has asked already

const TILE = ".sdui-game-tile", ITEM = '[id="collection-carousel-item"]', LINK = "a.sdui-game-tile-primary", NAME = '[data-sdui-text="true"].text-title-medium';
const OFF = "data-rx-cont-off", CSS = `[${OFF}]{display:none!important}.rx-cont-foot{display:flex;align-items:center;gap:4px;min-height:18px;font-size:12px;line-height:18px;color:var(--rx-text-muted)}.rx-cont-foot>.k-ic{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}`;
declare const __RX_TEST__: boolean | undefined;
/** The setting's text promises "at most once a minute". */
const REFRESH = typeof __RX_TEST__ !== "undefined" && __RX_TEST__ ? 1500 : 60_000;
type Mine = Game & { wrap: HTMLElement };

export const start: Start = async (ctx) => {
  pageCss(CSS);
  const me = await whoIs(ctx);
  let box: Element | null = null;
  if (!me) return;
  const added = new Map<number, HTMLElement>();
  let recent: Game[] | null = null, priv: Game[] | null = null, days: ReadonlyMap<number, string> = new Map(), ready = false, waiting = false;

  /** Roblox's tiles, each with the child of the row that carries it. null: a layout we can't order. */
  const row = (): Mine[] | null => {
    const tiles = [...box!.querySelectorAll<HTMLElement>(TILE)].filter((t) => !t.closest("[data-rx-cont]"));
    const out = tiles.flatMap((t) => {
      const href = t.querySelector(LINK)?.getAttribute("href");
      if (!href) return [];
      let wrap = t.closest<HTMLElement>(ITEM) ?? t;
      while (tiles.length > 1 && wrap.parentElement && wrap.parentElement !== box && wrap.parentElement.querySelectorAll(TILE).length === 1) wrap = wrap.parentElement;
      return [{ ...tileIds(href), name: t.querySelector(NAME)?.textContent?.trim() ?? "", wrap }];
    });
    const list = out[0]?.wrap.parentElement;
    return list && out.length === tiles.length && out.every((g) => g.wrap.parentElement === list) && /flex|grid/.test(getComputedStyle(list).display) ? out : null;
  };
  /** Same markup as Roblox's tile, so it looks and scrolls the same. A copy has no handlers of Roblox: it is a plain link. */
  const build = (like: HTMLElement, g: Game): HTMLElement => {
    const el = like.cloneNode(true) as HTMLElement, isPrivate = !!priv?.some((p) => p.universeId === g.universeId);
    // what ROXTRA put on the first game (play button, count, hover buttons) belongs to that game
    for (const x of el.querySelectorAll('[class^="rx-"],[class*=" rx-"],[data-rx-slot]')) x.remove();
    for (const x of [el, ...el.querySelectorAll("*")]) for (const a of [...x.attributes]) if (a.name.startsWith("data-rx-")) x.removeAttribute(a.name);
    el.removeAttribute("style"); el.setAttribute("data-rx-cont", String(g.universeId));
    const a = el.querySelector<HTMLAnchorElement>(LINK), name = el.querySelector(NAME), img = el.querySelector("img"), foot = el.querySelector(".sdui-game-tile-footer-row");
    if (a) a.href = `https://www.roblox.com/games/${g.placeId}?placeId=${g.placeId}&universeId=${g.universeId}`;
    if (name) name.textContent = g.name || "Game";
    for (const x of el.querySelectorAll('[data-sdui-text="true"]')) if (x !== name) x.textContent = "";
    if (img) { img.removeAttribute("srcset"); img.removeAttribute("src"); img.alt = ""; void gameIcon(ctx, g.universeId).then((src) => { if (src) img.src = src; }); }
    foot?.replaceChildren(h("div", { class: "rx-cont-foot" }, isPrivate ? [icon(iLock, 14), "Private"] : null)); // likes and players are not known here
    return isPrivate ? mask(el, "roxtra") : el;
  };
  const apply = () => {
    const now = row();
    if (!ready || !now) return;
    const next = mergeContinue(now, recent, priv, days), same = sameContinue(now, next), list = now[0]!.wrap.parentElement!;
    const tile = (g: Game) => "wrap" in g ? (g as Mine).wrap : added.get(g.universeId), place = (i: number) => same ? "" : String(i), was = next.map(tile);
    const gone = [...added].filter(([, el]) => !was.includes(el) || el.parentElement !== list);
    // all of it is so already: `reorder` would measure every tile for nothing
    if (!gone.length && was.every((el, i) => el?.style.order === place(i)) && now.every((g) => g.wrap.hasAttribute(OFF) !== was.includes(g.wrap))) return;
    void reorder(list, () => {
      for (const [u, el] of gone) { el.remove(); added.delete(u); }
      next.forEach((g, i) => {
        let el = tile(g);
        if (!el) { el = build(now[0]!.wrap, g); list.append(el); added.set(g.universeId, el); }
        el.style.order = place(i);
      });
      for (const g of now) g.wrap.toggleAttribute(OFF, !was.includes(g.wrap)); // the row keeps its length
    });
  };
  const soon = () => { if (waiting) return; waiting = true; queueMicrotask(() => { waiting = false; if (ctx.signal.aborted) return; if (asked) apply(); else void load(); }); }; // Roblox may draw the heading long before the games

  let turn = 0, asked = 0, missing: unknown; // missing: the error, as long as an answer is out
  /** `again`: ask Roblox anew. Without an answer the order stays as it is, and `lost` is the error. */
  const ask = async (again: boolean) => {
    const accurate = ctx.get("home.continueAccurate"), mine = ctx.get("home.continuePrivate");
    let lost: unknown;
    const miss = <T>(old: T) => (e: unknown) => { if (!lost || passes(e)) lost = e; return again ? old : null; };
    const [visited, played] = await Promise.all([
      accurate ? read(ctx, recentUrl(ctx.page), { private: true, maxAge: again ? 0 : 300_000, retry: false, parse: (v) => { const l = parseRecentlyVisited(v); if (!l) throw new Error("No list of games"); return l; } }).catch(miss(recent)) : null,
      mine ? myDays(me).then((d) => lastPlayedDays(d, dayKey(Date.now()))).catch(() => again ? days : null) : null,
    ]);
    const maybe = played ? privateCandidates(played, new Set((visited ?? []).map((g) => g.universeId))) : [];
    const hidden = maybe.length ? await read(ctx, `https://develop.roblox.com/v1/universes/multiget?${maybe.map((u) => `ids=${u}`).join("&")}`, { private: true, maxAge: again ? 0 : 300_000, retry: false, parse: (raw) => parsePrivateUniverses(raw, maybe) }).catch(miss(priv)) : null;
    return { visited, played, hidden, lost };
  };
  let early: ReturnType<typeof ask> | null = ask(false); // before Roblox draws the row, so its order does not change under the pointer
  const load = (again = false): Promise<void> => {
    const my = ++turn;
    return ctx.again(async () => {
      if (my !== turn) return;
      const now = row();
      if (!now) { if (missing) throw missing; return; } // Roblox is drawing the row anew: later
      asked = Date.now();
      const first = early;
      early = null; // only for the first look: a second one that starts meanwhile asks anew
      const got = await (first ?? ask(again)), here = new Set(now.map((g) => g.universeId));
      again = true;
      if (my !== turn || ctx.signal.aborted) return;
      recent = got.visited; days = got.played ?? new Map(); priv = got.hidden?.filter((g) => !here.has(g.universeId)) ?? null; ready = true; missing = got.lost;
      apply();
      if (missing) throw missing; // asked again later: without it the private games stay out until a reload
    });
  };
  box = await ctx.find(SECTION);
  if (!box) return;
  ctx.undo(() => {
    for (const el of added.values()) el.remove();
    for (const g of row() ?? []) { g.wrap.style.order = ""; g.wrap.removeAttribute(OFF); }
  });
  // Roblox redraws the row or gives a tile another game: order it again, in the same frame
  ctx.each(`${SECTION.split(",").map((s) => `${s} ${LINK}`).join(",")}`, (a) => { if (a.closest("[data-rx-cont]")) return undefined; box = a.closest(SECTION); soon(); return soon; }, { attrs: ["href"] });
  ctx.watch(["home.continueAccurate", "home.continuePrivate"], () => void load());
  // Back from a game. Both events: a game in a window of its own leaves this tab visible the whole time. `load` marks the time at once, so two events ask once.
  const back = () => { if (!document.hidden && ctx.get("home.continueAccurate") && ctx.get("home.continueRefresh") && Date.now() - asked >= REFRESH) void load(true); };
  ctx.on(document, "visibilitychange", back); ctx.on(window, "focus", back);
};
