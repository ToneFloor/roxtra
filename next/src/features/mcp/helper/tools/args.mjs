// Checks a call's arguments against its schema and rules before anything runs. Strict: an argument the tool does not know is refused.
import { LIVE, byOp } from "./all.mjs";
import { OWNER_ARGS } from "./shared.mjs";
import { isObj, onlyKeys } from "../oc/state.mjs";

/** @type {Record<string, (v: any, s: any) => string | null>} */
const TYPES = {
  integer(v, { minimum = 1, maximum = Number.MAX_SAFE_INTEGER }) { return Number.isSafeInteger(v) && v >= minimum && v <= maximum ? null : `must be an integer between ${minimum} and ${maximum}`; },
  string(v, { minLength = 1, maxLength = 10_000, enum: names, pattern }) {
    return typeof v !== "string" ? "must be a string" : v.length < minLength ? "must be a non-empty string" : v.length > maxLength ? "is too long"
      : names && !names.includes(v) ? `must be one of ${names.join(", ")}` : pattern && !new RegExp(pattern).test(v) ? "has the wrong format" : null;
  },
  boolean: (v) => typeof v === "boolean" ? null : "must be a boolean",
  number: (v, { minimum = -Infinity, maximum = Infinity }) => typeof v === "number" && Number.isFinite(v) && v >= minimum && v <= maximum ? null : "must be a number in range",
  array(v, { minItems, maxItems, items }) {
    if (!Array.isArray(v)) return "must be an array";
    if (v.length < minItems || v.length > maxItems) return `must have ${minItems}-${maxItems} entries`;
    for (const x of items ? v : []) { const e = wrong(x, items); if (e) return e; }
    return null;
  },
  object: (v) => isObj(v) ? null : "must be an object",
};
/** @param {unknown} v @param {any} s @returns {string | null} */
const wrong = (v, s) => v === undefined || (v === null && s.nullable) ? null : TYPES[s.type]?.(v, s) ?? null;

/** What JSON schema cannot say, per tool. @type {Record<string, (a: any, has: (k: string) => boolean) => string | false | undefined>} */
const RULES = {
  roxtra_group_set_member_role: (_, has) => has("userId") === has("userIds") && "give either userId or userIds",
  roxtra_group_accept_join: (a, has) => has("userId") === (a.all === true) && "give either userId or all:true",
  roxtra_account_switch(_, has) { const n = ["id", "userId", "name"].filter(has).length; return n === 0 ? "give at least one of id, userId, name" : n > 1 && "give exactly one of id, userId, name"; },
  roxtra_apikey_create: (a, has) => !has("name") && !has("rawBody") ? "give name or rawBody" : has("rawBody") && !onlyKeys(a, ["rawBody", "dryRun", "savePath"]) && "rawBody cannot be combined with other fields (only dryRun and savePath)",
  roxtra_universe_from_place: (_, has) => !has("placeId") && !has("placeIds") && "give placeId or placeIds",
  roxtra_game_stats: (_, has) => !has("universeId") && !has("universeIds") && "give universeId or universeIds",
  roxtra_badges: (_, has) => has("universeId") === has("badgeId") && "give universeId or badgeId",
  roxtra_user_lookup: (_, has) => !has("userIds") && !has("usernames") && "give userIds or usernames",
  roxtra_group_member_lookup: (a, has) => !has("userIds") && !has("usernames") && a.includeRoles !== true && "give userIds, usernames or includeRoles:true",
  roxtra_my_experiences: (_, has) => has("groupId") && has("userId") && "give groupId or userId, not both",
  roxtra_roblox_fetch: (a) => a.dryRun === true && (a.method ?? "GET") === "GET" && "dryRun is for non-GET requests; a GET changes nothing",
  roxtra_user_groups: (a) => [a.userId, a.userIds, a.savedAccounts].filter(Boolean).length > 1 && "choose one of userId, userIds or savedAccounts",
  roxtra_batch(a) {
    for (const [i, step] of a.steps.entries()) {
      if (!onlyKeys(step, ["op", "tool", "params"]) || ("tool" in step) === ("op" in step) || !isObj(step.params)) return "give op or tool and params";
      const def = "tool" in step ? LIVE.get(step.tool) : byOp(step.op);
      if (!def?.op?.startsWith("group.")) return "only group tools can run in a batch";
      const e = checkArgs(def, step.params, i); if (e) return `step ${i}: ${e}`;
    }
    return false;
  },
};
/** { $ref: "steps.0.data.groupId" } in a batch step: id arguments only, and only from an earlier step. @param {string} k @param {any} v @param {number} step */
function badRef(k, v, step) {
  const at = typeof v.$ref === "string" && /^steps\.(\d+)\.data(?:\.\w+)*$/.exec(v.$ref);
  return !["groupId", "roleId", "userId", "userIds"].includes(k) || !onlyKeys(v, ["$ref"]) || !at || Number(at[1]) >= step;
}

/** The first problem, or null. @param {any} def @param {Record<string, any>} args @param {number} [step] its number in a batch @returns {string | null} */
export function checkArgs(def, args, step) {
  const { properties, required = [] } = def.schema, name = def.tool.name, has = (/** @type {string} */ k) => k in args;
  if (!Object.keys(args).every((k) => Object.hasOwn(properties, k))) return "an argument is not allowed";
  for (const k of required) if (!has(k)) return `${k} is required`;
  for (const [k, v] of Object.entries(args)) {
    if (step !== undefined && isObj(v) && Object.hasOwn(v, "$ref")) { if (badRef(k, v, step)) return "references require an ID argument and an earlier step"; continue; }
    const e = wrong(v, properties[k]); if (e) return `${k} ${e}`;
  }
  for (const [k, uses] of Object.entries(/** @type {any} */ (OWNER_ARGS)[name.slice(7)] ?? {}))
    if (has(k) && !uses.split(" ").includes(args.action)) return `action ${args.action} does not use ${k}: leave it out (the answer would not be about that ${k.slice(0, -2)})`;
  // "a|b": at least one of them. "a^b": exactly one, for targets that must not conflict. dryRun counts only when true.
  for (const need of def.needs?.[args.action] ?? []) {
    const any = need.split(/[|^]/), given = any.filter((/** @type {string} */ k) => k === "dryRun" ? args.dryRun === true : has(k)).length;
    if (!given) return `action ${args.action} needs ${any.join(" or ")}`;
    if (given > 1 && need.includes("^")) return `action ${args.action} takes only one of ${any.join(", ")}`;
  }
  return RULES[name]?.(args, has) || null;
}
