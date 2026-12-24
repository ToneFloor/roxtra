// Equip multiple accessories: correcting the list Roblox's own editor sends. The work is done in two halves
// (stack.early.ts in the page, look/stacker.ts on our side), joined here the way stack.feature.ts joins them. New checks are at the end.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import * as esbuild from "esbuild";
import { load } from "../kit.mjs";
const g = await load("features/avatar/look/merge.ts"), brain = await load("features/avatar/look/stacker.ts"), GM_EVT = "rx-gm-5c1e83";
const mainBundle = (await esbuild.build({ stdin: { contents: 'import { run } from "./src/features/avatar/classic/stack.early"; run();', resolveDir: process.cwd(), loader: "ts" }, bundle: true, format: "iife", write: false })).outputFiles[0].text;

const T = { 1: 8, 2: 8, 3: 8, 4: 47, 10: 11, 11: 11, 20: 67, 21: 67, 30: 42 }; // hats 1-3, waist 4, shirts 10/11, jackets 20/21, face 30
const typeOf = (id) => T[id];
const A = (id, extra = {}) => ({ id, assetType: { id: T[id] ?? 1, name: "t" }, ...extra });
const ids = (l) => l && l.map((a) => a.id).sort((a, b) => a - b).join();

test("a second hat: Roblox swaps hat 1 out, the fix keeps it", () => {
  const truth = [A(1), A(10)];
  assert.equal(ids(g.merge(truth, [1, 10], [A(2), A(10)], typeOf)), "1,2,10");
});
test("a third hat from a stale editor (it still thinks only hat 2 is worn)", () => {
  const truth = [A(1), A(2), A(10)];
  assert.equal(ids(g.merge(truth, [2, 10], [A(3), A(10)], typeOf)), "1,2,3,10");
});
test("Roblox's later own change (a shirt) does not drop the extra hats", () => {
  const truth = [A(1), A(2), A(3), A(10)];
  assert.equal(ids(g.merge(truth, [3, 10], [A(3), A(11)], typeOf)), "1,2,3,11", "shirt replaced, hats kept");
});
test("taking off: a hat the editor knows about", () => {
  const truth = [A(1), A(2), A(3), A(10)];
  assert.equal(ids(g.merge(truth, [3, 10], [A(10)], typeOf)), "1,2,10");
});
test("taking off: a worn extra the editor thinks is off (it 'adds' it) comes off", () => {
  const truth = [A(1), A(2), A(3), A(10)];
  assert.equal(ids(g.merge(truth, [3, 10], [A(1), A(10)], typeOf)), "2,3,10");
});
test("several added (outfit / bundle): untouched", () => {
  assert.equal(g.merge([A(1), A(2)], [2], [A(3), A(11), A(30)], typeOf), null);
});
test("nothing to change: null (Roblox's body is sent as is)", () => {
  const req = [A(1), A(10)];
  assert.equal(g.merge([A(1), A(10)], [1, 10], req, typeOf), null);
});
test("totals respected: at the accessory cap Roblox's own swap is honoured", () => {
  const truth = [A(1), A(2), A(4), A(10)];
  assert.equal(ids(g.merge(truth, [2, 10], [A(3), A(10)], typeOf, [3, 10])), "1,3,4,10", "hat 2 swapped out, hat 1 and waist kept");
});
test("layered: the other jacket stays and the new one goes on top", () => {
  const truth = [A(20, { meta: { order: 10, version: 1 } })];
  const r = g.merge(truth, [20], [A(21, { meta: { order: 10, version: 1 } })], typeOf);
  assert.equal(ids(r), "20,21");
  assert.ok(r.find((a) => a.id === 21).meta.order > 10);
  assert.equal(r.find((a) => a.id === 20).meta.order, 10, "kept meta");
  const r2 = g.merge([A(20, { meta: { order: 12 } }), A(30)], [20, 30], [A(30), A(21, { meta: { order: 3 } })], typeOf);
  assert.ok(r2.find((a) => a.id === 21).meta.order > 12, "a lower number from the stale list still goes outermost");
});
test("layered cap", () => {
  const truth = [A(20, { meta: { order: 1 } })];
  assert.equal(g.merge(truth, [20], [A(21, { meta: { order: 1 } })], typeOf, [10, 1]), null, "over the layered total: Roblox's swap (its own body) goes");
});
test("re-added entries take the request's shape (keys) and keep meta", () => {
  const truth = [{ id: 1, name: "x", assetType: { id: 8, name: "Hat" }, currentVersionId: 5, meta: { position: { X: 1 } } }];
  const r = g.merge(truth, [1], [{ id: 2, meta: undefined }], typeOf);
  assert.deepEqual(r.find((a) => a.id === 1), { id: 1, meta: { position: { X: 1 } } });
});
test("caps from avatar-rules", () => {
  assert.deepEqual(g.caps(null), [10, 10]);
  assert.deepEqual(g.caps({ wearableAssetTypes: [{ id: 8, maxNumber: 3 }, { id: 41, maxNumber: 1 }, { id: 65, maxNumber: 1 }] }), [4, 1]);
});
test("live 2026-12-19: 4 hats worn, add a 5th, take the 5th off -> the other 4 stay", () => {
  const H = { 1: 8, 2: 8, 3: 8, 5: 8, 9: 8, 4: 47 }, ty = (id) => H[id];
  const B = (id) => ({ id, assetType: { id: H[id] } });
  let truth = [B(1), B(2), B(3), B(5), B(4)];
  // Roblox's editor keeps 3 hats: it sends the cone plus two of the old hats
  const add = [{ id: 9 }, { id: 1 }, { id: 2 }, { id: 4 }];
  const m1 = g.merge(truth, [1, 2, 3, 5, 4], add, ty);
  assert.equal(ids(m1), "1,2,3,4,5,9", "all five hats + waist");
  truth = m1; const rv = add.map((a) => a.id); // what Roblox's editor now believes
  const off = [{ id: 1 }, { id: 2 }, { id: 4 }]; // its list minus the cone
  assert.equal(ids(g.merge(truth, rv, off, ty)), "1,2,3,4,5", "only the cone came off");
  // and a later stale write adding another accessory (a 2nd waist item): it stacks, the 4 hats and the first waist item stay
  H[6] = 47;
  assert.equal(ids(g.merge(g.merge(truth, rv, off, ty), [1, 2, 4], [{ id: 1 }, { id: 2 }, { id: 6 }], ty)), "1,2,3,4,5,6");
});
test("live 2026-12-19: 7 hats worn, take-off click on one, Roblox sends its own capped 3-hat list -> only that hat comes off", () => {
  const H = { 11: 8, 12: 8, 13: 8, 14: 8, 15: 8, 16: 8, 17: 8, 4: 47, 10: 11 }, ty = (id) => H[id];
  const truth = [11, 12, 13, 14, 15, 16, 17, 4, 10].map((id) => ({ id, assetType: { id: H[id] } }));
  const rv = truth.map((a) => a.id);
  const req = [{ id: 13 }, { id: 16 }, { id: 17 }, { id: 4 }, { id: 10 }]; // still has the clicked 16, four other hats gone
  assert.equal(ids(g.merge(truth, rv, req, ty, [10, 10], 16)), "4,10,11,12,13,14,15,17", "clicked hat off, the six others stay");
  assert.equal(ids(g.merge(truth, rv, req, ty)), "4,10,11,12,13,14,15,16,17", "no click known: at most one accessory may go, so none do");
  assert.equal(ids(g.merge(truth.filter((a) => a.id !== 16), rv.filter((id) => id !== 16), [{ id: 16 }, { id: 11 }, { id: 4 }, { id: 10 }], ty, [10, 10], 16)), "4,10,11,12,13,14,15,16,17", "click on an unworn hat: added, nothing dropped");
});

