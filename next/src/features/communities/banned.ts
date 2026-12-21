// Banned players: which visit counts, what Roblox tells about them, and the words when it tells nothing. No page, no network.
import { short } from "../../core/format";
import { utcDate } from "./format";
import { count, obj, rows, str } from "./parse";
import { isBannedUser } from "./public";

export type Visit = { readonly uid: number; readonly t: number };
/** Roblox answers a banned player's profile with a redirect to /request-error, which has no id in it. The worker saw the address just before.
 *  Only a visit of the last 20 seconds counts: an older one belongs to another error. */
export function freshVisit(v: unknown, now: number, maxAge = 20_000): number {
  const { uid, t } = obj(v);
  if (typeof uid !== "number" || !Number.isSafeInteger(uid) || uid <= 0 || typeof t !== "number") return 0;
  return now >= t && now - t <= maxAge ? uid : 0;
}

const strictId = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
export type Account = { readonly id: number; readonly name: string; readonly displayName: string; readonly about: string; readonly created: string; readonly banned: boolean };
/** users/v1/users/{id}. null when the answer is about someone else, or has no name. */
export function parseAccount(raw: unknown, id: number): Account | null {
  const u = obj(raw), name = str(u["name"]).trim();
  return u["id"] === id && name ? { id, name, displayName: str(u["displayName"]).trim() || name, about: str(u["description"]).trim(), created: str(u["created"]), banned: isBannedUser(raw) } : null;
}
export const joinedLabel = (iso: string | null | undefined): string => { const d = utcDate(iso); return d && `Joined ${d}`; };

// ── lists ──
const once = <T extends { readonly id: number }>(list: readonly T[]): T[] => { const seen = new Set<number>(); return list.filter((x) => !seen.has(x.id) && !!seen.add(x.id)); };
export type Friend = { readonly id: number; /** "": Roblox often leaves names out here. */ readonly name: string; readonly displayName: string };
export const friendRows = (raw: unknown): Friend[] => once(rows(raw).flatMap((r) => (strictId(r["id"]) ? [{ id: r["id"], name: str(r["name"]).trim(), displayName: str(r["displayName"]).trim() }] : [])));
export type Group = { readonly id: number; readonly name: string; /** "": not told. */ readonly role: string };
export const groupRows = (raw: unknown): Group[] => once(rows(raw).flatMap((r) => { const g = obj(r["group"]), id = g["id"]; return strictId(id) ? [{ id, name: str(g["name"]).trim() || `Group ${id}`, role: str(obj(r["role"])["name"]).trim() }] : []; }));
export type GameCard = { readonly universeId: number; readonly placeId: number; readonly name: string; /** null: not told. */ readonly visits: number | null };
/** Only games that can be linked to, the most visited first. */
export const gameCards = (raw: unknown): GameCard[] => rows(raw).flatMap((g) => { const id = g["id"], place = obj(g["rootPlace"])["id"]; return strictId(id) && strictId(place) ? [{ universeId: id, placeId: place, name: str(g["name"]).trim() || "Untitled game", visits: count(g["placeVisits"]) }] : []; })
  .sort((a, b) => (b.visits ?? -1) - (a.visits ?? -1));
export const visitsText = (n: number | null): string => (n == null ? "" : `${short(n)} visits`);

// ── why a list is missing ──
export type Blocked = "unavailable" | "denied" | "busy" | "error";
/** 400 and 404: Roblox does not have this for the account. 401 and 403: not for this viewer. The rest may work later. */
export const blockedKind = (status: number): Blocked => ([400, 404].includes(status) ? "unavailable" : [401, 403].includes(status) ? "denied" : status === 429 ? "busy" : "error");
/** Asking again can't help with the first two. */
export const mayRetry = (k: Blocked): boolean => k === "busy" || k === "error";
/** `what`: "friends". `total`: how many Roblox says there are, when it says so. A 0 may only mean "hidden", so it is left out. */
export function blockedText(k: Blocked, what: string, total: number | null = null): string {
  if (k === "busy") return "Roblox is limiting requests. Try again in a minute.";
  if (k === "error") return `Could not load the ${what}.`;
  if (total) return `${total.toLocaleString("en-US")} ${what}. Roblox did not share the list with you.`;
  return k === "denied" ? `Roblox did not share the ${what} of this player with you.` : `Roblox does not share ${what} for this account.`;
}

// ── People search: an exact username, or an id ──
/** What to look up for this search text. Usernames: 3 to 20 letters, digits and at most one _ inside. */
export function lookupPlan(text: string): { readonly username: string | null; readonly id: number | null } {
  const t = text.trim().replace(/^@/, ""), id = /^\d{1,15}$/.test(t) ? Number(t) : 0;
  return { username: /^(?!_)(?!.*_$)(?!.*_.*_)\w{3,20}$/.test(t) ? t : null, id: id || null };
}
export const keywordOf = (search: string): string => (new URLSearchParams(search).get("keyword") ?? "").trim().slice(0, 60);
/** The id of the account that has exactly this username, or null. */
export function accountNamed(raw: unknown, username: string): number | null {
  const hit = rows(raw).find((r) => strictId(r["id"]) && str(r["name"]).toLowerCase() === username.toLowerCase());
  return hit ? (hit["id"] as number) : null;
}
