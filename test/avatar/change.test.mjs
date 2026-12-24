// The one writer. Nothing here talks to Roblox: `net` is a stand-in that keeps an avatar and counts what is sent.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const m = await load(null, { code: `export * from "./features/avatar/api/change"; export * from "./features/avatar/look/plan"; export * from "./features/avatar/look/steps"; export * from "./features/avatar/look/emotes"; export { whole } from "./features/avatar/look/diff";` });

const HEX = Object.fromEntries(["head", "torso", "leftArm", "rightArm", "leftLeg", "rightLeg"].map((k) => [k + "Color3", "#111111"]));
const SC = { height: 1, width: 0.9, head: 1, depth: 0.9, proportion: 0.2, bodyType: 0.1 };
const A = (id, type = 8) => ({ id, name: "n" + id, assetType: { id: type, name: "T" + type } });
const ctx = { signal: new AbortController().signal }, ME = 7;
const status = (s, body) => Object.assign(new Error("x"), { status: s, body });

function setup(over = {}) {
  const net = { me: ME, sent: [], slept: [], raw: { playerAvatarType: "R15", assets: [A(1), A(2, 11)], bodyColor3s: HEX, scales: SC }, answer: null, reads: 0 };
  const own = {
    viewer: async (c) => { c.signal.throwIfAborted(); return net.me; }, // a life that ended gets no answers and sends nothing, as in core/net
    read: async (c, url, o) => { c.signal.throwIfAborted(); net.reads++; assert.equal(o.fresh, true, "never from a cache"); assert.equal(o.hidden, true, "a tab out of sight must not keep the turn"); assert.equal(url, m.AVATAR_URL); return o.parse(structuredClone(net.raw)); },
    write: async (c, url, o) => {
      if (c.signal.aborted) return { state: "refused", why: "cancelled", status: 0, retryAfter: null };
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
  return { net, c: m.makeChanger(own, turn, (l) => net.told = l, async (ms) => { net.slept.push(ms); net.onSleep?.(); }) };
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
    assert.equal(r.state, "refused"); assert.match(r.why, /couldn't be read/); assert.equal(net.sent.length, 0);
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
test("the pane is left after the yes: until the first request it stops everything, from then on nothing does", async () => { // breaks if the other requests end with the pane: half an outfit stays on
  const both = (cur) => ({ ...cur, colors: { ...HEX, headColor3: "#222222" }, scales: { ...SC, height: 0.95 } }), pane = () => { const end = new AbortController(); return { signal: end.signal, leave: () => end.abort() }; };
  let { net, c } = setup(), p = pane(); net.answer = p.leave;
  const r = await c.change(p, ME, both); assert.equal(r.state, "done"); assert.equal(net.sent.length, 2); assert.equal(r.look.scales.height, 0.95); assert.ok(net.told, "the other tools hear of it");
  ({ net, c } = setup()); p = pane();
  for (const r of [await c.change(p, ME, both, { still: async () => { p.leave(); return true; } }), await c.change(p, ME, both), await c.send(p, ME, async () => m.colorsStep(HEX))]) assert.deepEqual(r, { state: "refused", why: "Stopped before anything was sent." });
  assert.equal(net.sent.length, 0);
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
test("half of it went through, or it can't be seen: said as it is", async () => { // breaks if a lost answer after a yes counts as "nothing changed", or a plain no as "only part of it worked"
  const both = (cur) => ({ ...add(3)(cur), scales: { ...SC, height: 0.95 } });
  const run = async (answer, edit, blind) => { const { net, c } = setup(); net.answer = (n, url, o) => { const r = answer(n, url, o); if (blind) net.raw = null; return r; }; const r = await c.change(ctx, ME, edit); return [r.state, net.sent.length]; };
  const lost = { state: "unknown", status: 504 }, no = { state: "refused", why: "answer", status: 403, retryAfter: null }, said = { success: false, invalidAssetIds: [3] };
  assert.deepEqual(await run((n) => (n === 2 ? lost : undefined), both), ["partly", 2], "the items are on, the scales got no answer");
  assert.deepEqual(await run(() => no, both, true), ["refused", 1], "a plain no, and the look can't be read");
  assert.deepEqual(await run(() => lost, both, true), ["unknown", 1], "nothing is known");
  assert.deepEqual(await run(() => said, both, true), ["partly", 1], "a yes with a no in it can have done some of it");
  for (const [last, unseen] of [[lost, true], [no, undefined]]) {
    const { net, c } = setup(); net.answer = (n) => { if (n === 1) return undefined; net.raw = null; return last; };
    const r = await c.change(ctx, ME, both); assert.deepEqual([r.state, r.look, r.unseen], ["partly", null, unseen], "after a plain no it is only part of it, after a lost answer maybe all");
  }
  // Roblox can round what it keeps: no answer, and 0.123 comes back as 0.12300000339746475
  const { net, c } = setup(), moved = (cur) => ({ ...cur, assets: cur.assets.map((a) => (a.id === 1 ? { ...a, meta: { version: 1, position: { X: 0.123, Y: 0, Z: 0 } } } : a)) });
  net.answer = (_n, _u, o) => { net.raw.assets = o.body.assets.map((a) => (a.meta ? { ...a, meta: { ...a.meta, position: { X: 0.12300000339746475, Y: 0, Z: 0 } } } : a)); return lost; };
  assert.equal((await c.change(ctx, ME, moved)).state, "done");
});
test("another item with the same name: asked again, by id, and nothing is sent", async () => {
  const { net, c } = setup(), twin = (id) => ({ ...A(id), name: "Red Cap" }), noHats = (cur) => ({ ...cur, assets: cur.assets.filter((a) => a.assetType.id !== 8) });
  net.raw.assets = [twin(1), A(2, 11)];
  const shown = await c.preview(ctx, noHats);
  net.raw.assets = [twin(4), A(2, 11)]; // swapped in another tab
  const r = await c.change(ctx, ME, noHats, { shown });
  assert.equal(r.state, "changed"); assert.equal(net.sent.length, 0); assert.match(r.preview.lines.join(), /Red Cap #4/, "the two questions do not read the same");
  assert.equal((await c.change(ctx, ME, noHats, { shown: r.preview })).state, "done"); assert.deepEqual(net.raw.assets.map((a) => a.id), [2]);
  // the same for an item that would be put on, and for one that would be adjusted
  const wear = (id) => (cur) => ({ ...cur, assets: [...cur.assets, twin(id)] }), move = (id) => (cur) => ({ ...cur, assets: cur.assets.map((a) => (a.id === id ? { ...a, meta: { version: 1, position: { X: 0.1, Y: 0, Z: 0 } } } : a)) });
  for (const [edit, worn] of [[wear, []], [move, [twin(1), twin(4)]]]) {
    const s = setup(); s.net.raw.assets = worn;
    assert.equal((await s.c.change(ctx, ME, edit(4), { shown: await s.c.preview(ctx, edit(1)) })).state, "changed"); assert.equal(s.net.sent.length, 0);
  }
});
test("a 200 with an errors list is a no, for every kind of request", async () => {
  const no = { success: true, errors: [{ code: 5, message: "Not today" }] }, { net, c } = setup(); net.answer = () => no;
  const r = await c.change(ctx, ME, add(3)); assert.equal(r.state, "refused"); assert.equal(r.why, m.errorText(no, "")); assert.match(r.why, /^Not today/);
  const create = m.createOutfitStep("Look", await c.wornNow(ctx)), emotes = m.emoteStep(m.setEmoteSlot(m.emptyEmoteSlots(), 1, { assetId: 5, name: "Wave" }));
  for (const s of [create, m.overwriteOutfitStep(9, "Look", await c.wornNow(ctx)), emotes]) assert.deepEqual(await c.send(ctx, ME, async () => s), { state: "refused", why: m.errorText(no, "") });
  net.answer = () => ({ errors: [] }); assert.equal((await c.send(ctx, ME, async () => create)).state, "done", "an empty list is no error");
});
test("Roblox says yes but the avatar shows no change: said, never done", async () => {
  const yes = () => ({ success: true, invalidAssetIds: [] }), moved = (cur) => ({ ...cur, assets: cur.assets.map((a) => (a.id === 1 ? { ...a, meta: { version: 1, position: { X: 0.1, Y: 0, Z: 0 } } } : a)) });
  for (const [edit, why] of [[add(3), /n3 is not on/], [(cur) => ({ ...cur, assets: cur.assets.slice(1) }), /n1 is still on/], [moved, /n1 is not adjusted/], [(cur) => ({ ...cur, type: "R6" }), /still R15/],
    [(cur) => ({ ...cur, scales: { ...SC, height: 0.95 } }), /body scales/], [(cur) => ({ ...cur, colors: { ...HEX, headColor3: "#222222" } }), /body colors/]]) {
    const { net, c } = setup(); net.answer = yes;
    const r = await c.change(ctx, ME, edit); assert.equal(r.state, "refused", String(why)); assert.match(r.why, why); assert.equal(net.sent.length, 1 + 3 * (edit({ ...net.raw, type: "R15" }).type === "R6"));
  }
  const { net, c } = setup(); net.answer = (_n, url) => (url.endsWith("set-scales") ? yes() : undefined);
  const r = await c.change(ctx, ME, (cur) => ({ ...add(3)(cur), scales: { ...SC, height: 0.95 } }));
  assert.equal(r.state, "partly"); assert.match(r.why, /body scales/); assert.deepEqual(ids(r.look), [1, 2, 3]); assert.deepEqual(ids(r.before), [1, 2]);
});
test("Roblox a moment behind: one more look after 2 seconds, and only then a verdict", async () => {
  const late = () => { const s = setup(); s.net.answer = (_n, _u, o) => { s.net.next = o.body.assets; return { success: true }; }; return s; };
  let { net, c } = late(); net.onSleep = () => { net.raw.assets = net.next; };
  let r = await c.change(ctx, ME, add(3));
  assert.equal(r.state, "done"); assert.deepEqual(ids(r.look), [1, 2, 3]); assert.deepEqual(ids(net.told), [1, 2, 3], "the old look is told to nobody"); assert.deepEqual(net.slept, [2000]); assert.equal(net.sent.length, 1, "looked again, not sent again");
  ({ net, c } = late()); r = await c.change(ctx, ME, add(3));
  assert.equal(r.state, "refused"); assert.equal(net.reads, 3, "before, after, once more"); assert.deepEqual(net.slept, [2000]);
  ({ net, c } = late()); net.onSleep = () => { net.raw = null; }; r = await c.change(ctx, ME, add(3));
  assert.equal(r.state, "refused", "a second look that fails is no proof that it worked");
  ({ net, c } = setup()); await c.change(ctx, ME, add(3)); assert.deepEqual(net.slept, [], "no wait when it shows at once");
});
test("done stays done: rounded by Roblox, changed on the phone meanwhile, or not readable afterwards", async () => {
  let s = setup(); s.net.answer = (_n, _u, o) => { s.net.raw.scales = { ...o.body, height: 0.9512 }; s.net.raw.assets.push(A(9, 42)); return { success: true }; };
  assert.equal((await s.c.change(ctx, ME, (cur) => ({ ...cur, scales: { ...SC, height: 0.95 } }))).state, "done");
  s = setup(); s.net.answer = () => { s.net.raw = null; return { success: true }; };
  assert.deepEqual(await s.c.change(ctx, ME, add(3)), { state: "done", look: null });
});
test("4xx is a no; no answer is unknown and is never sent twice", async () => {
  const no = (why, s, body) => ({ state: "refused", why, status: s, retryAfter: null, body }), lost = (s) => ({ state: "unknown", status: s });
  for (const [e, state] of [[no("answer", 403), "refused"], [no("answer", 400, { errors: [{ code: 7, message: "Required meta" }] }), "refused"], [no("rate", 429), "refused"], [no("unchecked", 0), "refused"], [no("cancelled", 0), "refused"], [no("challenge", 403), "refused"], [lost(500), "unknown"], [lost(0), "unknown"], [lost(408), "unknown"]]) {
    const { net, c } = setup(); net.answer = () => e;
    const r = await c.change(ctx, ME, add(3));
    assert.equal(r.state, state, String(e.status)); assert.equal(net.sent.length, 1);
    if (e.status === 400) assert.match(r.why, /^Required meta\b.*\b7\b/);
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
test("a change of only an item's extras is sent: a face, and back to none", async () => {
  const { net, c } = setup(), face = { version: 1, staticFacialAnimation: true }, set = (meta) => (cur) => m.whole({ ...cur, assets: [A(1), { ...A(2, 79), ...(meta ? { meta } : {}) }] }); net.raw.assets = [A(1), A(2, 79)];
  await c.change(ctx, ME, set(face)); assert.deepEqual(net.sent[0]?.body.assets[1].meta, face);
  assert.equal((await c.change(ctx, ME, set())).state, "done"); assert.equal(net.sent.length, 2); assert.ok(net.sent[1].body.assets.every((a) => !("meta" in a)));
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
  for (const x of [null, {}, { emotes: null }, { emotes: [...ok.emotes, { assetId: "6", position: 2 }] }, { emotes: [...ok.emotes, { assetId: 6, position: 9 }] }, { emotes: [...ok.emotes, { assetId: 6, position: 1 }] }]) assert.throws(() => m.readEmotes(x), /couldn't be read/);
});
