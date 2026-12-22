// Loads a file of this area with Roblox and the signed-in account replaced by `net`: { me, answer(url, options) }. Nothing here can reach a network.
import * as esbuild from "esbuild";
import path from "node:path";
import { SRC, tablesPlugin } from "../../build/plugins.mjs";
import { settingsTables } from "../../build/tables.mjs";

export const net = { me: 7, calls: [], answer: () => { throw new Error("not mocked"); } };
globalThis.__net = net;
const FAKE = `
const n = globalThis.__net;
export class ApiError extends Error { constructor(status, retryAfter = null) { super("Roblox answered " + status); this.status = status; this.retryAfter = retryAfter; } }
n.ApiError = ApiError;
const ask = async (kind, url, o) => { n.calls.push({ kind, url, body: o?.body, as: o?.as }); return n.answer(url, o, ApiError); };
export const read = async (ctx, url, o) => o.parse(await ask("read", url, o));
export const write = async (ctx, url, o) => { try { return { state: "done", value: await ask("write", url, o) }; } catch (e) { const s = e.status ?? 0; return s === 0 || s >= 500 ? { state: "unknown", status: s } : { state: "refused", why: s === 429 ? "rate" : "answer", status: s, retryAfter: null }; } };
export const viewer = () => n.me;
export const whoIs = async () => n.me;`;
let n = 0;
const tables = await settingsTables(); // core/worker is replaced by the one thing the checks take from it: streamer mode's question
export async function loadFaked(...files) {
  const code = files.map((f) => `export * from ${JSON.stringify("./features/discover-chat/" + f)};`).join("\n");
  const r = await esbuild.build({ stdin: { contents: code, resolveDir: SRC, loader: "ts" }, bundle: true, format: "esm", target: "es2022", write: false, logLevel: "error",
    define: { __RX_TEST__: "true" }, plugins: [tablesPlugin(tables), { name: "net", setup(b) { b.onResolve({ filter: /core\/worker$/ }, () => ({ path: path.join(SRC, "core/privacy.ts") })); b.onResolve({ filter: /core\/net$/ }, (a) => a.importer.startsWith(path.join(SRC, "features/discover-chat")) ? { path: "net", namespace: "fake" } : undefined); b.onLoad({ filter: /.*/, namespace: "fake" }, () => ({ contents: FAKE, loader: "js" })); } }] });
  return import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString("base64")}#f${n++}`);
}
