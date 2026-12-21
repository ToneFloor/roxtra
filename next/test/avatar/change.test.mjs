// The one writer. Nothing here talks to Roblox: `net` is a stand-in that keeps an avatar and counts what is sent.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const m = await load(null, { code: `export * from "./features/avatar/api/change"; export * from "./features/avatar/look/plan"; export * from "./features/avatar/look/steps"; export * from "./features/avatar/look/emotes";` });

const HEX = Object.fromEntries(["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"].map((k) => [k + "Color3", "#111111"]));
const SC = { height: 1, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 };
const A = (id, type = 8) => ({ id, name: "n" + id, assetType: { id: type, name: "T" + type } });
const ctx = {}, ME = 7;
const status = (s, body) => Object.assign(new Error("x"), { status: s, body });

function setup(over = {}) {
  const net = { me: ME, sent: [], raw: { playerAvatarType: "R15", assets: [A(1), A(2, 11)], bodyColor3s: HEX, scales: SC }, answer: null, reads: 0 };
  const own = {
    viewer: async () => net.me,
    read: async (_c, url, o) => { net.reads++; assert.equal(o.fresh, true, "never from a cache"); assert.equal(url, m.AVATAR_URL); return o.parse(structuredClone(net.raw)); },
    write: async (_c, url, o) => {
      net.sent.push({ url: url.replace("https://avatar.roblox.com", ""), as: o.as, body: o.body });
      if (net.me !== o.as) { net.sent.pop(); return { state: "refused", why: "account", status: 0, retryAfter: null }; } // as core/net does
      const r = await net.answer?.(net.sent.length, url, o);
      if (r !== undefined) return r.state ? r : { state: "done", value: r };
      if (url.endsWith("set-wearing-assets")) net.raw.assets = o.body.assets;
      if (url.endsWith("set-body-colors")) net.raw.bodyColor3s = o.body;
      if (url.endsWith("set-player-avatar-type")) net.raw.playerAvatarType = o.body.playerAvatarType;
      if (url.endsWith("set-scales")) net.raw.scales = o.body;
      return { state: "done", value: { success: true } };
    }, ...over,
  };
  let busy = 0;
  const turn = async (_u, run) => { assert.equal(busy++, 0, "one at a time"); try { return await run(); } finally { busy--; } };
  return { net, c: m.makeChanger(own, turn) };
}
const add = (id, type) => (cur) => ({ ...cur, assets: [...cur.assets, A(id, type)] });
const ids = (l) => l.assets.map((a) => a.id);