function bootMain(handler, { side = true, answer = (v) => v } = {}) {
  const docLs = new Map(), winLs = new Map(), events = [];
  const add = (m, t, fn) => { const l = m.get(t) ?? []; l.push(fn); m.set(t, l); };
  const fire = (m, t, e) => { for (const fn of [...(m.get(t) ?? [])]) fn(e); };
  class FakeXHR {
    constructor() { this.readyState = 0; this.status = 0; this.responseType = ""; this.responseText = ""; this.response = null; this._ls = new Map(); }
    addEventListener(t, fn, opts) { const l = this._ls.get(t) ?? []; l.push([fn, !!opts?.once]); this._ls.set(t, l); }
    _emit(t) {
      const l = this._ls.get(t) ?? [];
      this._ls.set(t, l.filter(([, once]) => !once));
      for (const [fn] of l) fn.call(this);
      this["on" + t]?.();
    }
    open(method, url) { this._m = method; this._u = url; }
    send(body) {
      Promise.resolve(handler(this._m, this._u, body)).then((r) => {
        this.status = r.status; this.response = this.responseText = JSON.stringify(r.json ?? {}); this.readyState = 4;
        this._emit("readystatechange"); this._emit("load"); this._emit("loadend");
      }, () => {
        this.status = 0; this.readyState = 4;
        this._emit("readystatechange"); this._emit("error"); this._emit("loadend");
      });
    }
  }
  const sandbox = {
    URL, Request, Date, setTimeout, clearTimeout,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
    location: { href: "https://www.roblox.com/my/avatar" },
    XMLHttpRequest: FakeXHR,
    addEventListener: (t, fn) => add(winLs, t, fn),
    document: {
      visibilityState: "visible",
      addEventListener: (t, fn) => add(docLs, t, fn),
      dispatchEvent: (e) => { events.push(e); fire(docLs, e.type, e); },
    },
    fetch: async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const method = String(init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
      const body = init?.body ?? (input instanceof Request && method !== "GET" ? await input.clone().text() : undefined);
      const r = await handler(method, url, body);
      const text = JSON.stringify(r.json ?? {});
      const mk = () => ({ status: r.status, json: async () => JSON.parse(text), text: async () => text, clone: () => mk() });
      return mk();
    },
  };
  sandbox.window = sandbox;
  vm.runInNewContext(mainBundle, sandbox);
  const seen = [], say = (detail) => sandbox.document.dispatchEvent(new sandbox.CustomEvent(GM_EVT + "-x", { detail }));
  const stacker = brain.makeStacker({ seen: (s) => seen.push(s), reread: async () => { const r = await handler("GET", "https://avatar.roblox.com/v2/avatar/avatar"); return r.status === 200 ? r.json.assets : null; } });
  if (side) sandbox.document.addEventListener(GM_EVT + "-p", (e) => {
    const m = brain.readMessage(e.detail);
    if (!m) return;
    if (!("b" in m)) return stacker.heard(m);
    void Promise.resolve(stacker.ask(m.n, m.b)).then(answer).then((b) => say(JSON.stringify({ n: m.n, b })));
  });
  if (side !== "never") say("on");
  const clickCard = (id) => stacker.clicked(id);
  return { sandbox, events, clickCard, seen, stacker, say };
}
const tick = () => new Promise((r) => setTimeout(r, 15));

