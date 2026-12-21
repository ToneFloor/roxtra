// What other areas may import from communities. Small and typed; nothing runs on import. This file imports no other area, so it can't form a cycle.
import type { Ctx } from "../../core";
import { thumb } from "../../core/lookups";
import { read, type Life } from "../../core/net";

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const id = (v: unknown): number => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
const LOCALE = "(?:/[a-z]{2}(?:-[a-z]{2})?)?"; // Roblox may put /de or /pt-br in front

// ── profiles and banned players ──
const userIn = (path: string, folder: string) => id(new RegExp(`^${LOCALE}/${folder}/(\\d{1,15})/profile/?$`, "i").exec(path)?.[1]);
/** User id of `/users/123/profile`, else 0. */
export const profileUserId = (path: string): number => userIn(path, "users");
/** User id of ROXTRA's own page `/banned-users/123/profile`, else 0. */
export const bannedPathUserId = (path: string): number => userIn(path, "banned-users");
export const bannedProfilePath = (userId: number): string => `/banned-users/${userId}/profile`;
/** Only an explicit `true` counts: a failed or partial answer never calls anyone banned. */
export const isBannedUser = (user: unknown): boolean => obj(user)?.["isBanned"] === true;

// ── community links and the hover card (drawn by home-friends) ──
/** Community id of a link to /communities/<id>/... or /groups/<id>/..., else null. The Configure page has no id in its path. */
export const groupIdOf = (href: string | null | undefined): number | null => id(/\/(?:communities|groups)\/(\d+)(?:[/?#]|$)/.exec(href ?? "")?.[1]) || null;

/** null in a field: Roblox did not say. Show it as unknown, never as 0. */
export type GroupCard = {
  readonly id: number; readonly name: string; readonly description: string; readonly members: number | null;
  readonly verified: boolean; readonly locked: boolean; readonly publicEntry: boolean | null;
  readonly owner: { readonly id: number; readonly name: string; readonly displayName: string; readonly verified: boolean } | null;
  readonly shout: { readonly body: string; readonly poster: string; readonly updated: string } | null;
  /** The first 100 public games added up. */ readonly visits: number | null; readonly created: string | null;
};
/** groups/v1/groups/{id}, the games list (visits) and groups/v2 (creation date) in one card. The last two may be missing. */
export function groupModel(groupId: number, info: unknown, games?: unknown, v2?: unknown): GroupCard | null {
  const g = obj(info);
  if (!g || !str(g["name"])) return null;
  const o = obj(g["owner"]), shout = obj(g["shout"]), poster = obj(shout?.["poster"]), ownerId = num(o?.["userId"]);
  const list = obj(games)?.["data"], rows = obj(v2)?.["data"];
  const row = Array.isArray(rows) ? obj(rows.find((r) => obj(r)?.["id"] === groupId) ?? rows[0]) : null;
  return {
    id: groupId, name: str(g["name"]), description: str(g["description"]).trim(), members: num(g["memberCount"]), verified: g["hasVerifiedBadge"] === true,
    locked: g["isLocked"] === true, publicEntry: typeof g["publicEntryAllowed"] === "boolean" ? g["publicEntryAllowed"] : null,
    owner: o && ownerId ? { id: ownerId, name: str(o["username"]), displayName: str(o["displayName"]) || str(o["username"]), verified: o["hasVerifiedBadge"] === true } : null,
    shout: shout && str(shout["body"]).trim() ? { body: str(shout["body"]).trim(), poster: str(poster?.["displayName"]) || str(poster?.["username"]), updated: str(shout["updated"]) } : null,
    visits: Array.isArray(list) ? list.reduce<number>((n, x) => n + (num(obj(x)?.["placeVisits"]) ?? 0), 0) : null,
    created: str(row?.["created"]) || null,
  };
}

/** Everything a card shows, in three public requests. null: Roblox's main answer can't be used. Rejects with ApiError when that request fails. */
export async function loadGroup(life: Life, groupId: number): Promise<GroupCard | null> {
  const ask = (url: string) => read(life, url, { keep: true, parse: (raw) => raw }), extra = (url: string) => ask(url).catch(() => undefined); // visits and date may be missing
  const [info, games, v2] = await Promise.all([ask(`https://groups.roblox.com/v1/groups/${groupId}`), extra(`https://games.roblox.com/v2/groups/${groupId}/games?accessFilter=2&limit=100&sortOrder=Desc`), extra(`https://groups.roblox.com/v2/groups?groupIds=${groupId}`)]);
  return groupModel(groupId, info, games, v2);
}
/** The community's picture on Roblox's image host, or null. */
export const groupIcon = (life: Life, groupId: number): Promise<string | null> => thumb(life, "groups/icons", groupId).catch(() => null);

// ── Configure page and the role report (read by mcp and scripts/agent.mjs) ──
/** `/communities/configure`, with or without a language in front. */
export const isConfigurePath = (path: string): boolean => new RegExp(`^${LOCALE}/(?:groups|communities)/configure/?$`, "i").test(path);
/** Community id of the Configure page's `?id=`, else null. */
export const configureId = (search: string): number | null => id(new URLSearchParams(search).get("id")) || null;
export type SnapRole = { readonly id: number; readonly name: string; readonly rank: number; /** null: Roblox did not show them. A missing key is unknown, never "off". */ readonly permissions: Readonly<Record<string, boolean>> | null };
/** A public format: version 1 may not change. No member data in it. */
export type RoleSnapshot = { readonly kind: "roxtra.roleCompare"; readonly version: 1; readonly takenAt: string; readonly groupId: number; readonly viewerId: number; readonly from: number; readonly to: number; readonly roles: [SnapRole, SnapRole] };

// ── creator dashboard (the gear menu opens it) ──
export const CREATOR_URL = "https://www.roblox.com/my/account?roxtra=creator";
/** On /my/account: dispatch it on `window`, cancelable. Cancelled means the dashboard opened in place; else go to CREATOR_URL. */
export const CREATOR_EVENT = "roxtra:open-creator";

// ── community money ──
const REVENUE: Readonly<Record<string, string>> = {
  itemSaleRobux: "Sales of goods", pendingRobux: "Pending Robux", recurringRobuxStipend: "Recurring stipend", purchasedRobux: "Purchased Robux",
  tradeSystemRobux: "Trades", groupPayoutRobux: "Community payouts", individualToGroupRobux: "Individual to community", premiumPayouts: "Engagement payouts",
  groupPremiumPayouts: "Community engagement payouts", adjustmentRobux: "Roblox adjustments", immersiveAdPayouts: "Immersive ads", subscriptionPayouts: "Subscriptions",
  subscriptionClawbacks: "Subscription clawbacks", commissionRobux: "Commissions", affiliatePayouts: "Affiliate payouts", publishingAdvanceRebates: "Publishing advance rebates",
  licensingPayments: "Licensing payments", privateServerEngagementPayouts: "Private server engagement",
};
export const revenueLabel = (key: string): string =>
  REVENUE[key] ?? key.replace(/(Robux|Total)$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase()).trim();
export type Revenue = { readonly pending: number | null; /** Biggest first, zeros left out. */ readonly lines: readonly { readonly key: string; readonly label: string; readonly value: number }[]; readonly total: number };
/** A revenue summary (or transaction totals): every number Roblox sends is a line, "pendingRobux" stands apart. */
export function parseRevenue(raw: unknown): Revenue {
  const r = obj(raw) ?? {};
  const lines = Object.entries(r).flatMap(([key, v]) => { const value = num(v); return key === "pendingRobux" || !value ? [] : [{ key, label: revenueLabel(key), value }]; });
  lines.sort((a, b) => Math.abs(b.value) - Math.abs(a.value) || a.label.localeCompare(b.label));
  return { pending: num(r["pendingRobux"]), lines, total: lines.reduce((n, l) => n + l.value, 0) };
}
