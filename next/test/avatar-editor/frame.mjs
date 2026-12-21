// The framed editor and the worker talking to each other in Node, with only Roblox faked. Code of the page is bundled with the editor's own build
// plugin, so its requests, its writer and its table of changes are the real ones.
import * as esbuild from "esbuild";
import { framePlugin } from "../../src/features/avatar/editor/build.mjs";
import { rulesPlugin, SRC, tablesPlugin } from "../../build/plugins.mjs";
import { settingsTables } from "../../build/tables.mjs";
import { fakeChrome, fakeRoblox, startWorker } from "../kit.mjs";

export const ME = 10, CODE = "0123456789abcdef0123456789abcdef";
export const TOP = { id: "roxtra-test", frameId: 0, documentId: "top1", url: "https://www.roblox.com/my/avatar", tab: { id: 7, url: "https://www.roblox.com/my/avatar" } };
export const FRAME = { id: "roxtra-test", frameId: 5, documentId: "frame1", url: "chrome-extension://roxtra-test/avatar/page/index.html?t=dark", tab: TOP.tab };
const KEYS = ["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"];
export const colors = (c = "#FFCC99") => Object.fromEntries(KEYS.map((k) => [`${k}Color3`, c]));
export const SCALES = { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 };
export const A = (id, type = 8, meta) => ({ id, name: `Item ${id}`, assetType: { id: type, name: "Hat" }, ...(meta ? { meta } : {}) });
export const look = (assets, over = {}) => ({ type: "R15", assets, colors: colors(), scales: { ...SCALES }, ...over });

let n = 0;
/** The 3D engine is not needed to load a tool: an empty one keeps these tests quick. */
const noEngine = { name: "no-engine", setup(b) { b.onResolve({ filter: /^(?:roavatar-renderer|three|rx:effects)$/ }, (a) => ({ path: a.path, namespace: "none" })); b.onLoad({ filter: /.*/, namespace: "none" }, () => ({ contents: "module.exports = {};", loader: "js" })); } };
/** `code` as it runs in the frame: like kit.load, with the page's request file in the place of core/net. `stubs`: { "./file": code to use instead }. */
export async function loadPage(code, stubs = {}) {
  const stub = { name: "stubs", setup(b) { b.onResolve({ filter: /^\.\.?\// }, (a) => stubs[a.path] ? { path: a.path, namespace: "stub" } : undefined); b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: stubs[a.path], loader: "js" })); } };
  const t = await settingsTables();
  const r = await esbuild.build({ stdin: { contents: code, resolveDir: SRC, loader: "ts" }, bundle: true, format: "esm", target: "es2022", write: false, logLevel: "error", define: { __RX_TEST__: "true" },
    plugins: [stub, noEngine, tablesPlugin({ "rx:settings": t["rx:settings"], "rx:limits": t["rx:limits"] }), framePlugin, rulesPlugin] });
  return import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].text).toString("base64")}#page${n++}`);
}
/** Roblox with a memory. `w.next`: how the next change is answered: { status, json }, "lost" (nothing arrives), "silent" (it worked, the answer is lost), "bare" (it worked, the
 *  answer is empty). */
export function roblox(over = {}) {
  const w = { me: ME, worn: { playerAvatarType: "R15", bodyColor3s: colors(), scales: { ...SCALES }, assets: [A(1), A(2, 41)] }, bg: 0, bgKnown: true, next: null, sent: [], before: null, ...over };
  w.asked = fakeRoblox((q) => {
    const u = new URL(q.url), path = u.host.split(".")[0] + u.pathname;
    if (q.method === "GET") {
      if (path === "users/v1/users/authenticated") return { json: { id: w.me, name: "x", displayName: "x" } };
      if (path === "avatar/v2/avatar/avatar") return { json: w.worn };
      if (path === "avatar/v4/avatar") return { json: w.bgKnown ? { avatarConfigurations: { background: { backgroundAsset: w.bg ? { id: w.bg, name: "Sky" } : { id: 0 } } } } : {} };
      return { status: 404, json: { errors: [{ code: 0, message: "no route" }] } };
    }
    w.sent.push({ method: q.method, url: q.url, body: q.body });
    const a = w.next; w.next = null;
    if (a && a !== "silent" && a !== "bare") return a;
    if (path === "avatar/v4/avatar" && q.method === "PATCH") {
      const { updateTypes: t, avatarDefinition: { updateAvatarModel: m, updateAvatarConfig: c } } = q.body;
      if (t.includes("UpdateAssets")) w.worn = { ...w.worn, assets: m.assets };
      if (t.includes("UpdateBodyColors")) w.worn = { ...w.worn, bodyColor3s: Object.fromEntries(Object.entries(m.bodyColors).map(([k, v]) => [`${k}3`, v])) };
      if (t.includes("UpdateScales")) w.worn = { ...w.worn, scales: m.scale };
      if (t.includes("UpdateAvatarType")) w.worn = { ...w.worn, playerAvatarType: m.playerAvatarType };
      if (t.includes("UpdateBackground")) w.bg = c.backgroundRequestModel.id;
    }
    return a === "silent" ? "lost" : { json: a === "bare" ? {} : { success: true } };
  });
  return w;
}
/** The worker with this area's parts (the editor's, and whose turn it is to change the avatar), and the code already handed over by "our script". */
export async function worker() {
  fakeChrome();
  chrome.webNavigation = { getFrame: async () => ({ documentId: "top1" }) };
  const shell = await startWorker(`export { worker } from "./features/avatar/worker";`);
  await shell.send("rx-editor-open", { token: CODE }, TOP);
  chrome.runtime.sendMessage = (msg) => shell.post(msg, FRAME);
  return shell;
}
