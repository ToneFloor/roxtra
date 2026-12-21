// Loads a file of this area with Roblox and the signed-in account replaced by `net`: { me, answer(url, options) }. Nothing here can reach a network.
import * as esbuild from "esbuild";
import path from "node:path";
import { SRC } from "../../build/plugins.mjs";

export const net = { me: 7, calls: [], answer: () => { throw new Error("not mocked"); } };
globalThis.__net = net;
const FAKE = `
const n = globalThis.__net;
export class ApiError extends Error { constructor(status, retryAfter = null) { super("Roblox answered " + status); this.status = status; this.retryAfter = retryAfter; } }
n.ApiError = ApiError;
const ask = async (kind, url, o) => { n.calls.push({ kind, url, body: o?.body, as: o?.as }); return n.answer(url, o, ApiError); };
export const read = async (ctx, url, o) => o.parse(await ask("read", url, o));
export const write = (ctx, url, o) => ask("write", url, o);
export const viewer = async () => n.me;
export const thumb = async () => null;
export const mayHaveWorked = (e) => !(e instanceof ApiError) || e.status === 0 || e.status >= 500;
export const must = (v, what) => { if (v === null) throw new Error(what + ": not the expected answer"); return v; };`;
let n = 0;
export async function loadFaked(...files) {
  const code = files.map((f) => `export * from ${JSON.stringify("./features/discover-chat/" + f)};`).join("\n");
  const r = await esbuild.build({ stdin: { contents: code, resolveDir: SRC, loader: "ts" }, bundle: true, format: "esm", target: "es2022", write: false, logLevel: "error",
    plugins: [{ name: "net", setup(b) { b.onResolve({ filter: /\/net$/ }, (a) => a.importer.startsWith(path.join(SRC, "features/discover-chat")) ? { path: "net", namespace: "fake" } : undefined); b.onLoad({ filter: /.*/, namespace: "fake" }, () => ({ contents: FAKE, loader: "js" })); } }] });
  return import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString("base64")}#f${n++}`);
}