test("two presses with the same capped body: the second is planned anew", async () => {
  const hatIds = [11, 12, 13, 14, 15];
  let server = [...hatIds.map((id) => ({ id, assetType: { id: 8 } })), { id: 10, assetType: { id: 11 } }];
  const sent = [];
  const { sandbox, clickCard } = bootMain((method, url, body) => {
    if (method === "GET") return { status: 200, json: { assets: server } };
    const req = JSON.parse(body);
    sent.push(req.avatarDefinition.updateAvatarModel.assets.map((a) => a.id).sort((a, b) => a - b).join());
    server = req.avatarDefinition.updateAvatarModel.assets.map((a) => ({ id: a.id, assetType: { id: a.id === 10 ? 11 : 8 } }));
    return { status: 200, json: {} };
  });
  await sandbox.window.fetch("https://avatar.roblox.com/v2/avatar/avatar");
  await tick();
  // Both clicks trigger Roblox's identical 3-hat capped request body: the second must not get the answer of the first.
  const capped = JSON.stringify({ updateTypes: ["UpdateAssets"], avatarDefinition: { updateAvatarModel: { assets: [{ id: 13 }, { id: 14 }, { id: 15 }, { id: 10 }] } } });
  clickCard(14);
  await sandbox.window.fetch("https://avatar.roblox.com/v4/avatar", { method: "PATCH", body: capped });
  await tick();
  clickCard(15);
  await sandbox.window.fetch("https://avatar.roblox.com/v4/avatar", { method: "PATCH", body: capped });
  await tick();
  assert.deepEqual(sent, ["10,11,12,13,15", "10,11,12,13"]);
});

test("a 403 retry replays once and refreshes on retry failure (fetch + XHR)", async () => {
  const server = [{ id: 1, assetType: { id: 8 } }, { id: 10, assetType: { id: 11 } }];
  let gets = 0, step = 0;
  const sent = [];
  const { sandbox, clickCard } = bootMain((method, url, body) => {
    if (method === "GET") { gets++; return { status: 200, json: { assets: server } }; }
    sent.push(JSON.parse(body).assets.map((a) => a.id).sort((a, b) => a - b).join());
    step++;
    if (step === 1 || step === 3) return { status: 403, json: {} };
    return { status: 400, json: { success: false } };
  });
  await sandbox.window.fetch("https://avatar.roblox.com/v2/avatar/avatar");
  await tick();
  const body = JSON.stringify({ assets: [{ id: 2, assetType: { id: 8 } }, { id: 10, assetType: { id: 11 } }] });
  clickCard(2);
  const r1 = await sandbox.window.fetch("https://avatar.roblox.com/v2/avatar/set-wearing-assets", { method: "POST", body });
  assert.equal(r1.status, 403);
  const r2 = await sandbox.window.fetch("https://avatar.roblox.com/v2/avatar/set-wearing-assets", { method: "POST", body });
  assert.equal(r2.status, 400);
  await tick();
  assert.deepEqual(sent, ["1,2,10", "1,2,10"], "fetch retry replayed merged list");
  assert.equal(gets, 2, "after a failed retry what is worn is read again");

  // Same flow over XHR where caller retries inside onload (before loadend)
  clickCard(2);
  await new Promise((resolve) => {
    const x1 = new sandbox.XMLHttpRequest();
    x1.open("POST", "https://avatar.roblox.com/v2/avatar/set-wearing-assets");
    x1.onload = () => {
      const x2 = new sandbox.XMLHttpRequest();
      x2.open("POST", "https://avatar.roblox.com/v2/avatar/set-wearing-assets");
      x2.onloadend = () => resolve();
      x2.send(body);
    };
    x1.send(body);
  });
  await tick();
  assert.deepEqual(sent.slice(2), ["1,2,10", "1,2,10"], "XHR retry inside onload replayed merged list");
  assert.equal(gets, 3, "the same over XHR");
});

