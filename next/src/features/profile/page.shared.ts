// Shared by everything that draws on a profile page: Roblox's markup, and the few kit parts we need.
import type { Ctx } from "../../core";
import { ApiError, read, type Life } from "../../core/net";
import { enter, exit, icon, isStill as still, pageCss, real } from "../../ui";
import { parseInsights, type Insights } from "./parse.shared";
export { enter, exit, icon, pageCss, real, still };

// ── Roblox's markup. A change on their side is an edit here ──
export const CONTENT = ".profile-content", WORN = ".profile-content>.profile-currently-wearing", FRIENDS = ".profile-content>.react-friends-carousel-container";
export const MORE = ".profile-platform-container .more-btn", COUNTS = ".user-profile-header a.radius-circle", USERNAME = ".user-profile-header-info .stylistic-alts-username";
export const ABOUT_HEAD = ".foundation-web-dialog-content .group-description-dialog-body-header";
export const HEADING = "content-emphasis text-heading-small padding-none inline-block";

export const CHEVRON = "M9.5 6.5l5.5 5.5-5.5 5.5";

/** Requests two features share. The request layer sends each once. */
type Kind = "tc_info_boost" | "profile_info_boost";
export const manyInsights = (life: Life, uids: readonly number[], kind: Kind): Promise<Map<number, Insights>> =>
  read(life, "https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights", { body: { userIds: uids.map(String), rankingStrategy: kind }, maxAge: 300_000, private: true, retry: false, parse: (r) => new Map(uids.map((u) => [u, parseInsights(r, u)])) });
export const insights = async (life: Life, uid: number, kind: Kind): Promise<Insights> => (await manyInsights(life, [uid], kind)).get(uid)!;
/** One person's public details: join date and About text. */
export const account = (life: Life, uid: number): Promise<unknown> => read(life, `https://users.roblox.com/v1/users/${uid}`, { maxAge: 300_000, retry: false, parse: (r) => r });
export const memberships = (ctx: Ctx, uid: number): Promise<unknown> =>
  read(ctx, `https://groups.roblox.com/v1/users/${uid}/groups/roles?includeLocked=true`, { maxAge: 300_000, parse: (r) => r });
export const denied = (e: unknown): boolean => e instanceof ApiError && e.status === 403;

/** Roblox's compact date, in the viewer's language. */
export const dateText = (ms: number): string => new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

// Roblox's own classes for the pills in the row with the friend counts
export const PILL = "relative flex justify-center items-center radius-circle stroke-none padding-left-medium padding-right-medium height-800 text-label-medium bg-shift-300 content-action-utility";
export const PILLS = `.flex-nowrap:has(>.rx-stat){flex-wrap:wrap}.user-profile-header .rx-stat{color:var(--rx-text-strong);opacity:1;gap:4px;border:0;text-decoration:none}.user-profile-header .rx-stat>svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.user-profile-header :is(a,button).rx-stat{cursor:pointer;transition:background-color var(--rx-dur-1) var(--rx-ease)}.user-profile-header :is(a,button).rx-stat:hover{background:var(--rx-press)}.rx-stat:focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px}`;
/** Puts `el` in that row as a pill. `order`: its place among ours, whichever came first. */
export async function pill(ctx: Ctx, el: HTMLElement, order: number): Promise<void> {
  if (!await ctx.find(COUNTS)) return;
  pageCss(PILLS);
  el.className = `${PILL} rx-stat`; el.style.order = String(order);
  ctx.place(el, { at: () => document.querySelector(COUNTS)?.parentElement ?? null, where: "last" });
  void enter(el);
}
