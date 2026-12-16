// Creator dashboard: pure logic (no DOM, no network), unit-tested in test/unit/creator.test.mjs.
// Network: shared/creatorApi.ts. UI: content/creatorUi.ts (lazy module), content/creator.ts (tiny /my/account hook).

// ── Deep link (Roblox's /my/account router rewrites unknown hashes, so a query parameter is used, like ?roxtra=settings) ──
export const CREATOR_QUERY = "roxtra=creator";
export const CREATOR_URL = "https://www.roblox.com/my/account?" + CREATOR_QUERY;
/** Event the gear item sends when already on /my/account (cancelled by the listener = handled in place). */
export const CREATOR_EVENT = "roxtra:open-creator";
export const wantsCreator = (search: string) => new URLSearchParams(search).get("roxtra") === "creator";

/** Creator Hub overview page of an experience. */
export const hubUrl = (universeId: number) => `https://create.roblox.com/dashboard/creations/experiences/${universeId}/overview`;
/** Roblox game page (root place). */
export const gameUrl = (placeId: number | null) => (placeId ? `https://www.roblox.com/games/${placeId}/-` : "");

// ── Games ────────────────────────────────────────────────────────────────────
export type Game = {
  universeId: number;
  placeId: number | null;
  name: string;
  playing: number;
  visits: number;
  favorites: number;
  up: number;
  down: number;
  created: number | null; // ms epoch
  updated: number | null;
  /** false = private (develop API's isActive), null = unknown (public listing only shows public games). */
  active: boolean | null;
  icon: string | null;
};

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };
const posInt = (v: unknown): number | null => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : null; };
const time = (v: unknown): number | null => { if (typeof v !== "string") return null; const t = Date.parse(v); return Number.isFinite(t) ? t : null; };
const rows = (r: unknown): Obj[] => (isObj(r) && Array.isArray(r.data) ? (r.data as unknown[]).filter(isObj) : []);

/** A universe listing row from either develop.roblox.com/v1/{user|groups/{id}}/universes or games.roblox.com/v2/{users|groups}/{id}/games. */
export type ListRow = { id: number; name: string; placeId: number | null; active: boolean | null; created: number | null; updated: number | null; visits: number | null };
export function parseUniverseList(resp: unknown): ListRow[] {
  const out: ListRow[] = [];
  for (const r of rows(resp)) {
    const id = posInt(r.id);
    if (!id || r.isArchived === true) continue;
    const root = isObj(r.rootPlace) ? r.rootPlace.id : r.rootPlaceId;
    out.push({
      id, name: typeof r.name === "string" ? r.name : "", placeId: posInt(root),
      active: typeof r.isActive === "boolean" ? r.isActive : null,
      created: time(r.created), updated: time(r.updated),
      visits: r.placeVisits != null ? num(r.placeVisits) : null,
    });
  }
  return out;
}

/** Unique ids, first-seen order. */
export function uniqIds(list: ListRow[]): number[] {
  const seen = new Set<number>(), out: number[] = [];
  for (const r of list) if (!seen.has(r.id)) { seen.add(r.id); out.push(r.id); }
  return out;
}

