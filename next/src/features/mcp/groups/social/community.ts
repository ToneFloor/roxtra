// roxtra_group_settings. A new community and a new name cost Robux: both go through the payment record.
import { host } from "../../worker/host";
import type { Fetch } from "../../worker/roblox";
import { byStatus, priceGuard, priorSpend, shared, type Spend, spend } from "../../worker/spend";
import { isObj, type Obj, posInt, qs } from "../../worker/value";
import { given, maybeFlag, maybeText, oneOf, some, text, whole } from "../args";
import { check, call, get, idOf, me, must, type Req, req, stop, transmit, twoStep, type Tools, unsent, wrong } from "../kit";

const GR = "https://groups.roblox.com/v1", at = (p: Obj): string => `${GR}/groups/${idOf(p, "groupId")}`;
const rows = (d: unknown): Obj[] => isObj(d) && Array.isArray(d.data) ? (d.data as unknown[]).filter(isObj) : [];
/** What it costs right now, from Roblox's own configuration. */
async function cost(part: "groupConfiguration" | "groupNameChangeConfiguration", f: Fetch): Promise<unknown> { const d = await get(`${GR}/groups/configuration/metadata`, f), c = isObj(d) ? d[part] : null; return isObj(c) ? c.cost : null; }
/** After the price guard. An answer that is not JSON proves nothing. */
async function pay(s: Spend, r: Req, p: Obj, f: Fetch): Promise<unknown> {
  if (p.dryRun === true) return unsent(r, { quote: s.quote });
  const code = twoStep(p), x = await spend(s, p, () => transmit(r, f, code), (a) => a.ok && !isObj(a.data) ? "unknown" : byStatus(a));
  return x.ok ? x.r.data : x;
}
/** The chat names the community it means. Another name changes nothing. */
async function sameName(p: Obj, f: Fetch): Promise<void> {
  const want = text(p, "expectedGroupName", 100), d = await get(at(p), f), live = isObj(d) ? d.name : undefined;
  if (live !== want) stop("target_mismatch", `Community ${p.groupId as number} is named ${JSON.stringify(live)}, not ${JSON.stringify(want)}. Nothing was changed.`);
}
const image = async (p: Obj): Promise<[Blob, string]> => { const x = must(await host().takeFile(p.file)); return [x.blob, x.name]; };
const link = (p: Obj): Obj => ({ type: oneOf(p, "linkType", ["Facebook", "Twitter", "YouTube", "Twitch", "GooglePlus", "Discord", "RobloxGroup", "Amazon", "Guilded"]), url: text(p, "url", 500), title: text(p, "title", 100) });

