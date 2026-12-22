// What opens Roblox: the roblox-player: address Roblox's own Play button builds, and the plain roblox:// link when there is no ticket.
// Pure: also used by the MCP worker.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js 57582-57658 (address parts), 57738-57790 (locale, channel, browser id), 58648-58666 (launch info).

/** public: Roblox picks the server. server: that one server. private: by access or link code. follow: the server a user is in. */
export type JoinTarget =
  | { kind: "public"; placeId: number }
  | { kind: "server"; placeId: number; jobId: string }
  | { kind: "private"; placeId: number; accessCode?: string; linkCode?: string }
  | { kind: "follow"; userId: number };

export type LaunchInfo = {
  /** A login credential. It goes into the one address handed to the computer and nowhere else. */
  ticket: string; launchTime: number; browserTrackerId: string; joinAttemptId: string;
  robloxLocale?: string | null; gameLocale?: string | null; channel?: string | null; launchExperience?: string | null;
};

export const TICKET_URL = "https://auth.roblox.com/v1/authentication-ticket";
export const TICKET_HEADER = "rbx-authentication-ticket";
const REQUEST = { public: "RequestGame", server: "RequestGameJob", private: "RequestPrivateGame", follow: "RequestFollowUser" } as const;

/** Whole positive ids and a non-empty server or code. Anything else launches nothing. */
export function validTarget(t: unknown): t is JoinTarget {
  if (!t || typeof t !== "object") return false;
  const o = t as Record<string, unknown>;
  const id = (v: unknown) => Number.isSafeInteger(v) && (v as number) > 0, text = (v: unknown) => typeof v === "string" && v.length > 0 && v.length <= 200;
  if (o["kind"] === "follow") return id(o["userId"]);
  if (!id(o["placeId"])) return false;
  return o["kind"] === "public" || (o["kind"] === "server" && text(o["jobId"])) || (o["kind"] === "private" && (text(o["accessCode"]) || text(o["linkCode"])));
}

/** The address the player calls back to join. */
export function placeLauncherUrl(t: JoinTarget, i: Pick<LaunchInfo, "browserTrackerId" | "joinAttemptId">): string {
  const q = new URLSearchParams({ request: REQUEST[t.kind], browserTrackerId: i.browserTrackerId });
  if (t.kind === "follow") q.set("userId", String(t.userId));
  else {
    q.set("placeId", String(t.placeId));
    if (t.kind === "server") q.set("gameId", t.jobId);
    if (t.kind === "private") { if (t.accessCode) q.set("accessCode", t.accessCode); if (t.linkCode) q.set("linkCode", t.linkCode); }
    else q.set("isPlayTogetherGame", "false");
  }
  q.set("joinAttemptId", i.joinAttemptId);
  q.set("joinAttemptOrigin", "Roxtra");
  return `https://www.roblox.com/Game/PlaceLauncher.ashx?${q}`;
}

/** Parts are joined by "+", so every value is encoded: none can add a part of its own. */
export function playerUri(t: JoinTarget, i: LaunchInfo): string {
  const parts: [string, string | number | null | undefined][] = [["gameinfo", i.ticket], ["launchtime", i.launchTime], ["placelauncherurl", placeLauncherUrl(t, i)],
    ["browsertrackerid", i.browserTrackerId], ["robloxLocale", i.robloxLocale || "en_us"], ["gameLocale", i.gameLocale || "en_us"], ["channel", i.channel], ["LaunchExp", i.launchExperience]];
  return `roblox-player:1+launchmode:play+${parts.filter(([, v]) => v).map(([k, v]) => `${k}:${encodeURIComponent(String(v))}`).join("+")}`;
}

/** Without a ticket. The computer's Roblox app asks who you are by itself. */
export function fallbackUrl(t: JoinTarget): string {
  const q = new URLSearchParams();
  if (t.kind === "follow") q.set("userId", String(t.userId));
  else {
    q.set("placeId", String(t.placeId));
    if (t.kind === "server") q.set("gameInstanceId", t.jobId);
    if (t.kind === "private") { if (t.accessCode) q.set("accessCode", t.accessCode); if (t.linkCode) q.set("linkCode", t.linkCode); }
  }
  return `roblox://experiences/start?${q}`;
}

/** The ticket from the answer's headers. null: missing, or it does not look like one. */
export function ticketFrom(headers: { get(name: string): string | null } | null | undefined): string | null {
  const v = headers?.get(TICKET_HEADER)?.trim() ?? "";
  return /^[\x21-\x7e]{16,4096}$/.test(v) ? v : null;
}

/** Roblox's own browser id from its cookie, else a random one of 11 digits, as Roblox does. */
export function browserTrackerId(cookie: string): string {
  const own = /(?:^|;)\s*RBXEventTrackerV2=([^;]*)/.exec(cookie)?.[1], id = own ? new URLSearchParams(own).get("browserid") : null;
  return id && /^\d+$/.test(id) ? id : String(Math.floor(Math.random() * 9e10) + 1e10);
}
