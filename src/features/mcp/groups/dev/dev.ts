// The developer read tools: _experiences, _games, _places, _asset, _monetization, _badges, _group_revenue, _group_transactions, _audit_log, _member_lookup, _user_lookup.
import type { Fetch } from "../../worker/roblox";
import { fail, isFail, isObj, type Obj, type Result } from "../../worker/value";
import { plain } from "../kit";
import { gameReads } from "./games";
import { peopleReads } from "./people";
export { use } from "../../worker/host";

const read = plain({ ...gameReads, ...peopleReads });
/** Roblox's bare numbers, as what the chat can do about them. */
export async function run(op: string, p: Obj, f: Fetch): Promise<Result> {
  const r = await read(op, p, f), status = isFail(r) && r.code === "http_error" && isObj(r.details) ? r.details.status : 0;
  if (!isFail(r) || op === "dev.experiences") return r; // that one answers like _universes_list
  if (status === 401 || status === 403) return fail("forbidden", `Roblox answered ${status}: the active account cannot read this (owner or a role permission is needed).`, r.details);
  return status === 429 ? fail("rate_limited", "Roblox is rate limiting this endpoint. Wait a minute, then retry with the returned cursor.", r.details) : r;
}
