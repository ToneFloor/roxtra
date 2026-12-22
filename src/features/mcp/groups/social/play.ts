// roxtra_play. The worker gets the ticket and builds the address; the helper on the user's computer opens it and never shows it.
import type { Fetch } from "../../worker/roblox";
import { isObj, posInt, qs, type Obj } from "../../worker/value";
import { ids, text } from "../args";
import { call, get, idOf, req, stop, str, type Tools } from "../kit";

const PRESENCE = "https://presence.roblox.com/v1/presence/users";
type Target = { kind: "public"; placeId: number } | { kind: "server"; placeId: number; jobId: string };

/** One use, one minute: a login credential. It goes into the one address and is never logged, stored or shown to the chat. */
async function ticket(f: Fetch): Promise<string> {
  const post = (token?: string) => f("https://auth.roblox.com/v1/authentication-ticket", { method: "POST", credentials: "include", cache: "no-store", body: "{}",
    headers: { "content-type": "application/json", ...(token ? { "x-csrf-token": token } : {}) }, signal: AbortSignal.timeout(10_000) });
  let r = await post();
  const token = r.status === 403 ? r.headers.get("x-csrf-token") : null;
  if (token) r = await post(token);
  const v = r.ok ? r.headers.get("rbx-authentication-ticket")?.trim() ?? "" : "";
  return /^[\x21-\x7e]{16,4096}$/.test(v) ? v : stop("no_ticket", "Roblox gave no authentication ticket (signed out, or the request was refused). Nothing was launched.");
}
/** Every value is encoded, so none can add a part of its own. */
function address(t: Target, gameinfo: string): string {
  const browser = String(Math.floor(Math.random() * 9e10) + 1e10); // 11 digits, as Roblox makes it without its cookie
  const back = "https://www.roblox.com/Game/PlaceLauncher.ashx" + qs({ request: t.kind === "server" ? "RequestGameJob" : "RequestGame", browserTrackerId: browser, placeId: t.placeId, ...(t.kind === "server" ? { gameId: t.jobId } : {}),
    isPlayTogetherGame: false, joinAttemptId: crypto.randomUUID(), joinAttemptOrigin: "Roxtra" });
  const parts = { gameinfo, launchtime: Date.now(), placelauncherurl: back, browsertrackerid: browser, robloxLocale: "en_us", gameLocale: "en_us" };
  return "roblox-player:1+launchmode:play+" + Object.entries(parts).map(([k, v]) => `${k}:${encodeURIComponent(v)}`).join("+");
}
const join = (find: (p: Obj, f: Fetch) => Target | Promise<Target>) => async (p: Obj, f: Fetch) => {
  const target = await find(p, f);
  return p.dryRun === true ? { dryRun: true, target } : { target, uri: address(target, await ticket(f)) };
};

export const play: Tools[string] = {
  presence: call((p) => req("POST", PRESENCE, { userIds: ids(p, "userIds") })),
  join_game: join((p) => ({ kind: "public", placeId: idOf(p, "placeId") })),
  join_server: join((p) => ({ kind: "server", placeId: idOf(p, "placeId"), jobId: text(p, "jobId", 200) })),
  join_user: join(async (p, f) => {
    const userId = idOf(p, "userId"), d = await get(PRESENCE, f, { method: "POST", body: { userIds: [userId] } });
    const at = isObj(d) && Array.isArray(d.userPresences) ? (d.userPresences as unknown[]).find((x): x is Obj => isObj(x) && x.userId === userId) : undefined;
    const placeId = posInt(at?.placeId) ?? posInt(at?.rootPlaceId), jobId = str(at?.gameId);
    return placeId && jobId ? { kind: "server", placeId, jobId } : stop("not_joinable", "Roblox does not show which server this user is in (offline, not in a game, or their joins are private).", at);
  }),
};
