// What other areas may use of communities: addresses, the data of the hover card, the role report, kinds of income. Also loaded by the worker.
import type { Life } from "../../core/net";

type Row = Readonly<Record<string, unknown>>;
const obj = (v: unknown): Row => v && typeof v === "object" && !Array.isArray(v) ? v as Row : {};
// not from core/lookups: this file is there from the start of a page, and that one brings the request layer
const id = (v: unknown): number | null => typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null;
const count = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;
const words = (v: unknown): string => typeof v === "string" && v.trim() ? v : "";

// ── addresses ──
const under = (rest: string): RegExp => new RegExp(`^(?:/[a-z]{2}(?:-[a-z]{2})?)?/${rest}`, "i"); // Roblox may put a language in front
const PROFILE = /* @__PURE__ */ under("users/(\\d{1,15})/profile/?$"), BANNED = /* @__PURE__ */ under("banned-users/(\\d{1,15})/profile/?$");
const COMMUNITY = /* @__PURE__ */ under("(?:communities|groups)/(\\d{1,15})(?:/|$)"), CONFIGURE = /* @__PURE__ */ under("(?:communities|groups)/configure/?$");
const idIn = (where: string, kind: RegExp): number | null => id(Number(kind.exec(where)?.[1]));

/** 0: not a profile page. */
export const profileUserId = (path: string): number => idIn(path, PROFILE) ?? 0;
/** 0: not our page for banned players. */
export const bannedPathUserId = (path: string): number => idIn(path, BANNED) ?? 0;
export const bannedProfilePath = (userId: number): string => `/banned-users/${userId}/profile`;
export const isBannedUser = (user: unknown): boolean => obj(user)["isBanned"] === true;
/** The community a link leads to. Only its path counts: another page may carry a community's address in its query. */
export function groupIdOf(href: string | null | undefined): number | null {
  const at = "https://www.roblox.com";
  if (!href || !URL.canParse(href, at)) return null;
  const u = new URL(href, at);
  return /(?:^|\.)roblox\.com$/.test(u.hostname) ? idIn(u.pathname, COMMUNITY) : null;
}
export const isConfigurePath = (path: string): boolean => CONFIGURE.test(path);
export function configureId(search: string): number | null {
  const v = new URLSearchParams(search).get("id") ?? "";
  return /^\d{1,15}$/.test(v) ? id(Number(v)) : null; // Number() alone would also take 0x10 and 1e3
}

// ── the hover card ──
/** null: Roblox did not say. The texts are raw text of strangers. */
export type GroupCard = {
  readonly id: number; readonly name: string; readonly description: string;
  readonly members: number | null; readonly visits: number | null; readonly created: string | null;
  readonly verified: boolean; readonly locked: boolean; readonly publicEntry: boolean | null;
  readonly owner: { readonly id: number; readonly name: string; readonly displayName: string; readonly verified: boolean } | null;
  readonly shout: { readonly body: string; readonly poster: string; readonly updated: string } | null;
};
const shownName = (user: Row): string => words(user["displayName"]) || words(user["username"]);
function visitsOf(games: unknown): number | null {
  const list = obj(games)["data"];
  if (!Array.isArray(list)) return null;
  const known = list.map((g) => count(obj(g)["placeVisits"])).filter((n) => n !== null);
  return known.length || !list.length ? known.reduce((a, b) => a + b, 0) : null;
}
/** From Roblox's answers: the community, its games, its creation date. null: that is no community. */
export function groupModel(groupId: number, info: unknown, games?: unknown, created?: unknown): GroupCard | null {
  const g = obj(info), name = words(g["name"]), owner = obj(g["owner"]), ownerId = id(owner["userId"]), shout = obj(g["shout"]), body = words(shout["body"]).trim(), open = g["publicEntryAllowed"];
  return name ? {
    id: groupId, name, description: words(g["description"]).trim(),
    members: count(g["memberCount"]), visits: visitsOf(games), created: words(created) || null,
    verified: g["hasVerifiedBadge"] === true, locked: g["isLocked"] === true, publicEntry: typeof open === "boolean" ? open : null,
    owner: ownerId ? { id: ownerId, name: words(owner["username"]), displayName: shownName(owner), verified: owner["hasVerifiedBadge"] === true } : null,
    shout: body ? { body, poster: shownName(obj(shout["poster"])), updated: words(shout["updated"]) } : null,
  } : null;
}
export const loadGroup = (life: Life, groupId: number): Promise<GroupCard | null> => import("./hover").then((m) => m.loadGroup(life, groupId));
/** The address of the picture. Never rejects. */
export const groupIcon = (life: Life, groupId: number): Promise<string | null> => import("./hover").then((m) => m.groupIcon(life, groupId)).catch(() => null);

