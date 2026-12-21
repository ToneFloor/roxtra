// What other areas and the 3D frame ask of this area: saving a look they offered, and where an item's file is.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, fakePage, fakeRoblox, load, ROBLOX_TAB, startWorker } from "../kit.mjs";
const colors = Object.fromEntries(["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"].map((k) => [k + "Color3", "#FFFFFF"])), scales = { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 };
const A = (id) => ({ id, name: "n" + id, assetType: { id: 8, name: "Hat" } });

test("save as a new outfit: only while the agreed look is still worn, once, with its name", async () => {
  const save = async (worn, agreed, create = { json: {} }) => {
    fakeChrome(); const page = fakePage(); document.head.append(page.el("meta", { name: "user-data", "data-userid": "5" }));
    for (const m of document.head.children) m.dataset = { userid: "5" };
    const asked = fakeRoblox((q) => /users\/authenticated/.test(q.url) ? { json: { id: 5, name: "x", displayName: "x" } } : /avatar-rules/.test(q.url) ? { json: { wearableAssetTypes: [{ id: 8, name: "Hat", maxNumber: 3 }] } }
      : /outfits\/create/.test(q.url) ? create : { json: { playerAvatarType: "R15", assets: worn, bodyColor3s: colors, scales } });
    const m = await load("features/avatar/api/outfits.shared.ts"), r = await m.saveOutfit({ signal: new AbortController().signal }, " Copied ", { type: "R15", assets: agreed, colors, scales });
    return { r, sent: asked.filter((q) => q.method !== "GET" && /outfits/.test(q.url)) };
  };
  const ok = await save([A(1)], [A(1)]); assert.ok(ok.r.ok, ok.r.text); assert.equal(ok.sent.length, 1); assert.equal(ok.sent[0].body.name, "Copied");
  const other = await save([A(1), A(2)], [A(1)]); assert.equal(other.r.ok, false); assert.match(other.r.text, /changed in the meantime/); assert.equal(other.sent.length, 0);
  const lost = await save([A(1)], [A(1)], "lost"); assert.equal(lost.r.ok, false); assert.match(lost.r.text, /may be saved/); assert.equal(lost.sent.length, 1);
});

test("an item's file: only an address on Roblox's file server, only for our own frame", async () => {
  fakeChrome(); let location = "https://c0.rbxcdn.com/abc", status = 200;
  const asked = fakeRoblox((q) => /assetdelivery/.test(q.url) ? { status, json: { locations: [{ location }] } } : { json: {} });
  const w = await startWorker(`export { worker } from "./features/avatar/worker";`), frame = { id: "roxtra-test", frameId: 3, url: "chrome-extension://roxtra-test/avatar/page/index.html", origin: "chrome-extension://roxtra-test", tab: { id: 7 } };
  const ask = (data, from = frame) => w.send("rx-avatar-file", data, from), files = () => asked.filter((q) => /assetdelivery/.test(q.url));
  const a = await ask({ id: 12, format: "avatar_meshpart_head" });
  assert.match(JSON.stringify(a), /c0\.rbxcdn\.com\/abc/); assert.equal(files()[0].url, "https://assetdelivery.roblox.com/v2/asset?id=12"); assert.equal(files()[0].method, "GET"); assert.equal(files()[0].headers["roblox-assetformat"], "avatar_meshpart_head");
  for (const bad of ["https://evil.io/x", "http://c0.rbxcdn.com/x", "https://c0.rbxcdn.com.evil.io/x", 5]) { location = bad; assert.doesNotMatch(JSON.stringify(await ask({ id: 13, format: "" })), /url/); }
  status = 403; assert.match(JSON.stringify(await ask({ id: 14, format: "" })), /403/);
  const n = files().length;
  for (const [data, from] of [[{ id: 12, format: "" }, ROBLOX_TAB], [{ id: "12", format: "" }], [{ id: 12, format: "other" }], [null]]) await ask(data, from);
  assert.equal(files().length, n);
});
