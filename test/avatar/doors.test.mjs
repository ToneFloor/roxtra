// What others ask of this area: saving a look they offered, and one worker that answers both the page tools and the full editor.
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
    await startWorker(`export { worker } from "./features/avatar/worker";`);
    const m = await load("features/avatar/api/outfits.shared.ts"), r = await m.saveOutfit({ signal: new AbortController().signal }, " Copied ", { type: "R15", assets: agreed, colors, scales });
    return { r, sent: asked.filter((q) => q.method !== "GET" && /outfits/.test(q.url)) };
  };
  const ok = await save([A(1)], [A(1)]); assert.ok(ok.r.ok, ok.r.text); assert.equal(ok.sent.length, 1); assert.equal(ok.sent[0].body.name, "Copied");
  const other = await save([A(1), A(2)], [A(1)]); assert.equal(other.r.ok, false); assert.match(other.r.text, /changed in the meantime/); assert.equal(other.sent.length, 0);
  const lost = await save([A(1)], [A(1)], "lost"); assert.equal(lost.r.ok, false); assert.match(lost.r.text, /may be saved/); assert.equal(lost.sent.length, 1);
});

test("replace an outfit: an adjustment that goes away while the question is open stops it", async () => { // breaks if: an item that comes without its extras counts as unchanged. The list they agreed to did not name that loss
  const head = (meta) => ({ ...A(1), ...(meta ? { meta } : {}) }), at = { version: 1, position: { X: 0, Y: 0.1, Z: 0 } };
  const replace = async (worn, saved) => {
    fakeChrome(); const page = fakePage(); document.head.append(page.el("meta", { name: "user-data", "data-userid": "5" }));
    for (const m of document.head.children) m.dataset = { userid: "5" };
    const look = (assets) => ({ playerAvatarType: "R15", assets, bodyColor3s: colors, scales }), now = { worn: [...worn], saved: [...saved] }, turn = (l) => l.length > 1 ? l.shift() : l[0];
    const asked = fakeRoblox((q) => /users\/authenticated/.test(q.url) ? { json: { id: 5, name: "x", displayName: "x" } } : /avatar-rules/.test(q.url) ? { json: { wearableAssetTypes: [{ id: 8, name: "Hat", maxNumber: 3 }] } }
      : /outfits\/9/.test(q.url) ? { json: q.method === "GET" ? { id: 9, name: "Old", ...look(turn(now.saved)) } : {} } : { json: look(turn(now.worn)) });
    await startWorker(`export { worker } from "./features/avatar/worker";`);
    const m = await load("features/avatar/api/outfits.shared.ts", { stub: { "ui/window.shared": "export const confirm = async () => true;" } }), r = await m.replaceOutfit({ signal: new AbortController().signal }, { id: 9, name: "Old" });
    return [r.ok, asked.filter((q) => q.method !== "GET" && /outfits/.test(q.url)).length, r.text];
  };
  const two = [head(at), A(2)], bare = [A(1), A(2)];
  assert.deepEqual((await replace([two], [[A(3)]])).slice(0, 2), [true, 1]);
  const mine = await replace([two, bare], [[A(3)]]); assert.deepEqual(mine.slice(0, 2), [false, 0]); assert.match(mine[2], /changed your avatar in the meantime/);
  const theirs = await replace([[A(3)]], [two, bare]); assert.deepEqual(theirs.slice(0, 2), [false, 0]); assert.match(theirs[2], /changed somewhere else/);
});

test("the area's worker opens item pages and answers the full editor", async () => {
  fakeChrome(); fakeRoblox(() => ({ json: {} }));
  const w = await startWorker(`export { worker } from "./features/avatar/worker";`), open = (token) => w.send("rx-editor-open", { token }, ROBLOX_TAB);
  await w.send("rx-open-tabs", ["https://www.roblox.com/catalog/12"], ROBLOX_TAB); assert.deepEqual(globalThis.chrome.tabs.opened, ["https://www.roblox.com/catalog/12"]);
  assert.deepEqual(await open("a".repeat(32)), { ok: true, value: true }); assert.equal((await open("short")).ok, false);
});