test("one item: one request, the whole list, and what is worn is read back", async () => {
  const { net, c } = setup();
  const r = await c.change(ctx, ME, add(3));
  assert.equal(r.state, "done"); assert.deepEqual(ids(r.look), [1, 2, 3]);
  assert.equal(net.sent.length, 1); assert.equal(net.sent[0].as, ME); assert.equal(net.reads, 2);
});
test("an answer we can't read: nothing is ever sent", async () => {
  for (const raw of [null, {}, { errors: [{ code: 0 }] }, { playerAvatarType: "R15", items: [] }, { playerAvatarType: "R15", bodyColor3s: HEX, scales: SC, assets: [{ ...A(1), id: "1" }] }]) {
    const { net, c } = setup(); net.raw = raw;
    const r = await c.change(ctx, ME, add(3));
    assert.equal(r.state, "refused"); assert.match(r.why, /could not be read/); assert.equal(net.sent.length, 0);
    assert.ok("error" in await c.preview(ctx, add(3)));
  }
  const { net, c } = setup({ read: async () => { throw status(500); } });
  assert.equal((await c.change(ctx, ME, add(3))).state, "refused"); assert.equal(net.sent.length, 0);
});
test("another account, or none: nothing is sent", async () => {
  for (const who of [8, null]) { const { net, c } = setup(); net.me = who; const r = await c.change(ctx, ME, add(3)); assert.equal(r.why, m.SWITCHED); assert.equal(net.sent.length, 0); assert.equal(net.reads, 0); }
  const { net, c } = setup(); assert.equal((await c.change(ctx, 0, add(3))).state, "refused"); assert.equal(net.sent.length, 0);
});
test("switched between two requests: the second is not sent", async () => {
  const { net, c } = setup();
  net.answer = (n) => { if (n === 1) net.me = 8; };
  const r = await c.change(ctx, ME, (cur) => ({ ...cur, colors: { ...HEX, headColor3: "#222222" }, scales: { ...SC, height: 0.95 } }));
  assert.equal(r.state, "partly"); assert.equal(r.why, m.SWITCHED); assert.equal(net.sent.length, 1);
});
test("changed elsewhere since the preview: ask again, and never undo the other change", async () => {
  const { net, c } = setup(), shown = await c.preview(ctx, add(3));
  net.raw.assets.push(A(9, 42)); // put on in another tab: our edit still means the same
  const r = await c.change(ctx, ME, add(3), { shown });
  assert.equal(r.state, "done"); assert.deepEqual(ids(r.look), [1, 2, 9, 3]);
  const target = { type: "R15", assets: [A(5)], colors: HEX, scales: SC }, outfit = () => target, second = await c.preview(ctx, outfit);
  net.raw.assets.push(A(10, 43));
  const again = await c.change(ctx, ME, outfit, { shown: second });
  assert.equal(again.state, "changed"); assert.equal(net.sent.length, 1, "nothing sent for the outfit"); assert.ok(again.preview.lines.join().includes("n10"));
  assert.equal((await c.change(ctx, ME, outfit, { shown: again.preview })).state, "done");
});
test("a 200 that says no: refused, and the next step does not run", async () => {
  const { net, c } = setup();
  net.answer = (_n, url) => url.endsWith("set-wearing-assets") ? { success: false, invalidAssetIds: [3] } : undefined;
  let r = await c.change(ctx, ME, (cur) => ({ ...add(3)(cur), scales: { ...SC, height: 0.95 } }));
  assert.equal(r.state, "refused"); assert.match(r.why, /did not wear n3/); assert.equal(net.sent.length, 1, "scales were not sent");
  r = await c.change(ctx, ME, (cur) => ({ ...add(3)(cur), colors: { ...HEX, headColor3: "#222222" } }));
  assert.equal(r.state, "partly"); assert.deepEqual(ids(r.before), [1, 2]); assert.deepEqual(ids(r.target), [1, 2, 3]);
  net.answer = null;
  const back = await c.change(ctx, ME, () => r.before);
  assert.equal(back.state, "done"); assert.equal(net.raw.bodyColor3s.headColor3, "#111111", "gone back");
});
test("4xx is a no; no answer is unknown and is never sent twice", async () => {
  const no = (why, s, body) => ({ state: "refused", why, status: s, retryAfter: null, body }), lost = (s) => ({ state: "unknown", status: s });
  for (const [e, state] of [[no("answer", 403), "refused"], [no("answer", 400, { errors: [{ code: 7, message: "Required meta" }] }), "refused"], [no("rate", 429), "refused"], [no("unchecked", 0), "refused"], [no("cancelled", 0), "refused"], [no("challenge", 403), "refused"], [lost(500), "unknown"], [lost(0), "unknown"], [lost(408), "unknown"]]) {
    const { net, c } = setup(); net.answer = () => e;
    const r = await c.change(ctx, ME, add(3));
    assert.equal(r.state, state, String(e.status)); assert.equal(net.sent.length, 1);
    if (e.status === 400) assert.equal(r.why, "Required meta (code 7)");
  }
});
test("no answer, but it did work: done", async () => {
  const { net, c } = setup();
  net.answer = (_n, _u, o) => { net.raw.assets = o.body.assets; return { state: "unknown", status: 504 }; };
  assert.equal((await c.change(ctx, ME, add(3))).state, "done");
});
test("only what differs is sent; a new body type sends everything, type first", async () => {
  const { net, c } = setup();
  assert.equal((await c.change(ctx, ME, (cur) => cur)).state, "done"); assert.equal(net.sent.length, 0);
  await c.change(ctx, ME, (cur) => ({ ...cur, scales: { ...SC, height: 0.95 } }));
  assert.deepEqual(net.sent.map((s) => s.url), ["/v1/avatar/set-scales"]);
  await c.change(ctx, ME, (cur) => ({ ...cur, type: "R6" }));
  assert.deepEqual(net.sent.slice(1).map((s) => s.url), ["/v1/avatar/set-player-avatar-type", "/v2/avatar/set-body-colors", "/v2/avatar/set-wearing-assets", "/v1/avatar/set-scales"]);
});
test("single requests: built fresh, checked, and v4 needs success: true", async () => {
  const { net, c } = setup(), emotes = m.emoteStep(m.setEmoteSlot(m.emptyEmoteSlots(), 1, { assetId: 5, name: "Wave" }));
  assert.deepEqual(await c.send(ctx, ME, async () => emotes), { state: "done" });
  net.answer = () => ({});
  assert.equal((await c.send(ctx, ME, async () => emotes)).state, "refused", "a 200 without success is a no");
  assert.equal(net.sent.length, 2);
  assert.equal((await c.send(ctx, ME, async () => { throw new Error("down"); })).state, "refused");
  assert.equal((await c.send(ctx, ME, async () => ({ error: "no" }))).why, "no");
  await assert.rejects(c.send(ctx, ME, async () => ({ label: "x", method: "POST", url: "https://economy.roblox.com/v1/purchases/products/1", body: {} })), /blocked/);
  assert.equal(net.sent.length, 2, "none of these left");
});
test("emotes: one row we can't read stops the plan, because saving would empty that slot", () => {
  const ok = { emotes: [{ assetId: 5, assetName: "Wave", position: 1 }] };
  assert.equal(m.readEmotes(ok)[0].assetId, 5); assert.deepEqual(m.readEmotes({ emotes: [] }), m.emptyEmoteSlots());
  for (const x of [null, {}, { emotes: null }, { emotes: [...ok.emotes, { assetId: "6", position: 2 }] }, { emotes: [...ok.emotes, { assetId: 6, position: 9 }] }, { emotes: [...ok.emotes, { assetId: 6, position: 1 }] }]) assert.throws(() => m.readEmotes(x), /could not be read/);
});
