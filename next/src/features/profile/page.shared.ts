// Shared by everything that draws on a profile page: Roblox's markup, and the few kit parts we need.
import type { Ctx } from "../../core";
import { person } from "../../core/lookups";
import { ApiError, read } from "../../core/net";
import { enter, icon, isStill as still, pageCss, real } from "../../ui";
import { parseInsights, parsePeople, type Insights, type Person } from "./parse.shared";
export { enter, icon, pageCss, real, still };

// ── Roblox's markup. A change on their side is an edit here ──
export const CONTENT = ".profile-content", WORN = ".profile-content>.profile-currently-wearing", FRIENDS = ".profile-content>.react-friends-carousel-container";
export const MORE = ".profile-platform-container .more-btn", COUNTS = ".user-profile-header a.radius-circle", USERNAME = ".user-profile-header-info .stylistic-alts-username";
export const ABOUT_HEAD = ".foundation-web-dialog-content .group-description-dialog-body-header";
export const HEADING = "content-emphasis text-heading-small padding-none inline-block";

export const CHEVRON = "M9.5 6.5l5.5 5.5-5.5 5.5";

/** Requests two features share. The request layer sends each once. */
export const insights = (ctx: Ctx, uid: number, kind: "tc_info_boost" | "profile_info_boost"): Promise<Insights> =>
  read(ctx, "https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights", { body: { userIds: [String(uid)], rankingStrategy: kind }, maxAge: 300_000, private: true, retry: false, parse: (r) => parseInsights(r, uid) });
export const memberships = (ctx: Ctx, uid: number): Promise<unknown> =>
  read(ctx, `https://groups.roblox.com/v1/users/${uid}/groups/roles?includeLocked=true`, { maxAge: 300_000, parse: (r) => r });
/** Real names, also of banned people. An id Roblox has no real name for is missing; a failed request rejects. */
export const people = async (life: Pick<Ctx, "signal">, ids: readonly number[]): Promise<Map<number, Person>> =>
  new Map((await Promise.all([...new Set(ids)].map((n) => person(life, n)))).flatMap((p) => p ? parsePeople({ data: [p] }) : []).map((p) => [p.id, p]));
export const denied = (e: unknown): boolean => e instanceof ApiError && e.status === 403;

/** Roblox's compact date, in the viewer's language. */
export const dateText = (ms: number): string => new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
