// The dry run of the older tools (community, raw request, key revoke, account switch, batch): what would change, from the values of now.
// Reads only. A value that cannot be read is named "unknown", never left out. Text is shown whole.
import { stepOp, GROUP_READS } from "../../worker/calls";
import { type Fetch, request, requestError } from "../../worker/roblox";
import { isObj, type Obj, pool, posInt, type Result } from "../../worker/value";
import { run } from "./community";
import { roleCost } from "./role";
export { use } from "../../worker/host";

export type Change = { field: string; from: unknown; to: unknown };
export type Preview = { title: string; target: string; changes: Change[]; request?: string; notes: string[]; undo: string };
type Pick = { id?: string; userId?: number; name?: string };
export type PreviewContext = { resolveAccount?: (pick: Pick) => Promise<unknown> };

const G = "https://groups.roblox.com/v1";
const UNDO: Record<string, string> = {
  "group.join": "Leave the community on Roblox.",
  "group.acceptJoin": "Exile the accepted users (roxtra_group_exile) to undo.",
  "group.createRole": "Delete the role on the community's Configure page. Robux spent are not refunded.",
  "group.updateRole": "Run roxtra_group_update_role again with the 'from' values.",
  "group.setRolePermissions": "Run roxtra_group_set_role_permissions with the 'from' values.",
  "group.setMemberRole": "Set the members back to their 'from' role with roxtra_group_set_member_role.",
  "group.exile": "Cannot be undone here: the user has to join again.",
  "apikeys.revoke": "Permanent: create a new key and update anything that used this one.",
  "roblox.fetch": "Depends on the endpoint. Check it on Roblox.",
  "accounts.switch": "Switch back with roxtra_account_switch.",
  batch: "See each step.",
};
const text = (v: unknown) => v === undefined ? "(none)" : typeof v === "string" ? v : JSON.stringify(v, null, 1);
const str = (v: unknown) => typeof v === "string" ? v : "";
/** The answer's data, or null when it could not be read. */
const look = async (url: string, f: Fetch): Promise<Obj | null> => { const r = await request(url, {}, f).catch(() => null); return r?.ok && isObj(r.data) ? r.data : null; };
const rows = (v: unknown): Obj[] => Array.isArray(v) ? v.filter(isObj) : [];
const roleOf = async (group: number, role: number, f: Fetch): Promise<Obj | null> => rows((await look(`${G}/groups/${group}/roles`, f))?.roles).find((r) => r.id === role) ?? null;
const roleText = (r: Obj | null, id: number) => r ? `${str(r.name)} (rank ${r.rank}, id ${id})` : `role ${id}`;
async function memberRole(group: number, user: number, f: Fetch): Promise<string> {
  const d = await look(`${G}/users/${user}/groups/roles`, f);
  if (!d || !Array.isArray(d.data)) return "unknown";
  const mine = rows(d.data).find((x) => isObj(x.group) && x.group.id === group);
  return isObj(mine?.role) ? `${str(mine.role.name)} (rank ${mine.role.rank})` : "not a member";
}
const leaves = (v: unknown, out: Obj = {}): Obj => { if (isObj(v)) for (const [k, x] of Object.entries(v)) if (typeof x === "boolean") out[k.slice(k.lastIndexOf(".") + 1)] = x; else leaves(x, out); return out; };