test("the latest click wins over an earlier un-saved click and rejected fetch refreshes", async () => {
  const server = [{ id: 1, assetType: { id: 8 } }, { id: 2, assetType: { id: 8 } }, { id: 10, assetType: { id: 11 } }];
  let gets = 0, failNext = false;
  const sent = [];
  const { sandbox, clickCard } = bootMain((method, url, body) => {
    if (method === "GET") { gets++; return { status: 200, json: { assets: server } }; }
    if (failNext) { failNext = false; return Promise.reject(new Error("offline")); }
    sent.push(JSON.parse(body).assets.map((a) => a.id).sort((a, b) => a - b).join());
    return { status: 200, json: { success: true } };
  });
  await sandbox.window.fetch("https://avatar.roblox.com/v2/avatar/avatar");
  await tick();
  // Un-saved click on worn hat 1 followed by real click on new hat 3: hat 3 must be added, hat 1 must stay.
  clickCard(1);
  clickCard(3);
  await sandbox.window.fetch("https://avatar.roblox.com/v2/avatar/set-wearing-assets", {
    method: "POST",
    body: JSON.stringify({ assets: [{ id: 3, assetType: { id: 8 } }, { id: 10, assetType: { id: 11 } }] }),
  });
  await tick();
  assert.deepEqual(sent, ["1,2,3,10"]);

  // A lost save is never taken as worn: read again
  failNext = true;
  await assert.rejects(() => sandbox.window.fetch("https://avatar.roblox.com/v2/avatar/set-wearing-assets", {
    method: "POST",
    body: JSON.stringify({ assets: [{ id: 10, assetType: { id: 11 } }] }),
  }), /offline/);
  await tick();
  assert.equal(gets, 2, "a lost save: read again");
});

// ── new ──
const WEAR = "https://avatar.roblox.com/v2/avatar/set-wearing-assets", READ = "https://avatar.roblox.com/v2/avatar/avatar";
const hats = [{ id: 1, assetType: { id: 8 } }, { id: 10, assetType: { id: 11 } }], second = JSON.stringify({ assets: [{ id: 2, assetType: { id: 8 } }, { id: 10, assetType: { id: 11 } }] });
const idsOf = (b) => JSON.parse(b).assets.map((a) => a.id).sort((a, c) => a - c).join();
const roblox = (sent, over = {}) => (method, _url, body) => { if (method === "GET") return over.read ?? { status: 200, json: { assets: hats } }; sent.push(body); return { status: 200, json: { success: true } }; };

