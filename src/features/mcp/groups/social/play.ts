// roxtra_play. The worker gets the ticket and builds the address; the helper on the user's computer opens it and never shows it.
import { open } from "../../../../core/messages";
import { askTicket } from "../../../servers/public";
import type { Fetch } from "../../worker/roblox";
import { isObj, posInt, qs, type Obj } from "../../worker/value";
import { ids, text } from "../args";
import { call, get, idOf, req, stop, str, type Tools } from "../kit";

const WWW = "https://www.roblox.com/", PRESENCE = "https://presence.roblox.com/v1/presence/users";
type Target = { kind: "public"; placeId: number } | { kind: "server"; placeId: number; jobId: string };

/** One use, one minute: a login credential. It goes into the one address and is never logged, stored or shown to the chat.
 *  A Roblox page asks for it: Roblox ties a login to a key that only its pages have, and a request without its signature looks like a stolen login. */
async function ticket(): Promise<string> {
  const give = (v: string | null) => v && /^[\x21-\x7e]{16,8192}$/.test(v) ? v : stop("no_ticket", "Roblox gave no authentication ticket (signed out, or the request was refused). Nothing was launched.");
  const nobody = Symbol(), ask = (tab: number) => chrome.tabs.sendMessage(tab, { type: askTicket.name }, { frameId: 0 }).then((r) => open<string | null>(r)).catch(() => nobody); // an answer, also a no, is never asked for twice
  for (const t of await chrome.tabs.query({ url: `${WWW}*`, status: "complete", discarded: false })) {
    const v = t.id === undefined || t.incognito ? nobody : await ask(t.id);
    if (typeof v !== "symbol") return give(v);
  }
  const own = (await chrome.tabs.create({ url: `${WWW}home`, active: false })).id!;
  try {
    for (const end = Date.now() + 20_000; Date.now() < end;) {
      const v = await ask(own);
      if (typeof v !== "symbol") return give(v);
      await new Promise((go) => setTimeout(go, 250));
    }
  } finally { await chrome.tabs.remove(own).catch(() => undefined); }
  return stop("no_ticket", "No Roblox page answered in the browser. Nothing was launched. Open www.roblox.com there and try again.");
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
  return p.dryRun === true ? { dryRun: true, target } : { target, uri: address(target, await ticket()) };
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