/** What a $ref would be right now, or why that is not known. */
function refNow(ref: unknown, done: readonly (Result | undefined)[]): { value: unknown } | string {
  const m = /^steps\.(\d+)\.data((?:\.\w+)*)$/.exec(String(ref)); if (!m) return "invalid reference";
  const r = done[Number(m[1])];
  if (!r) return `step ${m[1]} is a write or did not run in the preview: known only at run time`;
  if (!r.ok) return `step ${m[1]} failed in the preview: ${r.error}`;
  let at: unknown = r.data;
  for (const k of m[2]!.split(".").filter(Boolean)) { if (!at || typeof at !== "object" || !Object.hasOwn(at, k)) return "missing in the preview result"; at = (at as Obj)[k]; }
  return { value: at };
}
/** Every step with its references filled in. Its own reads run now (at most 10) so the ids shown are real ones. */
async function batch(steps: readonly unknown[], f: Fetch, notes: string[]): Promise<Change[]> {
  const done: (Result | undefined)[] = [], out: Change[] = [];
  let reads = 0, open = 0;
  for (const [i, s] of steps.entries()) {
    const field = `step ${i}`;
    if (!isObj(s)) { out.push({ field, from: null, to: `invalid step: ${text(s)}` }); done.push(undefined); continue; }
    const op = stepOp(s) ?? String(s.op ?? s.tool ?? "?"), shown: Obj = {}, args: Obj = {}, before = open;
    for (const [k, v] of Object.entries(isObj(s.params) ? s.params : {})) {
      if (!isObj(v) || !Object.hasOwn(v, "$ref")) { shown[k] = args[k] = v; continue; }
      const got = refNow(v.$ref, done);
      if (typeof got === "string") { shown[k] = { $ref: v.$ref, resolvesTo: got }; open++; } else { shown[k] = { $ref: v.$ref, resolvesNowTo: got.value }; args[k] = got.value; }
    }
    out.push({ field, from: null, to: `${op} ${JSON.stringify(shown, null, 1)}` });
    done.push(GROUP_READS.includes(op) && open === before && reads++ < 10 ? await run(op, args, f) : undefined);
  }
  if (reads) notes.push("Referenced IDs come from running the read steps now. They may differ when the batch runs.");
  if (open) notes.push(`${open} reference${open === 1 ? "" : "s"} could not be resolved before running. Check those steps' targets.`);
  return out;
}

