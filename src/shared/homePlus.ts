// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:112157-112182 (Friends Presence Order default "studio,game,online,offline", HomePinnedFriendsRow, HomeFriendsScrollbarOnly), 112093-112131 (HomeLayout normal/wide/wider/fill), 148363-148392 + 210694 (Quick Edit: roblox-studio EditPlace launch)
// Pure helpers for content/homePlus.ts (Home extras that load as a lazy module). No DOM, no chrome.*.
// "Games you develop" (normalizeDevGames, compact) is ROXTRA's own 2026-12-15 code (removed 2026-12-16, restored here).
import type { Kind } from "./home";

// ── Games you develop ────────────────────────────────────────────────────────
export type DevGame = { universeId: number; placeId: number; name: string; visits: number; updated: string };
const posInt = (v: unknown): number => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0; };
const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** `games.roblox.com/v2/users/{id}/games` rows -> clean list (newest update first; bad rows and duplicate ids dropped). */
export function normalizeDevGames(rows: unknown): DevGame[] {
  const seen = new Set<number>(), out: DevGame[] = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const universeId = posInt(r?.id);
    const name = str(r?.name).trim();
    if (!universeId || !name || seen.has(universeId)) continue;
    seen.add(universeId);
    out.push({ universeId, placeId: posInt(r?.rootPlace?.id), name, visits: Math.max(0, Number(r?.placeVisits) || 0), updated: str(r?.updated) });
  }
  return out.sort((a, b) => (Date.parse(b.updated) || 0) - (Date.parse(a.updated) || 0) || a.universeId - b.universeId);
}

export function compact(n: number): string {
  if (n < 1000) return String(Math.floor(n));
  for (const [u, s] of [[1e9, "B"], [1e6, "M"], [1e3, "K"]] as const) if (n >= u) { const v = Math.floor((n / u) * 10) / 10; return `${v % 1 === 0 ? v.toFixed(0) : v.toFixed(1)}${s}`; }
  return String(n);
}

/** RoGold Quick Edit: Roblox Studio's own protocol link that opens a place for editing (the browser asks before it starts Studio). */
export function studioUrl(placeId: number, universeId?: number): string | null {
  const p = posInt(placeId), u = posInt(universeId);
  if (!p) return null;
  return `roblox-studio:1+launchmode:edit+task:EditPlace+placeId:${p}` + (u ? `+universeId:${u}` : "");
}

// ── Friends order ────────────────────────────────────────────────────────────
/** The select's values (RoGold drags these four statuses into an order; ROXTRA offers the useful orders as a list). "" = Roblox's order. */
export const FRIEND_ORDERS = ["studio,game,online,offline", "game,studio,online,offline", "game,online,studio,offline", "online,game,studio,offline"];
const KIND_NAME: Record<Kind, string> = { studio: "studio", ingame: "game", online: "online", offline: "offline" };

/** Rank 1..4 of a presence kind under `order` (comma list of studio/game/online/offline); 5 = unknown (no presence yet). 0 = leave Roblox's order. */
export function friendRank(order: unknown, kind: Kind | undefined): number {
  if (typeof order !== "string" || !FRIEND_ORDERS.includes(order)) return 0;
  if (!kind) return 5;
  const i = order.split(",").indexOf(KIND_NAME[kind]);
  return i < 0 ? 5 : i + 1;
}

// ── Home width ───────────────────────────────────────────────────────────────
/** Max width of Roblox's `.content` column on Home (Roblox: 1338 px, less on narrower windows). null = Roblox's own. */
export function homeWidth(v: unknown): string | null {
  return v === "wide" ? "1600px" : v === "wider" ? "1920px" : v === "fill" ? "none" : null;
}

/** The wheel over the friends row should go to the page (not sideways) when it is mostly vertical. */
export const wheelIsVertical = (dx: number, dy: number): boolean => Math.abs(dy) > Math.abs(dx);
