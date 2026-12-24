// What the features of a game page share: which game this is, its numbers, and Roblox's stats row. Loaded once per page.
import { h, type Ctx } from "../../core";
import { passes } from "../../core/again";
import { read, viewer } from "../../core/net";
import { unseen } from "../../core/loaded";
import { feed, type Feed } from "./logic/feed";
import { canManage } from "./logic/manage";
import { placeIdFromPath } from "./logic/places";
import { gameMeta } from "./public";
import { positiveId, rec } from "./logic/read";
import { likeRatio, matchStats, parseGame, type GameStats, type Likes, type StatKey } from "./logic/stats";
import { MUTED, STRONG, WARN } from "./words";

export type Game = { placeId: number; universeId: number; rootPlaceId: number; name: string };
/** Which game this is, from Roblox's own page data. Good for reading. Never use it as the target of an account action. */
export async function gameOf(ctx: Ctx): Promise<Game | null> {
  const placeId = placeIdFromPath(ctx.page.path), meta = placeId && await ctx.find(gameMeta(placeId)), universeId = meta ? positiveId(meta.dataset.universeId) : null;
  if (!meta || !placeId || !universeId) return null;
  return { placeId, universeId, rootPlaceId: positiveId(meta.dataset.rootPlaceId) ?? placeId, name: meta.dataset.placeName ?? "" };
}

export const MINUTE = 60_000;
/** `raw`: the whole answer, for the exact numbers. */
export type Numbers = { stats: GameStats; raw: unknown };
export type Votes = { likes: Likes | null; raw: unknown };
type Feeds = { numbers: Feed<Numbers>; votes: Feed<Votes> };
const feeds = new Map<number, Feeds>();
/** The numbers and votes of an experience, read once for everybody. */
export function feedsOf(universeId: number): Feeds {
  let f = feeds.get(universeId);
  if (!f) {
    const url = (path: string) => `https://games.roblox.com/v1/games${path}?universeIds=${universeId}`;
    feeds.set(universeId, f = {
      numbers: feed((ctx: Ctx, maxAge) => read(ctx, url(""), { maxAge, retry: false, parse: (raw) => {
        const stats = parseGame(raw);
        if (!stats) throw new Error("Unreadable answer: no game");
        return { stats, raw };
      } })),
      votes: feed((ctx: Ctx, maxAge) => read(ctx, url("/votes"), { maxAge, retry: false, parse: (raw) => {
        if (!Array.isArray(rec(raw)?.data)) throw new Error("Unreadable answer: no votes");
        return { likes: likeRatio(raw), raw };
      } })),
    });
  }
  return f;
}

/** For `.catch`: a clear no is `v`. A lost answer goes on, so the part is asked for again. */
export const noIs = <T>(v: T) => (e: unknown): T => { if (passes(e)) throw e; return v; };
/** May the signed-in viewer manage it? Signed out: no. Rejects when Roblox did not answer. For what to show only; an action asks again. */
export async function managed(ctx: Ctx, universeId: number): Promise<boolean> {
  if (viewer() === null) return false;
  return read(ctx, `https://develop.roblox.com/v1/universes/multiget/permissions?ids=${universeId}`, { private: true, maxAge: 10 * MINUTE, retry: false, parse: (r) => canManage(r, universeId) }).catch(noIs(false));
}

/** For what stands in a reserved box at the end of About. Roblox's part comes empty, sometimes spins, and is filled a second or two later: ours would stand
 *  alone at the top and then jump away. So it waits unseen, its room kept. The same for Roblox's own row of other games, while the description above it is still on its way. */
export const waitForAbout = (ctx: Ctx) => unseen(ctx, "#about:is(:has(>#game-details-about-tab-container):not(:has(.game-about-tab-container>*)),:has(.game-about-tab-container>.spinner))>[data-rx-slot],.game-about-tab-container:has(>.spinner):not(:has(>.game-description-container))>.games-detail", 15_000);

// ── your avatar changed on this page ──
const wearers = new Set<() => void>();
export const wore = (): void => { for (const run of [...wearers]) run(); };
export function onWore(ctx: Ctx, run: () => void): void { wearers.add(run); ctx.undo(() => { wearers.delete(run); }); }