export async function preview(op: string, p: Obj, f: Fetch, ctx: PreviewContext = {}): Promise<Preview> {
  const g = posInt(p.groupId)!, roleId = posInt(p.roleId)!, notes: string[] = [];
  const show = (title: string, target: string, changes: Change[] = [], request?: string): Preview => ({ title, target, changes, ...(request ? { request } : {}), notes, undo: UNDO[op] ?? "Check the change on Roblox." });
  const set = (field: string, to: unknown): Change => ({ field, from: null, to });
  try {
    switch (op) {
      case "group.join": return show("Join community", `community ${g}`, [], `POST groups/${g}/users`);
      case "group.acceptJoin": return show("Accept join requests", `community ${g}`, [{ field: "join requests", from: "pending", to: p.all === true ? "all accepted" : `user ${posInt(p.userId)} accepted` }]);
      case "group.createRole": {
        const cost = await roleCost(f).catch(() => null);
        notes.push(p.usingGroupFunds === true ? "Paid from community funds." : "Creating a role may cost Robux.", cost === null ? "The price could not be read." : `Price now: ${cost} Robux. Pass it as expectedPrice.`);
        return show("Create role", `community ${g}`, [set("name", p.name), set("rank", p.rank), ...(p.hidden !== undefined ? [set("hidden", p.hidden)] : []), ...(cost === null ? [] : [set("price", cost)])], `POST groups/${g}/rolesets/create`);
      }
      case "group.updateRole": {
        const now = await roleOf(g, roleId, f); if (!now) notes.push("Current values unavailable.");
        const names = [["name", "name"], ["description", "description"], ["rank", "rank"], ["hidden", "isPrivate"]] as const;
        return show("Update role", `community ${g}, ${roleText(now, roleId)}`, names.filter(([k]) => p[k] !== undefined).map(([k, theirs]) => ({ field: k, from: now ? now[theirs] ?? (k === "hidden" ? "unknown" : null) : "unknown", to: p[k] })), `PATCH groups/${g}/rolesets/${roleId}`);
      }
      case "group.setRolePermissions": {
        const [role, d] = await Promise.all([roleOf(g, roleId, f), look(`${G}/groups/${g}/roles/${roleId}/permissions`, f)]);
        const now = leaves(d?.permissions ?? d), want: Obj = {};
        if (!d) notes.push("Current permissions unavailable.");
        if (p.grantAll === true) for (const k of Object.keys(now)) if (!["manageClan", "advertiseGroup", "addGroupPlaces"].includes(k)) want[k] = true;
        leaves(p.permissions, want);
        const changes = Object.entries(want).map(([field, to]) => ({ field, from: field in now ? now[field] : "unknown", to })).filter((c) => c.from !== c.to);
        if (!changes.length) notes.push("No permission would change.");
        return show("Set role permissions", `community ${g}, ${roleText(role, roleId)}`, changes, `PATCH groups/${g}/roles/${roleId}/permissions`);
      }
      case "group.setMemberRole": {
        const users = (Array.isArray(p.userIds) ? [...new Set(p.userIds.map(posInt))].filter((x) => x !== null).slice(0, 2000) : [posInt(p.userId)!]), first = users.slice(0, 10);
        const role = await roleOf(g, roleId, f), from = await pool(first, 4, (u) => memberRole(g, u, f));
        if (users.length > first.length) notes.push(`Current roles were read for the first ${first.length} users only. Every user ID is listed.`);
        return show("Change member role", `community ${g}, ${users.length} user${users.length === 1 ? "" : "s"}`, users.map((u, i) => ({ field: `user ${u}`, from: from[i] ?? "not read", to: roleText(role, roleId) })), `PATCH groups/${g}/users/{userId} x${users.length}`);
      }
      case "group.exile": { const u = posInt(p.userId)!; return show("Exile member", `community ${g}, user ${u}`, [{ field: `user ${u}`, from: await memberRole(g, u, f), to: "removed" }], `DELETE groups/${g}/users/${u}`); }
      case "apikeys.revoke": {
        const id = str(p.apiKeyId), d = await look(`https://apis.roblox.com/cloud-authentication/v1/apiKey/${encodeURIComponent(id)}`, f), key = isObj(d?.cloudAuthInfo) ? d.cloudAuthInfo : d, props = key?.cloudAuthUserConfiguredProperties;
        notes.push("Permanent. Anything using this key stops working.");
        return show("Revoke Open Cloud API key", `key ${id}${isObj(props) ? ` "${str(props.name)}"` : ""}`, [{ field: "key", from: "active", to: "revoked" }], `DELETE cloud-authentication/v1/apiKey/${id}`);
      }
      case "roblox.fetch": {
        const u = URL.canParse(str(p.url)) ? new URL(str(p.url)) : null, where = u ? u.host + u.pathname + u.search : "invalid URL", method = (str(p.method) || "GET").toUpperCase();
        notes.push("Runs as your signed-in Roblox account, with its login.");
        return show(method === "GET" ? "Authenticated Roblox read" : "Authenticated Roblox request", where, [set("method", method), set("url", str(p.url) || text(p.url)),
          set("headers from the chat", isObj(p.headers) && Object.keys(p.headers).length ? text(p.headers) : "none"), set("body", text(p.body)),
          ...(p.csrf !== undefined ? [set("csrf", p.csrf)] : []), ...(p.all === true ? [set("all pages", true)] : [])], `${method} ${where}`);
      }
      case "accounts.switch": {
        const by = (["id", "userId", "name"] as const).filter((k) => p[k] !== undefined && p[k] !== null && p[k] !== ""), pick = by.length === 1 ? { [by[0]!]: p[by[0]!] } as Pick : null;
        if (by.length > 1) notes.push("More than one of id, userId and name was given. ROXTRA will refuse this call.");
        let target = `saved account ${text(pick ? p[by[0]!] : "?")}`;
        try {
          const a = pick && ctx.resolveAccount ? await ctx.resolveAccount(pick) : undefined;
          if (isObj(a)) target = `saved account ${a.name}${a.label ? ` ("${a.label}")` : ""}, user ${a.userId}${a.unverified ? " (unverified import)" : ""}`;
          else notes.push(a === null && pick ? "No saved account matches. The switch will fail." : "Saved account could not be looked up for this preview.");
        } catch (e) { notes.push("Saved account could not be looked up: " + (e instanceof Error ? e.message : "error")); }
        if (p.force === true) notes.push("force: skips the check that the current browser session is saved first. An unsaved session can be lost.");
        return show("Switch Roblox account", target, [set("selected by", by.length ? by.map((k) => `${k} = ${text(p[k])}`).join(", ") : "nothing"), set("force", p.force === true), set("reload Roblox tabs", p.reloadTabs === true)]);
      }
      case "batch": {
        const steps = Array.isArray(p.steps) ? p.steps as unknown[] : [];
        if (p.stopOnError === false) notes.push("stopOnError is off: later steps run even if one fails.");
        return show(`Batch of ${steps.length} steps`, "active account", await batch(steps, f, notes));
      }
      default: return show(op, "unknown");
    }
  } catch (e) {
    notes.push("Preview incomplete: " + requestError(e).error);
    return show(op, g ? `community ${g}` : "unknown");
  }
}
