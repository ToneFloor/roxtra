// Pure helpers for the banned-user profile page (no DOM, no network; unit-tested).

const LOCALE = "(?:/[a-z]{2}(?:-[a-z]{2})?)?"; // Roblox sometimes prefixes the path with /en or /pt-br

/** User id from a normal profile path (`/users/123/profile`), else 0. */
export function profileUserId(pathname: string): number {
  const m = new RegExp(`^${LOCALE}/users/(\\d{1,15})/profile/?$`, "i").exec(pathname);
  return m ? Number(m[1]) : 0;
}

/** User id from Roxtra's own route (`/banned-users/123/profile`), else 0. */
export function bannedPathUserId(pathname: string): number {
  const m = new RegExp(`^${LOCALE}/banned-users/(\\d{1,15})/profile/?$`, "i").exec(pathname);
  return m ? Number(m[1]) : 0;
}

export const bannedProfilePath = (uid: number) => `/banned-users/${uid}/profile`;
export const normalProfilePath = (uid: number) => `/users/${uid}/profile`;

export type VisitRecord = { uid: number; t: number };

/**
 * Roblox answers a banned user's profile with a server 302 to /request-error?code=404, so the id is only
 * known to the background worker (recorded just before the navigation). It is trusted for a short window only.
 */
export function freshVisit(rec: VisitRecord | null | undefined, now: number, maxAgeMs = 20_000): number {
  if (!rec || !Number.isFinite(rec.uid) || rec.uid <= 0) return 0;
  const age = now - rec.t;
  return age >= 0 && age <= maxAgeMs ? rec.uid : 0;
}

/** Only an explicit `true` counts: a failed/partial user object must never send anyone to the banned page. */
export const isBannedUser = (u: object | null | undefined): boolean => (u as { isBanned?: unknown } | null | undefined)?.isBanned === true;

/** "Joined Apr 22, 2015" (UTC, fixed locale so it never shifts a day or changes with the browser language). */
export function joinedLabel(iso: string | undefined | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const s = d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
  return `Joined ${s}`;
}

export function compactCount(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "0";
  if (n < 1000) return String(Math.floor(n));
  if (n < 1_000_000) return `${trim(n / 1000)}K`;
  if (n < 1_000_000_000) return `${trim(n / 1_000_000)}M`;
  return `${trim(n / 1_000_000_000)}B`;
}
const trim = (x: number) => (x >= 100 ? String(Math.floor(x)) : String(Math.floor(x * 10) / 10));

export type GameIn = { id?: number; name?: string; rootPlace?: { id?: number } | null; placeVisits?: number };
export type GameCard = { universeId: number; placeId: number; name: string; visits: number };

/** Keep only games we can link to (need a root place), most visited first. */
export function gameCards(data: GameIn[] | undefined | null): GameCard[] {
  return (data ?? [])
    .filter((g) => g && Number(g.id) > 0 && Number(g.rootPlace?.id) > 0)
    .map((g) => ({
      universeId: Number(g.id), placeId: Number(g.rootPlace!.id),
      name: (g.name ?? "").trim() || "Untitled game", visits: Math.max(0, Number(g.placeVisits) || 0),
    }))
    .sort((a, b) => b.visits - a.visits);
}