test("setting off, or our side not there: Roblox's own save goes out unchanged and at once", async () => {
  const sent = [], { sandbox } = bootMain(roblox(sent), { side: "never" }), t = Date.now();
  await sandbox.window.fetch(READ); await sandbox.window.fetch(WEAR, { method: "POST", body: second });
  assert.equal(sent[0], second); assert.ok(Date.now() - t < 300);
});
test("our side is silent: after a second Roblox's own save goes out unchanged", async () => {
  const sent = [], { sandbox } = bootMain(roblox(sent), { side: false }), t = Date.now();
  await sandbox.window.fetch(WEAR, { method: "POST", body: second });
  assert.equal(sent[0], second); assert.ok(Date.now() - t >= 950 && Date.now() - t < 1600);
});
test("our answer comes too late: Roblox's own save went, and what is worn is read again", async () => {
  const sent = [], { sandbox, stacker } = bootMain(roblox(sent), { answer: (b) => new Promise((go) => setTimeout(() => go(b), 1200)) });
  await sandbox.window.fetch(READ); await tick(); stacker.clicked(2);
  await sandbox.window.fetch(WEAR, { method: "POST", body: second });
  assert.deepEqual(sent, [second]); await new Promise((r) => setTimeout(r, 300)); assert.equal(sent.length, 1, "never sent twice");
});
test("what is worn can't be read: nothing is corrected", async () => {
  for (const read of [{ status: 500, json: {} }, { status: 200, json: { assets: null } }]) {
    const sent = [], { sandbox } = bootMain(roblox(sent, { read }));
    await sandbox.window.fetch(WEAR, { method: "POST", body: second });
    assert.equal(sent[0], second);
  }
});
test("Roblox's first read before our side was ready still counts", async () => {
  const sent = [], { sandbox, say, stacker } = bootMain(roblox(sent), { side: "never" });
  await sandbox.window.fetch(READ); await tick();
  sandbox.document.addEventListener(GM_EVT + "-p", (e) => { const m = brain.readMessage(e.detail); if (!("b" in m)) stacker.heard(m); else say(JSON.stringify({ n: m.n, b: stacker.ask(m.n, m.b) })); });
  say("on"); stacker.clicked(2);
  await sandbox.window.fetch(WEAR, { method: "POST", body: second });
  assert.equal(idsOf(sent[0]), "1,2,10");
});
test("a change made by ROXTRA is built on, and the editor's marks are known to be wrong", async () => {
  const sent = [], { sandbox, stacker, seen } = bootMain(roblox(sent));
  await sandbox.window.fetch(READ); await tick();
  stacker.own([...hats, { id: 3, assetType: { id: 8 } }]);
  assert.deepEqual(seen.at(-1), { ids: [1, 10, 3], stale: true, fixed: false });
  stacker.clicked(2); await sandbox.window.fetch(WEAR, { method: "POST", body: second });
  assert.equal(idsOf(sent[0]), "1,2,3,10");
});
test("other addresses are never touched; strange messages are dropped", async () => {
  const sent = [], { sandbox } = bootMain((m, u, b) => { sent.push([m, u, b]); return { status: 200 }; });
  await sandbox.window.fetch("https://evil.example/v4/avatar", { method: "PATCH", body: "x" });
  await sandbox.window.fetch("https://avatar.roblox.com/v3/outfits/create", { method: "POST", body: "y" });
  assert.deepEqual(sent.map((s) => s[2]), ["x", "y"]);
  for (const d of [null, 5, "", "{", "[]", '{"n":"1","u":"","b":""}', '{"k":2,"n":1,"u":"v4/avatar","s":"200","t":"","x":true}', '{"k":3,"n":1,"u":"","s":200,"t":"","x":true}']) assert.equal(brain.readMessage(d), null);
});

