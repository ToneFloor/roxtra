// The addresses that open Roblox: roblox-player: with a login ticket, as Roblox's own Play button does, and the plain roblox:// without one.

import { id } from "../../../core/lookups";

export type JoinTarget =
  | { kind: "public"; placeId: number }
  | { kind: "server"; placeId: number; jobId: string }
  | { kind: "private"; placeId: number; accessCode?: string; linkCode?: string }
  | { kind: "follow"; userId: number };
type Maybe = string | null | undefined;
export interface LaunchInfo {
  ticket: string; launchTime: number; browserTrackerId: string; joinAttemptId: string;
  robloxLocale?: Maybe; gameLocale?: Maybe; channel?: Maybe; launchExperience?: Maybe;
}

export const TICKET_URL = "https://auth.roblox.com/v1/authentication-ticket";

const MAX_TEXT = 300; // job ids and codes have under 100
const isText = (v: unknown) => typeof v === "string" && v !== "" && v.length <= MAX_TEXT;
const missing = (v: unknown) => v === undefined || v === null || v === "";

/** May this be launched? */
export function validTarget(t: unknown): t is JoinTarget {
  if (typeof t !== "object" || t === null) return false;
  const o = t as Record<string, unknown>;
  switch (o["kind"]) {
    case "public": return !!id(o["placeId"]);
    case "server": return !!id(o["placeId"]) && isText(o["jobId"]);
    case "private": {
      const codes = [o["accessCode"], o["linkCode"]].filter((c) => !missing(c)); // one bad code spoils the target: it would be sent too
      return !!id(o["placeId"]) && codes.length > 0 && codes.every(isText);
    }
    case "follow": return !!id(o["userId"]);
    default: return false;
  }
}

/** Written like a web form, without what is missing or empty. */
const query = (o: Record<string, string | number | null | undefined>): string =>
  String(new URLSearchParams(Object.entries(o).flatMap(([k, v]) => missing(v) ? [] : [[k, String(v)]])));

/** What the join address says about the target. */
function request(t: JoinTarget): Record<string, string | number | undefined> {
  switch (t.kind) {
    case "public": return { request: "RequestGame", placeId: t.placeId, isPlayTogetherGame: "false" };
    case "server": return { request: "RequestGameJob", placeId: t.placeId, gameId: t.jobId, isPlayTogetherGame: "false" };
    case "private": return { request: "RequestPrivateGame", placeId: t.placeId, accessCode: t.accessCode, linkCode: t.linkCode };
    case "follow": return { request: "RequestFollowUser", userId: t.userId };
  }
}

/** The address with the ticket. Throws for text that can't be encoded. */
export function playerUri(t: JoinTarget, i: LaunchInfo): string {
  const join = query({ ...request(t), browserTrackerId: i.browserTrackerId, joinAttemptId: i.joinAttemptId, joinAttemptOrigin: "Roxtra" });
  const parts: [string, Maybe][] = [
    ["gameinfo", i.ticket], ["launchtime", String(i.launchTime)], ["placelauncherurl", `https://www.roblox.com/Game/PlaceLauncher.ashx?${join}`], ["browsertrackerid", i.browserTrackerId],
    ["robloxLocale", i.robloxLocale || "en_us"], ["gameLocale", i.gameLocale || "en_us"], ["channel", i.channel], ["LaunchExp", i.launchExperience],
  ];
  return ["roblox-player:1", "launchmode:play", ...parts.flatMap(([k, v]) => v ? [`${k}:${encodeURIComponent(v)}`] : [])].join("+");
}

/** The address without a ticket. */
export function fallbackUrl(t: JoinTarget): string {
  const q = t.kind === "follow" ? { userId: t.userId }
    : { placeId: t.placeId, gameInstanceId: t.kind === "server" ? t.jobId : null, ...(t.kind === "private" && { accessCode: t.accessCode, linkCode: t.linkCode }) };
  return `roblox://experiences/start?${query(q)}`;
}

/** null when it does not look like a ticket: a wrong one opens Roblox with an error, the plain address still works. */
export function ticketFrom(headers: { get(name: string): string | null } | null | undefined): string | null {
  const ticket = (headers?.get("rbx-authentication-ticket") ?? "").trim(), long = ticket.length;
  return long < 20 || long > 8192 || /[^!-~]/.test(ticket) ? null : ticket;
}

/** From the text of document.cookie. Without a usable one a random number of 11 digits, as Roblox does. */
export function browserTrackerId(cookie: string): string {
  const known = [...cookie.matchAll(/(?:^|;)\s*RBXEventTrackerV2\s*=([^;]*)/g)].map((m) => new URLSearchParams(m[1]).get("browserid"));
  return known.find((v) => v && !/\D/.test(v)) ?? Array.from({ length: 11 }, (_, i) => Math.floor(i ? Math.random() * 10 : 1 + Math.random() * 9)).join("");
}
