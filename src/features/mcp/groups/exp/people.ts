// roxtra_collaborators and roxtra_ownership_transfer: who may work on a game, and who owns it.
import type { Fetch } from "../../worker/roblox";
import { isFail, isObj, type Obj, posInt, qs } from "../../worker/value";
import { cursor, ids, oneOf, single } from "../args";
import { get, idOf, type Req, req, sent, stop, type Tools, wrong } from "../kit";
import { AP, DV, flag, limit, lookup, read, write } from "./plan";

type Grant = { Action: string; SubjectType: string; SubjectId: number };
const word = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z]{1,40}$/.test(v);
const key = (g: Grant): string => `${g.Action}:${g.SubjectType}:${g.SubjectId}`, who = (g: Grant): string => `${g.SubjectType}:${g.SubjectId}`;
const grantsAt = (p: Obj): string => `${DV}/v2/universes/${idOf(p, "universeId")}/permissions`;
function wanted(p: Obj): Grant[] {
  const v = p.permissions;
  if (!Array.isArray(v) || !v.length || v.length > 100) return wrong("permissions must be a list of 1-100 {action, subjectType, subjectId}.");
  return v.map((x: unknown) => isObj(x) && word(x.action) && word(x.subjectType) && posInt(x.subjectId) ? { Action: x.action, SubjectType: x.subjectType, SubjectId: x.subjectId as number }
    : wrong('Each permission is {action, subjectType, subjectId}, such as {"action":"Edit","subjectType":"User","subjectId":1}.'));
}
/** What is granted now. Roblox writes the names in two ways. A row we cannot read stops everything: it would look like a missing grant. */
async function current(url: string, f: Fetch): Promise<Grant[]> {
  const d = await get(url, f), rows = isObj(d) && Array.isArray(d.data) ? d.data as unknown[] : stop("bad_response", "Could not read who has access now.");
  return rows.map((x) => {
    const g = isObj(x) ? { Action: x.action ?? x.Action, SubjectType: x.subjectType ?? x.SubjectType, SubjectId: Number(x.subjectId ?? x.SubjectId) } : null;
    return g && typeof g.Action === "string" && typeof g.SubjectType === "string" && posInt(g.SubjectId) ? g as Grant : stop("bad_response", "Could not read who has access now.");
  });
}
/** Roblox may accept a change and keep the old grants, so look again. A look that fails does not make the change fail. */
const recheck = (url: string, want: Grant[], present: boolean) => async (f: Fetch): Promise<Obj> => {
  const now = await current(url, f).catch(() => null); if (!now) return { done: true, note: "Roblox accepted it, but the access list could not be read again. Check it with list." };
  const have = new Set(now.map(key)), off = want.map(key).filter((k) => have.has(k) !== present);
  return { done: true, ...(off.length ? { [present ? "missing" : "stillGranted"]: off, note: present ? "Roblox did not keep these grants." : "These remain (a role or group may grant them). Check community roles." } : {}) };
};
const team = (p: Obj, path = ""): string => `${DV}/v1/universes/${idOf(p, "universeId")}/teamcreate${path}`, testers = (p: Obj, path = ""): string => `${DV}/v1/universes/${idOf(p, "universeId")}/configuration/playtesters${path}`;

export const collaborators: Tools[string] = {
  list: read(grantsAt),
  grant: write((p) => { const url = grantsAt(p), g = wanted(p); return { ...req("POST", url, g), after: recheck(url, g, true) }; }),
  revoke: write((p) => { const url = grantsAt(p), g = wanted(p); return { ...req("DELETE", url, g), after: recheck(url, g, false) }; }),
  /** The people and groups in the list end with exactly these rights. Everybody else keeps theirs. */
  async change(p, f) {
    const url = grantsAt(p), want = wanted(p), subjects = new Set(want.map(who)), have = (await current(url, f)).filter((g) => subjects.has(who(g)));
    const add = want.filter((g) => !have.some((h) => key(h) === key(g))), remove = have.filter((g) => !want.some((w) => key(w) === key(g)));
    if (p.dryRun === true) return { dryRun: true, add: req("POST", url, add), remove: req("DELETE", url, remove) };
    for (const [step, r] of [["add", req("POST", url, add)], ["remove", req("DELETE", url, remove)]] as const) {
      if (!(r.body as Grant[]).length) continue;
      try { await sent(r, p, f); } catch (e) { throw isFail(e) ? { ...e, details: { ...(isObj(e.details) ? e.details : {}), step } } : e; }
    }
    const now = new Set((await current(url, f)).map(key));
    return { added: add.map(key), removed: remove.map(key), ...(want.some((g) => !now.has(key(g))) || remove.some((g) => now.has(key(g))) ? { mismatch: true, now: [...now] } : {}) };
  },
  teamcreate_get: read((p) => team(p)),
  teamcreate_set: write((p) => req("PATCH", team(p), { isEnabled: flag(p, "enabled") })),
  teamcreate_members: read((p) => `${DV}/v1/places/${idOf(p, "placeId")}/teamcreate/active_session/members${qs({ limit: limit(p), cursor: cursor(p) })}`),
  teamcreate_remove: write((p) => req("DELETE", team(p, "/memberships"), { userId: idOf(p, "userId") })),
  playtesters: read((p) => testers(p)),
  playtesters_check: lookup((p) => req("POST", testers(p, "/eligibility"), { playtesters: ids(p, "userIds") })),
  playtesters_add: write((p) => req("POST", testers(p), { playtesters: ids(p, "userIds") })),
  playtesters_remove: write((p) => req("DELETE", testers(p), { playtesters: ids(p, "userIds") })),
};

const OT = `${AP}/ownership-transfer/v1`;
const resource = (p: Obj): Obj => { single(p, "universeId", "groupId"); return { resource: p.groupId !== undefined ? { resourceType: "Group", resourceId: idOf(p, "groupId") } : { resourceType: "Universe", resourceId: idOf(p, "universeId") } }; };
const owner = (p: Obj, side: "current" | "target"): Obj => ({ creatorType: oneOf(p, `${side}CreatorType`, ["User", "Group"]), creatorId: idOf(p, `${side}CreatorId`) });
const about = (path: string) => (p: Obj): Req => req("POST", `${OT}/transfers/${path}`, resource(p));
/** From Creator Hub's own code. No transfer was ever sent live. */
export const transfer: Tools[string] = {
  eligibility: read((p) => `${OT}/transfers/resource/group/${idOf(p, "groupId")}/eligibility`),
  universe_eligibility: read((p) => `${OT}/transfers/resource/universe/${idOf(p, "universeId")}/eligibility`),
  groups: read(() => `${OT}/users/permissibleGroups`),
  latest: lookup(about("resource")), invalid_targets: lookup(about("invalidTargets")),
  start: write((p) => req("POST", `${OT}/transfers`, { currentCreator: owner(p, "current"), targetCreator: owner(p, "target"), ...resource(p) })),
  accept: write(about("accept")), acknowledge: write(about("acknowledge")), cancel: write(about("cancel")), reject: write(about("reject")),
};