export const settings: Tools[string] = {
  pending: call(() => req("GET", `${GR}/user/groups/pending`)),
  primary_set: call((p) => req("POST", `${GR}/user/groups/primary`, { groupId: idOf(p, "groupId") })),
  primary_clear: call(() => req("DELETE", `${GR}/user/groups/primary`)),
  shout: call((p) => req("PATCH", `${at(p)}/status`, { message: text(p, "message", 255, 0) })),
  settings_get: call((p) => req("GET", `${at(p)}/settings`)),
  settings_set: call((p) => req("PATCH", `${at(p)}/settings`, some({
    ...given(p, ["isApprovalRequired", "areEnemiesAllowed", "areGroupFundsVisible", "areGroupGamesVisible", "isMemberListVisibleToPublic"], (k) => maybeFlag(p, k)),
    ...given(p, ["verificationLevel", "accountTenureRequirement", "slowmode"], (k) => whole(p, k)),
  }, "Give at least one setting."))),
  description: call((p) => req("PATCH", `${at(p)}/description`, { description: text(p, "description", 1000, 0) })),

  async create_group(p, f) {
    const Files = await image(p), name = text(p, "name", 50), description = maybeText(p, "description", 1000) ?? "", uid = await me(f); // the file first: a refused call must not keep its place
    // one open try per person, whatever its name: a second community would cost again
    const s: Spend = { uid, since: Date.now(), kind: "group.create", target: "new", ids: { name }, check: "the communities you own (roxtra_user_groups) and your Robux transactions (roxtra_wallet)." };
    const prior = await priorSpend(s, p, async (job) => {
      const own = rows(await get(`${GR}/users/${uid}/groups/roles`, f)).find((x) => isObj(x.group) && x.group.name === job.ids?.name && isObj(x.role) && x.role.rank === 255), groupId = own ? posInt((own.group as Obj).id) : null;
      if (!groupId) return null;
      const [g] = rows(await get(`https://groups.roblox.com/v2/groups${qs({ groupIds: groupId })}`, f));
      return g && Date.parse(String(g.created)) >= job.at - 60_000 ? { groupId, name: job.ids?.name } : null; // a minute between two clocks
    });
    if (prior) return prior;
    const price = await cost("groupConfiguration", f); check(priceGuard(price, p.expectedPrice, "community creation cost", p.dryRun));
    return pay({ ...s, quote: { cost: price } }, { method: "POST", url: `${GR}/groups/create`, form: { name, description, publicGroup: String(p.publicGroup !== false), buildersClubMembersOnly: "false", Files } }, p, f);
  },
  async rename(p, f) {
    const url = at(p), name = text(p, "name", 50);
    await me(f); // signed in?
    const s = await shared({ since: Date.now(), kind: "group.rename", target: String(p.groupId), ids: { name }, check: "the community's name (roxtra_group_info) and your Robux transactions (roxtra_wallet)." });
    const prior = await priorSpend(s, p, async (job) => { const d = await get(url, f); return isObj(d) && typeof d.name === "string" && d.name === job.ids?.name ? { groupId: p.groupId, name: d.name } : null; });
    if (prior) return prior;
    const price = await cost("groupNameChangeConfiguration", f); check(priceGuard(price, p.expectedPrice, "name change cost", p.dryRun));
    return pay({ ...s, quote: { cost: price } }, req("PATCH", `${url}/name`, { name }), p, f);
  },
  icon: call(async (p) => { const Files = await image(p); return { method: "PATCH", url: `${GR}/groups/icon${qs({ groupId: idOf(p, "groupId") })}`, form: { Files } }; }),
  social_links: call((p) => req("GET", `${at(p)}/social-links`)),
  social_link_add: call((p) => req("POST", `${at(p)}/social-links`, link(p))),
  social_link_update: call((p) => req("PATCH", `${at(p)}/social-links/${idOf(p, "linkId")}`, link(p))),
  social_link_delete: call((p) => req("DELETE", `${at(p)}/social-links/${idOf(p, "linkId")}`)),
  notification_pref: call((p) => req("PATCH", `${at(p)}/notification-preference`, { notificationsEnabled: maybeFlag(p, "enabled") ?? wrong("enabled is required."), type: p.notificationType === undefined ? 0 : oneOf(p, "notificationType", [0, 1, 2, 3, 4]) })),
  delete_role: call((p) => req("DELETE", `${at(p)}/rolesets/${idOf(p, "roleId")}`)),

  change_owner: call(async (p, f) => {
    const userId = idOf(p, "userId"), url = at(p);
    if (p.expectedNewOwnerId !== userId) stop("target_mismatch", "expectedNewOwnerId must equal userId. Nothing was changed.");
    await sameName(p, f);
    if (!rows(await get(`${GR}/users/${userId}/groups/roles`, f)).some((x) => isObj(x.group) && x.group.id === p.groupId)) stop("target_mismatch", `User ${userId} is not a member of community ${p.groupId as number}. Nothing was changed.`);
    return req("POST", `${url}/change-owner`, { userId });
  }),
  deactivate: call(async (p, f) => { await sameName(p, f); return req("POST", `${at(p)}/deactivate`); }),
  claim: call(async (p, f) => { await sameName(p, f); return req("POST", `${at(p)}/claim-ownership`); }),
};
