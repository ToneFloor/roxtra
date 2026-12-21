// Equip multiple accessories: correcting the list Roblox's own editor sends. 0.8.0's assertions, unchanged; the page script is now two halves
// (stack.early.ts in the page, look/stacker.ts on our side), joined here the way stack.feature.ts joins them. New checks are at the end.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import * as esbuild from "esbuild";
import { load } from "../kit.mjs";
const g = await load("features/avatar/look/merge.ts"), brain = await load("features/avatar/look/stacker.ts"), GM_EVT = "rx-gm-5c1e83";
const mainBundle = (await esbuild.build({ stdin: { contents: 'import { run } from "./next/src/features/avatar/classic/stack.early"; run();', resolveDir: process.cwd(), loader: "ts" }, bundle: true, format: "iife", write: false })).outputFiles[0].text;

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
  assert.equal(r.find((a) => a.id === 21).meta.order, 11);
  assert.equal(r.find((a) => a.id === 20).meta.order, 10, "kept meta");
  const r2 = g.merge([A(20, { meta: { order: 12 } }), A(30)], [20, 30], [A(30), A(21, { meta: { order: 3 } })], typeOf);
  assert.equal(r2.find((a) => a.id === 21).meta.order, 13, "a lower number from the stale list still goes outermost");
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

test("avatarMain: CSRF cache clears on 200 so identical capped bodies still merge fresh", async () => {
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
  // Both clicks trigger Roblox's identical 3-hat capped request body; without clearing `last`, the 2nd write replayed the 1st.
  const capped = JSON.stringify({ updateTypes: ["UpdateAssets"], avatarDefinition: { updateAvatarModel: { assets: [{ id: 13 }, { id: 14 }, { id: 15 }, { id: 10 }] } } });
  clickCard(14);
  await sandbox.window.fetch("https://avatar.roblox.com/v4/avatar", { method: "PATCH", body: capped });
  await tick();
  clickCard(15);
  await sandbox.window.fetch("https://avatar.roblox.com/v4/avatar", { method: "PATCH", body: capped });
  await tick();
  assert.deepEqual(sent, ["10,11,12,13,15", "10,11,12,13"]);
});

test("avatarMain: 403 CSRF retry replays once and refreshes on retry failure (fetch + XHR)", async () => {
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
  assert.equal(gets, 2, "failed retry triggered refresh()");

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
  assert.equal(gets, 3, "failed XHR retry triggered refresh()");
});

test("avatarMain: latest click wins over an earlier un-saved click and rejected fetch refreshes", async () => {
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

  // Rejected fetch must call refresh() so optimistic state does not stick
  failNext = true;
  await assert.rejects(() => sandbox.window.fetch("https://avatar.roblox.com/v2/avatar/set-wearing-assets", {
    method: "POST",
    body: JSON.stringify({ assets: [{ id: 10, assetType: { id: 11 } }] }),
  }), /offline/);
  await tick();
  assert.equal(gets, 2, "rejected fetch triggered refresh()");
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