// ── Roblox's stats row ──
export const VALUES = ".game-stat-container > .game-stat > .text-lead:not(.rx-own)";
export type Stat = { box: HTMLElement; theirs: HTMLElement; text: string };
/** Roblox's rows, found by label or, in other languages, by value. Not sure which is which: not in the answer. */
export function statsOf(g: GameStats): Map<StatKey, Stat> {
  const rows = [...document.querySelectorAll<HTMLElement>(VALUES)].map((theirs) => {
    const box = theirs.parentElement!;
    return { box, theirs, text: theirs.textContent ?? "", label: box.querySelector(".text-label")?.textContent ?? "" };
  });
  return new Map([...matchStats(rows.map((r) => ({ label: r.label, value: r.text })), g)].map(([k, i]) => [k, rows[i]!]));
}

/** Our value in place of Roblox's: a sibling that looks the same. Roblox's own is hidden, never edited, and comes back on stop. */
export function ownValue(ctx: Ctx, name: string): (s: Stat, text: string) => HTMLElement {
  ctx.style(".game-stat > .rx-hid{display:none!important}");
  const made = new Map<HTMLElement, HTMLElement>();
  return (s, text) => {
    let el = made.get(s.theirs);
    if (!el) {
      for (const [old] of made) if (!old.isConnected) made.delete(old);
      made.set(s.theirs, el = h("p", { class: `${s.theirs.className} rx-own ${name}` }));
      s.theirs.classList.add("rx-hid");
      ctx.undo(() => s.theirs.classList.remove("rx-hid"));
      ctx.place(el, { at: s.theirs, where: "after" });
    }
    if (el.textContent !== text) el.textContent = text;
    return el;
  };
}

// ── the lines under "By <creator>" ──
const BY = ".game-title-container .game-creator", LINE = "rx-gx-line";
export const creatorLine = (ctx: Ctx): Promise<HTMLElement | null> => ctx.find(BY);

let lines: HTMLElement | null = null;
/** The box for our lines, right under Roblox's. null while Roblox has not drawn its line. */
export function lineBox(): HTMLElement | null {
  const by = document.querySelector(BY);
  lines ??= h("div", { id: "rx-gx" });
  if (by && !lines.isConnected) by.after(lines);
  return lines.isConnected ? lines : null;
}
/** Takes the box away once it holds nothing. */
export const noLines = (): void => { if (!lines?.childElementCount) lines?.remove(); };
/** Lower numbers come first, whatever arrives first. */
export function addLine(ctx: Ctx, order: number, el: HTMLElement): void {
  dress(ctx, order, el);
  ctx.undo(() => { el.remove(); noLines(); });
  ctx.place(el, { at: lineBox, where: "last" });
}
/** Where "3 friends played" goes: Roblox's "Maturity" row has more room than the creator's. */
export const RATING = "#game-age-recommendation-container";
/** Behind Roblox's own words on one row of the title. It gets only what they leave free, then "…", so one that comes late moves nothing. */
export function addBeside(ctx: Ctx, order: number, el: HTMLElement, row = BY): () => Promise<void> {
  dress(ctx, order, el);
  el.classList.add("rx-gx-by");
  ctx.style(`${RATING}:has(>.rx-gx-by){display:flex}.${LINE}.rx-gx-by{flex:0 9999 auto;min-width:0;margin:0;margin-inline-start:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:inherit}`);
  ctx.undo(() => el.remove());
  const out = ctx.place(el, { at: () => document.querySelector<HTMLElement>(row) ?? document.querySelector<HTMLElement>(BY), where: "last" });
  if (row !== BY) ctx.each(row, (r) => { if (el.isConnected && el.parentElement !== r) r.append(el); }); // Roblox drew its row after the creator's
  return out;
}
function dress(ctx: Ctx, order: number, el: HTMLElement): void {
  ctx.style(`#rx-gx{display:flex;flex-direction:column;align-items:flex-start}
.${LINE}{max-width:100%;margin:2px 0 0;padding:0;border:0;background:none;font:inherit;font-weight:400;font-size:14px;line-height:20px;color:${MUTED};text-align:start;text-decoration:none}
:is(a,button).${LINE}{cursor:pointer}:is(a,button).${LINE}:hover{text-decoration:underline}.${LINE}:focus-visible{outline:2px solid ${STRONG};outline-offset:2px;border-radius:2px}
.${LINE}.rx-warn{color:${WARN}}.${LINE}.rx-bad{color:var(--rx-neg,#d64541)}`);
  el.classList.add(LINE); el.style.order = String(order);
}
