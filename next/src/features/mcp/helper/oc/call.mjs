// One tool call: check the arguments, run it in the browser or here, wrap the answer.
import { Bad, compare } from "../agent.mjs";
import { LIVE, label } from "../tools/all.mjs";
import { checkArgs } from "../tools/args.mjs";
import { help } from "../tools/help.mjs";
import { callBridge, fail, runInBrowser } from "./bridge.mjs";
import { checkKeysFile, saveKey } from "./keys.mjs";
import { isObj, load, onlyKeys, status } from "./state.mjs";

const NO_LINK = "ROXTRA is not connected. In the ROXTRA toolbar panel, click Connect MCP.";
const NO_REPORT = "Nothing is shared yet. On a community's Configure page in ROXTRA: Roles, Load permissions, pick Compare and With, then Share with MCP.";
const NOTE = "A snapshot the user shared at takenAt, not live. Only these 2 roles; permissions Roblox did not show are unknown.";

export const out = (/** @type {any} */ o, isError = false) => ({ content: [{ type: "text", text: JSON.stringify(o) }], structuredContent: o, ...(isError ? { isError: true } : {}) });
export const no = (/** @type {string} */ error, code = "bad_params") => out({ ok: false, code, error }, true);
/** A failure from the browser or a key tool, in one shape. @param {any} r */
export const failed = (r, or = "failed") => out({ ok: false, error: typeof r?.error === "string" ? r.error : or, code: typeof r?.code === "string" ? r.code : "error", ...(r?.details !== undefined ? label("", { details: r.details }) : {}) }, true);
export const asObject = (/** @type {unknown} */ v) => isObj(v) ? v : v === undefined ? { ok: true } : { data: v };

/** Tools without a browser op. @type {Record<string, (args: any) => object | Promise<object>>} */
const LOCAL = {
  async roxtra_help() { return out(help((await callBridge("meta.capabilities", {}, 1500)).ok === true)); },
  async roxtra_status() {
    const st = load(), live = !!st && (await callBridge("__ping", {}, 500)).ok === true, r = st?.report;
    if (!r) return out({ ...status(st), live, hint: st ? NO_REPORT : NO_LINK });
    const brief = (/** @type {number} */ id) => { const x = r.roles.find((q) => q.id === id); return { id: x?.id, name: x?.name, rank: x?.rank }; };
    return out({ ...status(st), live, groupId: r.groupId, from: brief(r.from), to: brief(r.to), note: NOTE });
  },
  roxtra_inspect_roles: () => withReport((r) => out(label("roxtra_inspect_roles", { ok: true, ...r, note: NOTE }))),
  roxtra_compare_roles(args) {
    if (("from" in args) !== ("to" in args)) return no("give both from and to, or neither");
    for (const k of ["from", "to"]) if (k in args && (!Number.isSafeInteger(args[k]) || args[k] <= 0)) return no(`${k} must be a positive integer role id`);
    return withReport((r) => {
      try { return out(label("roxtra_compare_roles", { ...compare(r, args.from, args.to), note: NOTE })); }
      catch (e) { if (e instanceof Bad) return no("from and to must be the 2 different role ids in the report"); throw e; }
    });
  },
};
/** @param {(r: any) => object} run */
function withReport(run) {
  const st = load();
  return st?.report ? run(st.report) : no(st ? NO_REPORT : NO_LINK, st ? "no_report" : "not_connected");
}

/** A key tool: it runs here, and may ask the browser too. The browser keeps the activity list, so it is told about calls it did not see:
 *  tool, action, ids and result, never another argument. @param {any} def @param {string} name @param {any} args */
async function runHere(def, name, args) {
  let logged = false;
  const started = Date.now();
  /** Runs a worker op: its data, or an error with code and details. */
  const bridge = async (/** @type {string} */ op, /** @type {object} */ params) => {
    if (op === def.op) logged = true;
    const r = await runInBrowser(def, op, params);
    if (r.ok === true) return r.data;
    throw Object.assign(new Error(typeof r.error === "string" ? r.error : "bridge error"), { code: typeof r.code === "string" ? r.code : "error", details: r.details });
  };
  let r;
  try { r = await def.run(args, { bridge }); } catch (e) { const x = /** @type {any} */ (e); r = fail(typeof x?.code === "string" ? x.code : "error", x?.message ?? "failed", x?.details); }
  const bad = isObj(r) && r.ok === false;
  if (!logged) {
    const ids = Object.fromEntries(["action", "groupId", "universeId", "userId", "assetId", "badgeId", "placeId", "apiKeyId"].filter((k) => k in args).map((k) => [k, args[k]]));
    void callBridge("meta.log", { tool: name, ...ids, result: bad ? "error" : args.dryRun === true ? "dry-run" : "ok", ...(bad && typeof r.code === "string" ? { code: r.code } : {}), ms: Date.now() - started }, 2000);
  }
  return bad ? failed(r) : out(label(name, asObject(r)));
}

/** @param {string} name one of TOOLS @param {unknown} given */
export async function callTool(name, given) {
  const args = given ?? {};
  if (!isObj(args)) return no("arguments must be an object");
  const local = Object.hasOwn(LOCAL, name) ? LOCAL[name] : undefined;
  if (local) {
    if (name === "roxtra_compare_roles" ? !onlyKeys(args, ["from", "to"]) : Object.keys(args).length) return no(name === "roxtra_compare_roles" ? "only from and to are allowed" : "this tool takes no arguments");
    return local(args);
  }
  const def = /** @type {any} */ (LIVE.get(name)); if (!def) return no("unknown tool", "unknown_tool");
  const problem = checkArgs(def, args); if (problem) return no(problem);
  if (def.run) return runHere(def, name, args);

  // savePath goes along to the browser, which drops it before anything reaches Roblox.
  const keep = name === "roxtra_apikey_create" && args.dryRun !== true ? args.savePath : undefined;
  if (keep !== undefined) try { await checkKeysFile(keep); } catch (e) {
    return no(/** @type {Error} */ (e).message === "bad keys file" ? "savePath is a file that is not a readable list of keys. No key was created: move that file away or use another path." : "savePath cannot be written. No key was created.", "bad_file");
  }
  const r = await runInBrowser(def, def.op, args), { data } = r;
  if (r.ok !== true) return failed(r, "bridge error");
  if (def.op === "batch" && data?.summary?.failed > 0) return out(label(name, data), true);
  if (keep !== undefined) {
    try { await saveKey(keep, args, data); } catch (e) { // the key exists by now: hand it over, so nobody makes a second one
      return out({ ...label(name, data === undefined ? {} : asObject(data)), savedTo: null, saveError: /** @type {Error} */ (e).message === "bad keys file" ? "bad keys file" : "could not save API key record" });
    }
    const info = data?.cloudAuthInfo ?? data;
    return out({ apiKeyId: info?.id ?? info?.apiKeyId, savedTo: keep, savedCount: 1 });
  }
  return out(label(name, asObject(data)));
}
