// The new code under 0.8.0's names, so its tests run here with their assertions unchanged. `loadOld()` gives a fresh copy with its own state.
import * as esbuild from "esbuild";
import { SRC, tablesPlugin } from "../../build/plugins.mjs";

const M = "./features/mcp";
const NAMES = `
import { accountsForMcp } from "./features/mcp/areas";
import { provideAccounts } from "./features/accounts/public";
import { use } from "${M}/worker/host";
import { makeHost } from "${M}/worker/own";
import * as Community from "${M}/groups/community/community";
import { mcpInstalled, mcpMessage, mcpPermission, mcpStart } from "${M}/gate";
import { dispatch } from "${M}/worker/dispatch";
export { request as rbxRequest, form as rbxMultipart, challengeOf, httpError, requestError, isRobloxUrl } from "${M}/worker/roblox";
export { priceGuard, floorGuard, priorSpend, spend } from "${M}/worker/spend";
export { saveJob, getJob, findJob, ledger as paymentLedger } from "./features/catalog-buying/buy/record";
export { stageChunk, takeFile, dropFile, stagedLogin } from "${M}/worker/files";
export { isWrite, toolName, targetOf } from "${M}/worker/calls";
export { mcpStart } from "${M}/gate";
export { toStatus } from "${M}/messages";
export { mcpBusy } from "${M}/worker/busy";
export { cachedRead, invalidate } from "${M}/worker/cache";
export { record } from "${M}/worker/log";
export { shareRequest } from "${M}/worker/share";
export { robux, pathId, onlyOne, clampLimit } from "${M}/worker/value";
export { preview as previewAction } from "${M}/groups/community/preview";
export const readActions = () => {}; // the list is the READS table now
export const handleRobloxRpc = (op, p, f = fetch) => Community.run(op, p, f);
export const dispatchRpc = (op, p, f = fetch) => dispatch(typeof op === "string" ? op : "", p, f);
/** What core's worker shell does with worker.ts. */
export function listen() {
  chrome.runtime.onMessage.addListener((m, sender, respond) => { const r = mcpMessage(m, sender); if (!r) return; void r.then(respond); return true; });
  chrome.permissions?.onAdded?.addListener((p) => void mcpPermission(true, p));
  chrome.permissions?.onRemoved?.addListener((p) => void mcpPermission(false, p));
  chrome.runtime.onInstalled?.addListener(() => { void mcpInstalled(); void mcpStart(); });
  chrome.runtime.onStartup?.addListener(() => void mcpStart());
}
const names = ["savedUserIds", "resolve", "list", "unlock", "switchTo", "saveCurrent", "saveCurrentQueued", "exportAll", "recovery"];
/** Stands in for the accounts area: \`globalThis.__accounts\` is asked at every call. The lock: first come first served, readers next to each other. */
let tail = Promise.resolve(), group = null;
export const serial = (run) => { group = null; const p = tail.then(run, run); tail = p.catch(() => {}); return p; };
const together = (run) => {
  if (!group) { const g = group = { before: tail, all: [] }; tail = g.before.then(async () => { for (let i = 0; i < g.all.length; i++) await g.all[i]; if (group === g) group = null; }); }
  const p = group.before.then(run); group.all.push(p.catch(() => {})); return p;
};
use(await makeHost(accountsForMcp));
provideAccounts({
  ...Object.fromEntries(names.map((n) => [n, (...a) => globalThis.__accounts[n](...a)])), alone: serial, together,
  loginMark: async () => { try { return (await chrome.cookies.get({}))?.value ?? ""; } catch { return null; } },
});
`;
/** \`groups\`: { group: run, dev: run, ..., preview } stand in for the tool groups, read at every call. */
const stubs = { name: "stub-groups", setup(b) {
  b.onLoad({ filter: /[\\/]worker[\\/]parts\.ts$/ }, () => ({ loader: "js", contents: `
    export const loadGroup = async (op) => { const g = globalThis.__groups, area = op.slice(0, op.indexOf(".")); return g[area] ? (...a) => globalThis.__groups[area](...a) : g.other ? (...a) => globalThis.__groups.other(...a) : null; };
    export const loadPreview = async () => (...a) => globalThis.__groups.preview(...a);` }));
} };
/** A storage area kept in memory. */
export const area = (o = {}) => ({
  get: async (k) => structuredClone(k == null ? o : Object.fromEntries([k].flat().filter((x) => x in o).map((x) => [x, o[x]]))),
  set: async (n) => { Object.assign(o, structuredClone(n)); }, remove: async (k) => { for (const x of [k].flat()) delete o[x]; },
});
// what an area's public.ts opens for pages only is dropped, as in the real worker, but its imports are still looked up
const tables = tablesPlugin({ "rx:settings": "export const OFF = { has: () => true }, VALUES = {};", "rx:limits": {}, "rx:features": { BARE: [] } });
const built = new Map();
let n = 0;
export async function loadOld({ groups = false, more = "", listen = false } = {}) {
  if (globalThis.chrome?.storage && !chrome.storage.session) chrome.storage.session = area(); // the payment record notes there what is on its way
  const key = groups + more;
  if (!built.has(key)) built.set(key, esbuild.build({ stdin: { contents: NAMES + more, resolveDir: SRC, loader: "ts" }, bundle: true, format: "esm", target: "es2022", write: false, logLevel: "error", plugins: groups ? [tables, stubs] : [tables] }));
  const m = await import(`data:text/javascript;base64,${Buffer.from((await built.get(key)).outputFiles[0].text).toString("base64")}#old${n++}`);
  if (listen) m.listen();
  return m;
}
