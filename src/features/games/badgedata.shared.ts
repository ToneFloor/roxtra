// What the badge features of one game page share: the full list, and which badges the viewer has.
import { h, type Ctx } from "../../core";
import { read, viewer } from "../../core/net";
import { pages, type Pages } from "./cursor";
import { normalizeBadges, parseAwardedDates, type BadgeInfo } from "./logic/badges";
import { ownership } from "./logic/ownership";

export const BOX = ".game-badges-list";
/** Something for the right end of the list's header. One row for all of it: a lower `order` stands further left, whatever arrives first. */
export function inHeader(ctx: Ctx, el: HTMLElement, order: number): void {
  ctx.style(`${BOX}>.container-header{display:flex;flex-wrap:wrap;align-items:center;gap:8px}${BOX}>.container-header>:not(.rx-bhead){order:-1}${BOX}>.container-header>:first-child{margin-right:auto}`);
  el.classList.add("rx-bhead"); el.style.order = String(order);
  ctx.place(el, { at: `${BOX} > .container-header`, where: "last" });
}
export type BadgeList = { badges: BadgeInfo[]; raw: unknown[]; whole: boolean };

const lists = new Map<number, Promise<BadgeList>>();
/** Every badge of the game, up to 1,000. Read once; a failed read may be tried again. */
export function badgeList(ctx: Ctx, universeId: number): Promise<BadgeList> {
  let p = lists.get(universeId);
  if (!p) {
    p = pages(ctx, `https://badges.roblox.com/v1/universes/${universeId}/badges?limit=100&sortOrder=Asc`, { max: 10 }).then(({ rows, whole }: Pages) => ({ badges: normalizeBadges(rows), raw: rows, whole }));
    lists.set(universeId, p);
    p.catch(() => lists.delete(universeId));
  }
  return p;
}

let owner: number | null = null, mine = ownership();
/** Which badges the signed-in account has. Another account starts empty. */
export function ownershipOf(uid: number): typeof mine {
  if (owner !== uid) { owner = uid; mine = ownership(); }
  return mine;
}
export async function awarded(ctx: Ctx, uid: number, ids: readonly number[], fresh = false): Promise<Map<number, string>> {
  return read(ctx, `https://badges.roblox.com/v1/users/${uid}/badges/awarded-dates?badgeIds=${ids.join(",")}`, { private: true, maxAge: 300_000, retry: false, fresh, parse: (r) => {
    const dates = parseAwardedDates(r);
    if (!dates) throw new Error("Unreadable answer: no awarded dates");
    return dates;
  } });
}

// ── the list the sort is showing, for the "12 of 80" line ──
export type Shown = { ids: readonly number[]; whole: boolean } | null;
let shown: Shown = null;
const watchers = new Set<() => void>();
export const sortedList = (): Shown => shown;
export function setSorted(list: Shown): void { shown = list; for (const run of [...watchers]) run(); }
export function onSorted(ctx: Ctx, run: () => void): void { watchers.add(run); ctx.undo(() => { watchers.delete(run); }); }