// ── the role report: a public format, version 1 never changes. mcp/messages.ts and scripts/agent.mjs check the same form ──
/** `permissions` null: Roblox did not show them. One that is missing is unknown, not off. */
export type SnapRole = { readonly id: number; readonly name: string; readonly rank: number; readonly permissions: Readonly<Record<string, boolean>> | null };
/** Two roles of one community as one person sees them. No data of members. `takenAt`: ISO. */
export type RoleSnapshot = {
  readonly kind: "roxtra.roleCompare"; readonly version: 1; readonly takenAt: string;
  readonly groupId: number; readonly viewerId: number; readonly from: number; readonly to: number; readonly roles: [SnapRole, SnapRole];
};

// ── the creator dashboard ──
export const CREATOR_URL = "https://www.roblox.com/my/account?roxtra=creator";
export { CREATOR_EVENT } from "./event";

// ── money ──
/** Every request of this area, so that others share its answers. */
export const communityApi = () => import("./api");
const INCOME: Readonly<Record<string, string>> = {
  itemSaleRobux: "Sales of goods", pendingRobux: "Pending Robux", recurringRobuxStipend: "Recurring stipend", purchasedRobux: "Purchased Robux", tradeSystemRobux: "Trades",
  groupPayoutRobux: "Community payouts", individualToGroupRobux: "Individual to community", premiumPayouts: "Daily engagement rewards", groupPremiumPayouts: "Community engagement rewards",
  adjustmentRobux: "Roblox adjustments", immersiveAdPayouts: "Immersive ads", subscriptionPayouts: "Subscriptions", subscriptionClawbacks: "Subscription clawbacks", commissionRobux: "Commissions",
  affiliatePayouts: "Affiliate payouts", publishingAdvanceRebates: "Publishing advance rebates", licensingPayments: "Licensing payments", privateServerEngagementPayouts: "Private server engagement",
};
/** The words for one kind of income. Roblox adds kinds: a new one gets words from its name. */
export function revenueLabel(key: string): string {
  if (Object.hasOwn(INCOME, key)) return INCOME[key]!;
  const name = key.replace(/(?:Robux|Total)$/, "").replace(/(?<=[a-z\d])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/g, " ").trim();
  return name ? name[0]!.toUpperCase() + name.slice(1) : key;
}
/** `pending` is no income yet, so it is in neither of the others. null: Roblox did not say. */
export type Revenue = { readonly pending: number | null; readonly lines: readonly { readonly key: string; readonly label: string; readonly value: number }[]; readonly total: number };
export function parseRevenue(raw: unknown): Revenue {
  const { pendingRobux: wait, ...rest } = obj(raw);
  const lines: Revenue["lines"][number][] = [];
  let total = 0;
  for (const [key, value] of Object.entries(rest)) if (typeof value === "number" && Number.isFinite(value) && value) lines.push({ key, label: revenueLabel(key), value });
  // Words first, then size: sorting keeps the order of equals, so equal amounts stay by their words.
  lines.sort((a, b) => a.label.localeCompare(b.label));
  lines.sort(({ value: a }, { value: b }) => Math.abs(b) - Math.abs(a));
  for (const { value } of lines) total += value;
  return { pending: typeof wait === "number" && Number.isFinite(wait) ? wait : null, lines, total };
}