export const chunk = <T>(xs: T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/** Merge the listing with games/v1/games (details), games/v1/games/votes and thumbnails into one row per universe.
 *  Details win over the listing (fresher numbers); a universe missing from details keeps the listing's name and visits. */
export function mergeGames(list: ListRow[], details: unknown[], votes: unknown[], icons: unknown[], favFallback: Map<number, number> = new Map()): Game[] {
  const det = new Map<number, Obj>(), vot = new Map<number, Obj>(), ico = new Map<number, string>();
  for (const d of details.flatMap(rows)) { const id = posInt(d.id); if (id) det.set(id, d); }
  for (const v of votes.flatMap(rows)) { const id = posInt(v.id); if (id) vot.set(id, v); }
  for (const t of icons.flatMap(rows)) {
    const id = posInt(t.targetId);
    if (id && t.state === "Completed" && typeof t.imageUrl === "string" && /^https:\/\/[a-z0-9.-]*rbxcdn\.com\//i.test(t.imageUrl)) ico.set(id, t.imageUrl);
  }
  const out: Game[] = [];
  const seen = new Set<number>();
  for (const l of list) {
    if (seen.has(l.id)) continue;
    seen.add(l.id);
    const d = det.get(l.id) ?? {}, v = vot.get(l.id) ?? {};
    out.push({
      universeId: l.id,
      placeId: posInt(d.rootPlaceId) ?? l.placeId,
      name: (typeof d.name === "string" && d.name) || l.name || `Experience ${l.id}`,
      playing: num(d.playing),
      visits: d.visits != null ? num(d.visits) : (l.visits ?? 0),
      favorites: d.favoritedCount != null ? num(d.favoritedCount) : (favFallback.get(l.id) ?? 0),
      up: num(v.upVotes), down: num(v.downVotes),
      created: time(d.created) ?? l.created, updated: time(d.updated) ?? l.updated,
      active: l.active, icon: ico.get(l.id) ?? null,
    });
  }
  return out;
}

/** Universes whose details came back without a favourite count (only those need games/v1/games/{id}/favorites/count). */
export function needFavFallback(details: unknown[], ids: number[]): number[] {
  const have = new Set<number>();
  for (const d of details.flatMap(rows)) if (d.favoritedCount != null) { const id = posInt(d.id); if (id) have.add(id); }
  return ids.filter((id) => !have.has(id));
}

/** Like share 0..1, or null with no votes. */
export function likeRatio(up: number, down: number): number | null {
  const u = num(up), d = num(down);
  return u + d > 0 ? u / (u + d) : null;
}
export const ratioText = (r: number | null) => (r == null ? "-" : `${Math.round(r * 1000) / 10}%`);

export type GameTotals = { count: number; playing: number; visits: number; favorites: number; up: number; down: number; ratio: number | null };
export function totals(games: Game[]): GameTotals {
  const t = { count: games.length, playing: 0, visits: 0, favorites: 0, up: 0, down: 0 };
  for (const g of games) { t.playing += g.playing; t.visits += g.visits; t.favorites += g.favorites; t.up += g.up; t.down += g.down; }
  return { ...t, ratio: likeRatio(t.up, t.down) };
}

export type SortKey = "name" | "playing" | "visits" | "favorites" | "ratio" | "created" | "updated";
export function sortGames(games: Game[], key: SortKey, dir: 1 | -1 = -1): Game[] {
  const val = (g: Game): number | string =>
    key === "name" ? g.name.toLowerCase() : key === "ratio" ? (likeRatio(g.up, g.down) ?? -1) : key === "created" || key === "updated" ? (g[key] ?? 0) : g[key];
  return [...games].sort((a, b) => {
    const x = val(a), y = val(b);
    const c = typeof x === "string" ? x.localeCompare(y as string) : (x as number) - (y as number);
    return c * dir || a.universeId - b.universeId;
  });
}

// ── Number formatting ────────────────────────────────────────────────────────
/** 999 -> "999", 1234 -> "1.2K", 999_999 -> "1M" (never "1000K"), 1.25e9 -> "1.3B". Negative keeps its sign. */
export function compact(n: number): string {
  if (!Number.isFinite(n)) return "0";
  if (n < 0) return "-" + compact(-n);
  if (n < 1000) return String(Math.round(n));
  const units: [number, string][] = [[1e9, "B"], [1e6, "M"], [1e3, "K"]];
  for (let i = 0; i < units.length; i++) {
    const [size, suf] = units[i];
    if (n < size) continue;
    const v = Math.round((n / size) * 10) / 10;
    if (v >= 1000 && i > 0) return `1${units[i - 1][1]}`;
    return `${Number.isInteger(v) ? v : v.toFixed(1)}${suf}`;
  }
  return String(n);
}
/** Full number with thousands separators ("1,234,567"); "0" for anything unusable. */
export const full = (n: number) => (Number.isFinite(n) ? Math.round(n).toLocaleString("en-US") : "0");
export const robux = (n: number) => `${n < 0 ? "-" : ""}R$ ${full(Math.abs(n))}`;
const pad = (n: number) => String(n).padStart(2, "0");
/** YYYY-MM-DD in local time, "" for null. */
export const day = (ms: number | null) => { if (ms == null) return ""; const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

// ── Communities ──────────────────────────────────────────────────────────────
export type GroupRef = { id: number; name: string; rank: number; owned: boolean; members: number };
/** groups.roblox.com/v1/users/{id}/groups/roles -> every community, owned ones first (then by rank, then name). */
export function parseGroups(resp: unknown, userId: number): GroupRef[] {
  const out = new Map<number, GroupRef>();
  for (const m of rows(resp)) {
    const g = isObj(m.group) ? m.group : null, role = isObj(m.role) ? m.role : null;
    const id = posInt(g?.id);
    if (!g || !id || out.has(id)) continue;
    const owner = isObj(g.owner) ? g.owner : null;
    const rank = num(role?.rank);
    out.set(id, { id, name: typeof g.name === "string" ? g.name : `Community ${id}`, rank, members: num(g.memberCount),
      owned: rank === 255 || (owner != null && Number(owner.userId ?? owner.id) === userId) });
  }
  return [...out.values()].sort((a, b) => Number(b.owned) - Number(a.owned) || b.rank - a.rank || a.name.localeCompare(b.name));
}

/** Membership (groups/v1/groups/{id}/membership) says the viewer may see this community's money. */
export function canSeeFinances(m: unknown): boolean {
  const p = isObj(m) && isObj(m.permissions) && isObj(m.permissions.groupEconomyPermissions) ? m.permissions.groupEconomyPermissions : null;
  return !!(p && (p.spendGroupFunds === true || p.viewGroupPayouts === true));
}

// ── Money ────────────────────────────────────────────────────────────────────
export type Period = "day" | "week" | "month" | "year";
export const PERIODS: [Period, string][] = [["day", "Last day"], ["week", "Last week"], ["month", "Last month"], ["year", "Last year"]];
/** transaction-totals wants Day/Week/Month/Year, revenue/summary wants day/week/month/year. */
export const timeFrame = (p: Period) => (p[0].toUpperCase() + p.slice(1)) as "Day" | "Week" | "Month" | "Year";

const REVENUE_LABELS: Record<string, string> = {
  itemSaleRobux: "Sales of goods", pendingRobux: "Pending Robux", recurringRobuxStipend: "Recurring stipend", purchasedRobux: "Purchased Robux",
  tradeSystemRobux: "Trades", groupPayoutRobux: "Community payouts", individualToGroupRobux: "Individual to community", premiumPayouts: "Engagement payouts",
  groupPremiumPayouts: "Community engagement payouts", adjustmentRobux: "Roblox adjustments", immersiveAdPayouts: "Immersive ads", subscriptionPayouts: "Subscriptions",
  subscriptionClawbacks: "Subscription clawbacks", commissionRobux: "Commissions", affiliatePayouts: "Affiliate payouts", publishingAdvanceRebates: "Publishing advance rebates",
  licensingPayments: "Licensing payments", privateServerEngagementPayouts: "Private server engagement",
};
export const humanise = (k: string) => REVENUE_LABELS[k] ?? k.replace(/(Robux|Total)$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase()).trim();

/** Revenue summary -> pending Robux and the other non-zero numeric lines (biggest first). Shape tolerant: any numeric key is shown. */
export function parseRevenue(resp: unknown): { pending: number | null; lines: { key: string; label: string; value: number }[]; total: number } {
  if (!isObj(resp)) return { pending: null, lines: [], total: 0 };
  let pending: number | null = null, total = 0;
  const lines: { key: string; label: string; value: number }[] = [];
  for (const [k, v] of Object.entries(resp)) {
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    if (k === "pendingRobux") { pending = v; continue; }
    if (v === 0) continue;
    lines.push({ key: k, label: humanise(k), value: v });
    total += v;
  }
  lines.sort((a, b) => Math.abs(b.value) - Math.abs(a.value) || a.label.localeCompare(b.label));
  return { pending, lines, total };
}

/** transaction-totals keys that are creator income (what the Developer Exchange can cash out). Bought Robux, stipends,
 *  trades and transfers are not counted. */
export const EARNED_KEYS = [
  "salesTotal", "affiliateSalesTotal", "affiliatePayoutTotal", "groupPayoutsTotal", "premiumPayoutsTotal", "groupPremiumPayoutsTotal",
  "adsRevsharePayoutsTotal", "groupAdsRevsharePayoutsTotal", "subscriptionsRevshareTotal", "groupSubscriptionsRevshareTotal",
  "publishingAdvanceRebatesTotal", "licensingPaymentTotal", "privateServerEngagementPayoutsTotal",
] as const;
export function earnedFromTotals(t: unknown): number {
  if (!isObj(t)) return 0;
  let s = 0;
  for (const k of EARNED_KEYS) { const v = t[k]; if (typeof v === "number" && Number.isFinite(v) && v > 0) s += v; }
  return s;
}

// ── CSV (same cell rules as transactions.ts: formula guard, RFC 4180 quoting) ──
export function csvCell(v: string | number | boolean | null | undefined): string {
  if (v == null) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  if (typeof v === "boolean") return v ? "true" : "false";
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const GAMES_CSV_HEADER = ["Universe ID", "Place ID", "Name", "Playing", "Visits", "Favourites", "Likes", "Dislikes", "Like ratio", "Created", "Updated", "Creator Hub"];
export function gamesCsv(games: Game[]): string {
  const body = games.map((g) => {
    const r = likeRatio(g.up, g.down);
    return [g.universeId, g.placeId, g.name, g.playing, g.visits, g.favorites, g.up, g.down, r == null ? null : Math.round(r * 10000) / 10000,
      g.created ? new Date(g.created).toISOString() : "", g.updated ? new Date(g.updated).toISOString() : "", hubUrl(g.universeId)];
  });
  return [GAMES_CSV_HEADER, ...body].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