// ── the known faults: each check fails when an accessory the user did not press comes off, or a pressed one comes back ──
const hatsFrom = (n, from = 101) => Array.from({ length: n }, (_, i) => ({ id: from + i, assetType: { id: 8 } })), hatOr = (id) => T[id] ?? 8;
test("more worn than the total: a shirt or a swap leaves the extra hats on", () => {
  const worn = [...hatsFrom(12), A(10)], all = worn.map((a) => a.id);
  assert.equal(ids(g.merge(worn, all, [{ id: 101 }, { id: 102 }, { id: 11 }], hatOr, [10, 10], 11)), ids([...hatsFrom(12), A(11)]));
  const swapped = g.merge(worn, [101, 102, 10], [{ id: 101 }, { id: 1 }, { id: 10 }], hatOr, [10, 10], 1);
  assert.equal(ids(swapped), ids([...hatsFrom(12).filter((a) => a.id !== 102), A(1), A(10)]));
});
test("full, and the editor swaps nothing: what is worn stays, without the new one", () => {
  const worn = hatsFrom(10);
  assert.equal(ids(g.merge(worn, [101, 102], [{ id: 1 }, { id: 101 }, { id: 102 }], hatOr, [10, 10], 1)), ids(worn));
});
test("a press on an item that only the editor takes for worn puts it on, and nothing else comes off", () => {
  const worn = hatsFrom(3), press = (typeOf, cap = [10, 10], list = worn) => g.merge(list, [102, 2, 103], [{ id: 102 }], typeOf, cap, 2);
  assert.equal(ids(press(hatOr)), "2,101,102,103", "hat 103 is missing in the request too: the editor only cut its list");
  assert.equal(ids(press(hatOr, [3, 10])), "101,102,103", "full: what is worn stays");
  assert.equal(ids(press((id) => (id === 2 ? undefined : 8))), "101,102,103", "of an unknown kind: what is worn stays");
  assert.equal(g.merge(worn, [102, 2], [{ id: 3 }, { id: 1 }], hatOr, [10, 10], 2), null, "an outfit right after the press goes out as it is");
  const jacket = press((id) => (id === 2 ? 67 : 8))[0];
  assert.equal(jacket.id, 2); assert.equal(typeof jacket.meta.order, "number", "without an order Roblox refuses the whole list");
});
test("hats 1 and 2 on, an editor with three places: 3, 4, 2 off, 3 off, 6, then 2 again", async () => {
  const hats = (...l) => JSON.stringify({ assets: l.map((id) => ({ id, assetType: { id: 8 } })) }), s = brain.makeStacker({ now: () => 0, seen() {}, reread: async () => null });
  s.heard({ k: 1, n: 1, u: "v2/avatar/avatar", s: 200, t: hats(1, 2), x: false });
  let n = 1, sentLast;
  for (const [id, ...request] of [[3, 3, 1, 2], [4, 4, 3, 1], [2, 2, 4, 3], [3, 2, 4], [6, 6, 2, 4], [2, 6, 4]]) {
    s.clicked(id); n++;
    const out = await s.ask(n, hats(...request));
    sentLast = out ?? hats(...request);
    s.heard({ k: 2, n, u: "v4/avatar", s: 200, t: "{}", x: out !== null });
  }
  assert.equal(idsOf(sentLast), "1,2,4,6");
});
const bare = (...l) => JSON.stringify({ assets: l.map((id) => ({ id, assetType: { id: T[id] } })) }), heard = (k, n, s, assets, x = false) => ({ k, n, u: READ.slice(27), s, t: JSON.stringify(assets ? { assets } : { success: true }), x });
test("a save that went out as Roblox made it uses up the press and moves the editor's belief", async () => {
  let list = null; const s = brain.makeStacker({ now: () => 0, seen() {}, reread: async () => list });
  s.heard(heard(1, 1, 200, [A(1), A(10)])); list = null; await s.reread(); s.clicked(2);
  assert.equal(await s.ask(2, bare(2, 10)), null); list = [A(2), A(10)]; s.heard(heard(2, 2, 200)); await tick();
  assert.equal(s.ask(3, bare(2, 10)), null, "an adjustment: the old press takes nothing off");
  s.heard(heard(2, 3, 200)); s.own([A(1), A(2), A(10)]);
  assert.equal(idsOf(s.ask(4, bare(3, 10))), "1,2,3,10", "against the belief [1, 10] only hat 1 would count as dropped, and hat 2 as unknown");
  assert.equal(idsOf(s.ask(5, bare(10))), "1,2,10", "hat 3 comes off: it is what the editor sent last");
});
test("a press between a 403 and the repeat is kept for its own save", async () => {
  const hats = (...l) => JSON.stringify({ assets: l.map((id) => ({ id, assetType: { id: 8 } })) }), ids = (b) => JSON.parse(b).assets.map((a) => a.id).sort((a, b) => a - b).join();
  const s = brain.makeStacker({ now: () => 0, seen() {}, reread: async () => null }), saved = (n, status) => s.heard({ k: 2, n, u: "v2/avatar/set-wearing-assets", s: status, t: "{}", x: true });
  s.heard({ k: 1, n: 1, u: "v2/avatar/avatar", s: 200, t: hats(1, 2, 3, 4, 5, 6, 7), x: false });
  s.clicked(8);
  const first = await s.ask(2, hats(8, 1, 2));
  s.clicked(1); saved(2, 403);
  assert.equal(await s.ask(3, hats(8, 1, 2)), first, "the repeat gets the answer of the first time");
  saved(3, 200);
  assert.equal(ids(await s.ask(4, hats(8, 1, 2))), "2,3,4,5,6,7,8", "the press takes hat 1 off");
  saved(4, 200);
  assert.equal(ids(await s.ask(5, hats(8, 1, 2))), "2,3,4,5,6,7,8", "and is used up then");
});
test("a press on another worn hat between a 403 and the repeat: only that one comes off, and the hat pressed before stays", async () => {
  const s = brain.makeStacker({ now: () => 0, seen() {}, reread: async () => null }), hats = (...l) => JSON.stringify({ assets: l.map((id) => ({ id, assetType: { id: 8 } })) }), saved = (n, status) => s.heard({ k: 2, n, u: "v2/avatar/set-wearing-assets", s: status, t: "{}", x: true });
  s.heard({ k: 1, n: 1, u: "v2/avatar/avatar", s: 200, t: hats(1, 2, 3, 4, 5, 6, 7), x: false }); s.clicked(8);
  const first = s.ask(2, hats(8, 1, 2)); saved(2, 403); s.clicked(5);
  assert.equal(s.ask(3, hats(8, 1, 2)), first); saved(3, 200);
  assert.equal(idsOf(s.ask(4, hats(5, 8, 1))), "1,2,3,4,6,7,8");
});
test("two quick presses in one save, the last on an item only the editor takes for worn: both go on, nothing comes off", () => {
  const worn = hatsFrom(4, 1), press = (cap, list = worn, request = [9, 1, 2]) => g.merge(list, [1, 2, 5], request.map((id) => ({ id })), () => 8, cap, 5, [9]);
  assert.deepEqual(press([10, 10]).map((a) => a.id), [5, 9, 1, 2, 3, 4]);
  assert.equal(ids(press([5, 10])), "1,2,3,4,5", "one place left: the pressed one gets it");
  assert.equal(ids(press([4, 10])), "1,2,3,4", "full: what is worn stays");
  assert.equal(ids(press([10, 10], worn, [4, 1, 2])), "1,2,3,4,5", "the new one is worn already");
  const kind = (id) => ({ 9: 11, 10: 11 })[id] ?? 8;
  assert.equal(ids(g.merge([...worn, A(10)], [1, 2, 5, 10], [{ id: 9 }, { id: 1 }, { id: 2 }], kind, [10, 10], 5, [9])), "1,2,3,4,5,9", "a shirt still replaces the shirt");
  const s = brain.makeStacker({ now: () => 0, seen() {}, reread: async () => null }), body = (...l) => JSON.stringify({ assets: l.map((id) => ({ id, assetType: { id: 8 } })) });
  s.heard({ k: 1, n: 1, u: "v2/avatar/avatar", s: 200, t: body(1, 2, 5), x: false }); s.own(worn); s.clicked(9); s.clicked(5);
  assert.equal(idsOf(s.ask(2, body(9, 1, 2))), "1,2,3,4,5,9");
});
test("quick presses in one save, whatever the last one was on: every new item that was pressed goes on", () => {
  const press = (request, pressed, cap = [10, 10], typeOf = () => 8) => ids(g.merge(hatsFrom(2, 1), [1, 2], request.map((id) => ({ id })), typeOf, cap, pressed, [7, 9]));
  assert.equal(press([5, 9, 1], 5), "1,2,5,9"); assert.equal(press([7, 5, 9], 5), "1,2,5,7,9");
  assert.equal(ids(g.merge(hatsFrom(3, 1), [1, 2], [{ id: 9 }, { id: 2 }], () => 8, [10, 10], 1, [9])), "2,3,9", "the last press takes hat 1 off");
  assert.equal(press([5, 9, 1, 2], 5, [3, 10]), "1,2,5", "one place left: the pressed one gets it");
  assert.equal(press([5, 9, 1], 5, [10, 10], (id) => (id > 2 ? 88 : 8)), "1,2,5,9", "makeup has several places");
});
test("two worn hats pressed quickly, one save: both come off; what the editor only cut from its list stays", () => {
  const press = (n, believed, request, pressed, ...earlier) => { const asked = request.map((id) => ({ id })); return ids(g.merge(hatsFrom(n, 1), believed, asked, () => 8, [10, 10], pressed, earlier) ?? asked); };
  assert.equal(press(3, [1, 2, 3], [3], 2, 1), "3"); assert.equal(press(3, [1, 3], [3, 2], 2, 1), "3", "the editor did not know hat 2");
  assert.equal(press(7, [1, 2, 3, 4, 5, 6, 7], [3], 2, 1), "3,4,5,6,7", "4 to 7 were cut");
  assert.equal(press(3, [1, 2, 3], [1, 3], 2, 1, 1), "1,3", "pressed twice: the editor still has it");
  assert.equal(press(3, [1, 2, 3], [9, 3], 2, 1, 9), "3,9", "something new comes, and only pressed ones are missing");
  assert.equal(press(4, [1, 2, 3, 4], [9, 3], 2, 1, 9), "1,3,4,9", "hat 4 is missing too, a swap or a cut: only the last press takes off");
  const s = brain.makeStacker({ now: () => 0, seen() {}, reread: async () => null });
  s.heard(heard(1, 1, 200, hatsFrom(5, 1))); s.clicked(1); s.clicked(2);
  assert.equal(idsOf(s.ask(2, JSON.stringify({ assets: [{ id: 3 }] }))), "3,4,5", "the stacker knows both presses");
  s.heard(heard(2, 2, 200, null, true)); s.clicked(4);
  assert.equal(idsOf(s.ask(3, JSON.stringify({ assets: [{ id: 3 }] }))), "3,5");
});
test("an item ROXTRA took off, still in the editor's list, stays off when another is pressed; what it had replaced stays on", () => {
  const after = (first, tried, request, ...pressed) => { // the editor read `tried`, then ROXTRA went back to `first`
    const s = brain.makeStacker({ now: () => 0, seen() {}, reread: async () => null });
    s.heard(heard(1, 1, 200, first)); s.own(tried); s.heard(heard(1, 2, 200, tried)); s.own(first);
    pressed.forEach((id) => s.clicked(id));
    return idsOf(s.ask(3, bare(...request)) ?? bare(...request));
  };
  assert.equal(after([A(1)], [A(2), A(1)], [3, 2, 1], 3), "1,3");
  assert.equal(after([A(1)], [A(2), A(1)], [4, 3, 2, 1], 3, 4), "1,3,4", "both pressed ones go on");
  assert.equal(after([A(1), A(10)], [A(1), A(11)], [3, 1, 11], 3), "1,3,10", "the shirt it had replaced");
});
const editor = (...worn) => { // presses, then a save: the ids that go out, in their order
  const s = brain.makeStacker({ now: () => 0, seen() {}, reread: async () => null }); let n = 1;
  const read = (...l) => s.heard(heard(1, n++, 200, l.map((id) => A(id, { assetType: { id: 8 } })))), own = (...l) => s.own(l.map((id) => A(id, { assetType: { id: 8 } })));
  read(...worn);
  const save = (pressed, ...request) => { pressed.forEach((id) => s.clicked(id)); const out = s.ask(n, JSON.stringify({ assets: request.map((id) => ({ id, assetType: { id: 8 } })) })); s.heard(heard(2, n++, 200, null, out !== null)); return out ? JSON.parse(out).assets.map((a) => a.id).join() : null; };
  return { read, own, save };
};
test("several items ROXTRA took off, still in the editor's list, are no outfit", () => {
  const e = editor(1); assert.equal(e.save([5], 5, 1), null);
  e.own(1); e.own(5, 6, 7, 1); e.read(5, 6, 7, 1); e.own(1);
  assert.equal(e.save([5], 6, 7, 1), "5,1");
  const f = editor(1, 6, 7); f.save([6], 1, 7); f.save([7], 1);
  assert.equal(f.save([1], 6, 7), null, "the editor has saved since that read: an outfit");
});
test("a press and an outfit in one save: the outfit goes out as Roblox made it", () => {
  assert.equal(editor(1, 2, 10).save([1], 11, 20, 30, 40), null);
  assert.equal(editor(1, 2, 10).save([9], 9, 11, 20, 30), null);
});
test("a worn hat pressed twice in one save stays; once takes it off, even if the editor still sends it", () => {
  assert.equal(editor(1, 2, 3).save([1, 2, 1], 1, 3), null); assert.equal(editor(1, 2, 3).save([1, 1], 1, 2, 3), null);
  assert.equal(editor(1, 2, 3, 4).save([1, 2, 1], 3), "1,3,4", "the editor cut its list");
  assert.equal(editor(1, 2, 3).save([1], 1, 2, 3), "2,3"); assert.equal(editor(1, 2, 3).save([1, 1, 1], 2, 3), null);
});
test("a worn hat off, then a new one on, in one save: both count, in either order", () => {
  assert.equal(editor(1, 2, 3).save([1, 9], 9, 2, 3), null); assert.equal(editor(1, 2, 3).save([9, 1], 9, 2, 3), null);
  assert.equal(editor(1, 2, 3, 4).save([1, 9], 9, 2, 3), "9,1,2,3,4", "hat 4 is missing too: a swap or a cut");
});
test("two quick presses on jackets: each on a layer of its own, the last press outermost", () => {
  const out = g.merge([A(20, { meta: { order: 10 } })], [20, 21], [A(22, { meta: { order: 10 } }), A(20, { meta: { order: 10 } })], () => 67, [10, 10], 21, [22]);
  assert.deepEqual(out.map((a) => [a.id, a.meta.order]), [[21, 12], [22, 11], [20, 10]]);
});
test("a press over the total takes one off: of the same type first, the one worn longest", () => {
  const ten = hatsFrom(10, 1), all = ten.map((a) => a.id), press = (typeOf) => ids(g.merge(ten, all, [{ id: 20 }, { id: 1 }, { id: 2 }], typeOf, [10, 9], 20));
  assert.equal(press(() => 8), "1,2,3,4,5,6,7,8,9,20");
  assert.equal(press((id) => (id > 8 && id < 11 ? 47 : 8)), "1,2,3,4,5,6,7,9,10,20", "the waist items stay");
  assert.equal(press((id) => (id === 20 ? 47 : 8)), "1,2,3,4,5,6,7,8,9,20", "none of its type is left out: another one");
});
test("avatar-rules whose list is no list count as no rules", () => { assert.deepEqual(g.caps({ wearableAssetTypes: { a: 1 } }), [10, 10]); assert.deepEqual(g.caps({ wearableAssetTypes: [null, 5, { id: 8, maxNumber: 2 }] }), [2, 10]); });
