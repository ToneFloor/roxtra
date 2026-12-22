// roxtra_servers, the part that uses the browser's login. Restart, Luau and test sessions need a saved key: scripts/oc/ops.mjs.
import { type Obj, qs } from "../../worker/value";
import { cursor, maybeId, maybeText, oneOf, single, size, text, wordId } from "../args";
import { type Action, call, idOf, req, wrong } from "../kit";
import { AP, body, limit, look } from "./shared";

const MATCH = `${AP}/matchmaking-api/v1/matchmaking`, DUMPS = `${AP}/gameserver-datamodel-dumps/v1/crash-dumps`, KINDS = ["player-attributes", "server-attributes", "scoring-configurations"];
const managed = (p: Obj) => `${AP}/server-management/v1/universes/${idOf(p, "universeId")}/places/${idOf(p, "placeId")}`;
const page = (p: Obj) => qs({ MaxPageSize: limit(p), PageToken: cursor(p), Filter: maybeText(p, "filter", 1000, 1) });

export const servers: Record<string, Action> = {
  list_public: look((p) => {
    const vip = p.serverType === "VIP", path = p.serverType === undefined ? "servers/0" : { Public: "servers/0", Friend: "servers/1", VIP: "private-servers" }[oneOf(p, "serverType", ["Public", "Friend", "VIP"])];
    return req("GET", `https://games.roblox.com/v1/games/${idOf(p, "placeId")}/${path}${qs({ limit: p.limit === undefined ? undefined : size(p), cursor: cursor(p), excludeFullGames: !vip && p.excludeFull === true ? true : undefined })}`);
  }),
  // the jobId is required, so this can never close every server
  shutdown_one: call((p) => req("POST", `${AP}/matchmaking-api/v1/game-instances/shutdown`, { placeId: idOf(p, "placeId"), gameId: text(p, "jobId", 64), privateServerId: maybeId(p, "privateServerId") })),
  managed_list: look((p) => req("GET", `${managed(p)}/versions/${idOf(p, "placeVersion")}/game-servers${page(p)}`)),
  logs: look((p) => req("GET", p.sessionId !== undefined ? `${managed(p)}/game-servers/${wordId(p, "jobId")}/client-sessions/${wordId(p, "sessionId")}/logs${page(p)}`
    : `${managed(p)}/versions/${idOf(p, "placeVersion")}/game-servers/${wordId(p, "jobId")}/logs${page(p)}`)),
  crash_dumps: look((p) => {
    single(p, "universeId", "dumpId");
    return req("GET", p.dumpId !== undefined ? `${DUMPS}/${wordId(p, "dumpId")}`
      : DUMPS + qs({ universe_id: idOf(p, "universeId"), place_id: maybeId(p, "placeId"), start_time: maybeText(p, "startTime", 200, 1), end_time: maybeText(p, "endTime", 200, 1), limit: limit(p) }));
  }),
  matchmaking_get: look((p) => req("GET", `${MATCH}/${oneOf(p, "kind", KINDS)}/${idOf(p, "universeId")}`)),
  matchmaking_set: call((p) => {
    const one = `${MATCH}/${oneOf(p, "kind", KINDS).slice(0, -1)}`, universeId = maybeId(p, "universeId");
    if (p.remove === true) return p.body === undefined ? req("DELETE", `${one}/${wordId(p, "id")}`) : wrong("Give body or remove:true, not both.");
    return p.id !== undefined ? req("PATCH", `${one}/${wordId(p, "id")}`, body(p)) : req("POST", one, { ...body(p), ...(universeId ? { universeId } : {}) });
  }),
};
