// Pictures of banned accounts: who is asked what, and when not. Breaks if 0.8.0's kept pictures are lost, two are built at once, or "slow down" is ignored.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, fakeRoblox, load } from "../kit.mjs";

const U = (n) => `https://tr.rbxcdn.com/${n}/420/420/Avatar/Png`, KEY = "roxtra.reveal.img@5";
const COLORS = Object.fromEntries(["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"].map((p) => [`${p}Color3`, "A3A2A5"]));
const avatar = (id) => ({ playerAvatarType: "R15", scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, bodyColor3s: COLORS, assets: [{ id, name: "Hat", assetType: { id: 8, name: "Hat" } }] });
const world = async ({ local = {}, me = "5", render = (q) => ({ json: { state: "Completed", imageUrl: U(q.body.avatarDefinition.assets[0].id) } }) } = {}) => {
  const c = fakeChrome({ local });
  globalThis.location = { protocol: "chrome-extension:" };
  globalThis.document = { hidden: false, addEventListener() {}, querySelector: (s) => s.includes("user-data") ? { dataset: me ? { userid: me } : {} } : s.includes("csrf") ? { dataset: { token: "t" } } : null };
  let now = 0, most = 0;
  const asked = fakeRoblox(async (q) => {
    if (q.url.includes("/render")) { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 5)); now--; return render(q); }
    return { json: avatar(Number(/users\/(\d+)/.exec(q.url)[1])) };
  });
  const { picture } = await load("features/profile/reveal/pictures.ts");
  return { picture, asked, data: c.storage.local.data, renders: () => asked.filter((q) => q.url.includes("/render")).length, most: () => most };
};

test("three at once: one after the other, each asked for once, and kept", async () => {
  const w = await world();
  assert.deepEqual(await Promise.all([6, 17, 6, 18].map(w.picture)), [U(6), U(17), U(6), U(18)]);
  assert.deepEqual([w.renders(), w.most()], [3, 1]);
  assert.deepEqual(w.asked.find((q) => q.url.includes("/render")).body.thumbnailConfig, { thumbnailId: 1, thumbnailType: "2d", size: "420x420" });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(Object.keys(w.data[KEY]).sort(), ["17", "18", "6"]);
});
test("a picture 0.8.0 kept is used without asking; one from another server never is", async () => {
  const t = Date.now() - 3_600_000, w = await world({ local: { [KEY]: { 6: { k: "kk", u: U("old"), t }, 7: { k: "kk", u: "https://evil.example/x.png", t } } } });
  assert.equal(await w.picture(6), U("old")); assert.equal(w.asked.length, 0);
  assert.equal(await w.picture(7), U(7)); assert.equal(w.renders(), 1);
});
test("older than a day: used while its file is there, and then not asked about again before tomorrow; once the file is gone it is built anew (break: a grey card for good, or three questions at every load)", async () => {
  const kept = async (w) => { await new Promise((r) => setTimeout(r, 20)); return w.data[KEY][6]; }, first = await world(), t = Date.now() - 5 * 86_400_000;
  await first.picture(6); const { k } = await kept(first);
  for (const there of [true, false]) {
    const w = await world({ local: { [KEY]: { 6: { k, u: U("old"), t } } } });
    globalThis.Image = class { set src(_) { setTimeout(() => { if (there) this.onload(); else this.onerror(); }); } };
    assert.equal(await w.picture(6), there ? U("old") : U(6)); assert.equal(w.renders(), there ? 0 : 1);
    assert.ok((await kept(w)).t > t);
  }
});
test("'slow down' holds every next picture back", async () => {
  const w = await world({ render: () => ({ status: 429, headers: { "retry-after": "2" } }) });
  assert.deepEqual([await w.picture(6), await w.picture(17), await w.picture(18)], [null, null, null]);
  assert.equal(w.renders(), 1, "not asked again, and nobody else's either"); assert.equal(KEY in w.data, false);
});
test("signed out, or an avatar that can't be read: no picture, nothing built", async () => {
  let w = await world({ me: "" }); assert.equal(await w.picture(6), null); assert.equal(w.renders(), 0);
  w = await world(); fakeRoblox(() => ({ json: { errors: [{ code: 0 }] } })); assert.equal(await w.picture(6), null); assert.equal(w.renders(), 0);
});
test("a picture from outside Roblox is refused", async () => {
  const w = await world({ render: () => ({ json: { state: "Completed", imageUrl: "https://evil.example/a.png" } }) });
  assert.equal(await w.picture(6), null); assert.equal(KEY in w.data, false);
});
