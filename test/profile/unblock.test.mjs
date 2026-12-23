// Bulk unblock. The checks of 0.8.0's test/unit/unblock.test.mjs, then what 0.8.0 got wrong.
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage, load } from "../kit.mjs";
const m = await load("features/profile/unblock/run.ts");

test("0.8.0's checks", async () => {
assert.equal(m.PAGE_SIZE, 50); assert.equal(m.MAX_PAGES, 200); /* was 20: people with more than 1,000 blocked never saw a result */ assert.equal(m.DELAY_MS, 400);

// ── tolerant parsing ──
assert.deepEqual(m.parseIds([1, "2", { userId: 3 }, { id: 4 }, 0, -5, "x", 1.5, null, { name: "n" }]), [1, 2, 3, 4], "only positive safe integers, from ids or objects");
assert.equal(m.parseIds("nope"), null);
assert.deepEqual(m.parseBlockedPage({ blockedUserIds: [5, 6], cursor: "c" }), { ids: [5, 6], cursor: "c" });
assert.deepEqual(m.parseBlockedPage({ blockedUsers: [{ userId: 5 }], nextPageCursor: "n" }), { ids: [5], cursor: "n" });
assert.deepEqual(m.parseBlockedPage({ data: { blockedUserIds: [7], nextCursor: "z" } }), { ids: [7], cursor: "z" }, "nested under data");
assert.deepEqual(m.parseBlockedPage({ data: [8, 9] }), { ids: [8, 9], cursor: null }, "data itself an array");
assert.deepEqual(m.parseBlockedPage({ blockedUserIds: [1], cursor: "" }), { ids: [1], cursor: null }, "empty cursor = last page");
assert.equal(m.parseBlockedPage({ foo: 1 }), null); assert.equal(m.parseBlockedPage(null), null); assert.equal(m.parseBlockedPage("x"), null);
assert.deepEqual(m.parseBlockedPage({ blockedUserIds: [] }), { ids: [], cursor: null }, "an empty list is a valid page");

// ── paging ──
{
  const calls = [];
  const pages = { "": { blockedUserIds: [1, 2], cursor: "a" }, a: { blockedUserIds: [2, 3], cursor: "b" }, b: { blockedUserIds: [4], cursor: "" } };
  const r = await m.readBlockedList(async (c) => { calls.push(c); return pages[c]; });
  assert.deepEqual(r, { ids: [1, 2, 3, 4], complete: true }); assert.deepEqual(calls, ["", "a", "b"], "follows cursors, de-duplicates ids");
  assert.equal(await m.readBlockedList(async () => ({ nope: true })), null, "unreadable first page = null, never an empty list");
  assert.equal(await m.readBlockedList(async () => { throw new Error("x"); }), null);
  const mid = await m.readBlockedList(async (c) => { if (c === "a") throw new Error("x"); return pages[c]; });
  assert.deepEqual(mid, { ids: [1, 2], complete: false }, "later failure: partial and flagged incomplete");
  const loop = await m.readBlockedList(async () => ({ blockedUserIds: [1], cursor: "same" }));
  const invalid = await m.readBlockedList(async () => ({ blockedUserIds: [true, [5], {}] }));
  const paged = await m.readBlockedList(async c => c ? { data: [2] } : { data: [1], nextPageCursor: "a" });
  assert.deepEqual([m.diffAfter([2], loop), invalid, paged?.ids], [null, null, [1, 2]], "A repeated cursor or broken list cannot verify an unblock");
  let n = 0;
  const capped = await m.readBlockedList(async () => ({ blockedUserIds: [++n], cursor: "c" + n }), 3);
  assert.deepEqual(capped, { ids: [1, 2, 3], complete: false }, "page cap: incomplete");
}

// ── the re-read decides what is really unblocked ──
assert.deepEqual(m.diffAfter([1, 2, 3], { ids: [2, 9], complete: true }), { unblocked: [1, 3], stillBlocked: [2] });
assert.equal(m.diffAfter([1], { ids: [], complete: false }), null, "incomplete re-read: nothing may be claimed (an empty incomplete list would otherwise say all unblocked)");
assert.equal(m.diffAfter([1], null), null);

// ── selection = exactly who is on the list, in list order ──
assert.deepEqual(m.resolveSelection([{ id: 3 }, { id: 1 }, { id: 2 }], [2, 3, 99]).map((p) => p.id), [3, 2], "unknown ids are dropped, order follows the list");

// ── run: 0.8.0's own runner is gone: the core's one runner does it now (plan decision 20). Same checks, changed where marked ──
const err = (status, retryAfter = null) => ({ state: "refused", why: status === 429 ? "rate" : "answer", status, retryAfter }), ok = { state: "done", value: {} };
const run = (who, act, onStatus) => m.runBulkUnblock({ signal: new AbortController().signal }, 10, who, act, onStatus, 1);
{
  const order = [], st = [], waits = [];
  const r = await run([1, 2, 2, 3], async (id) => { order.push(id); return id === 2 && order.filter((x) => x === 2).length === 1 ? err(429, 0.01) : ok; },
    (id, s, info) => { if (info) waits.push(info); else st.push(`${id}:${s}`); });
  assert.deepEqual(order, [1, 2, 2, 3], "duplicates removed; 2 retried once after its 429");
  assert.deepEqual(r, { done: [1, 2, 3], failed: [], skipped: [] });
  assert.equal(waits.length, 1, "it says that it waits"); // was: 2 s after a 429 without a time. The core waits 30 s then
  assert.ok(st.indexOf("1:done") < st.indexOf("2:working"), "strictly sequential: 1 is done before 2 starts");
}
{
  let sent = 0;
  const r = await run([1], async () => { sent++; return err(429, 0.01); });
  assert.deepEqual(r.failed, [{ id: 1, status: 429 }]);
  assert.equal(sent, 4, "gives up after three more tries"); // was: 5 requests
}
{
  const hit = [];
  const r = await run([1, 2, 3], async (id) => { hit.push(id); return id === 2 ? err(401) : ok; });
  assert.deepEqual(hit, [1, 2], "401 stops the run: 3 is never attempted");
  assert.deepEqual(r, { done: [1], failed: [{ id: 2, status: 401 }], skipped: [3] });
  const r2 = await run([1, 2], async (id) => id === 1 ? { state: "unknown", status: 500 } : ok);
  assert.deepEqual(r2, { done: [2], failed: [{ id: 1, status: 500 }], skipped: [] }, "a 500 fails that person only");
  const r3 = await run([], async () => { throw new Error("never"); });
  assert.deepEqual(r3, { done: [], failed: [], skipped: [] }, "empty selection acts on nobody");
}
});

const no = (status) => ({ state: "refused", why: "answer", status, retryAfter: null }), done = { state: "done", value: {} };
test("more than 1,000 blocked: the whole list is read, so the result can be told", async () => {
  const r = await m.readBlockedList(async (c) => { const n = Number(c || 0); return { blockedUserIds: Array.from({ length: 50 }, (_, i) => n * 50 + i + 1), cursor: n < 29 ? String(n + 1) : "" }; });
  assert.equal(r.ids.length, 1500); assert.equal(r.complete, true);
  assert.deepEqual(m.diffAfter([1500, 9999], r), { unblocked: [9999], stillBlocked: [1500] });
});
test("Roblox says no in the middle: the earlier ones keep their result, and the reason is the true one", async () => {
  const seen = {}, life = { signal: new AbortController().signal };
  const r = await m.runBulkUnblock(life, 10, [1, 2, 3], async (id) => id === 2 ? no(403) : done, (id, s) => { seen[id] = s; }, 1);
  assert.deepEqual(seen, { 1: "done", 2: "failed", 3: "skipped" });
  assert.equal(m.stopReason(r, null), "Roblox did not allow it, so ROXTRA stopped."); // 0.8.0 said the account could not be checked
  assert.match(m.stopReason({ ...r, failed: [{ id: 2, status: 401 }] }, null), /logged out/);
  assert.equal(m.stopReason({ done: [1], failed: [{ id: 2, status: 500 }], skipped: [] }, null), null);
});
test("Stop: the one being sent ends, nothing more is sent, not even after a wait", async () => {
  const sent = [], stop = new AbortController();
  const r = await m.runBulkUnblock({ signal: stop.signal }, 10, [1, 2, 3], async (id) => { sent.push(id); if (id === 2) { stop.abort(); return { ...no(429), why: "rate", retryAfter: 1 }; } return done; }, undefined, 1);
  assert.deepEqual(sent, [1, 2]); assert.deepEqual(r, { done: [1], failed: [], skipped: [2, 3] });
});
test("two runs at once: the second one sends nothing and says so", async () => {
  const sent = [], life = { signal: new AbortController().signal }, slow = m.runBulkUnblock(life, 10, [1, 2], async (id) => { sent.push(id); return done; }, undefined, 5);
  assert.equal(await m.runBulkUnblock(life, 10, [9], async (id) => { sent.push(id); return done; }), null);
  await slow; assert.deepEqual(sent, [1, 2]);
});
test("names: a lost part of a long list costs only those people's names, and they come by themselves", async (t) => {
  // breaks when one lost request leaves everybody "User 123" in the list you choose from, or until the window is opened again
  const page = fakePage("https://www.roblox.com/my/account#!/privacy"), life = new AbortController(), asked = []; let lost = true, press, rows;
  Object.getPrototypeOf(page.body).replaceChildren = function (...list) { for (const k of this.children) k.remove(); this.kids = []; this.append(...list); };
  globalThis.__t = { person: async (id) => { asked.push(id); if (id === 2 && lost) throw Object.assign(new Error("lost"), { status: 503 }); return id === 3 ? null : { id, name: `n${id}`, displayName: `N${id}` }; }, press: (f) => { press ??= f; }, rows: (f) => { rows = f; } };
  const el = 'el: document.createElement("div"), set() {}', { start } = await load("features/profile/unblock/unblock.feature.ts", { stub: {
    "core/net": 'export const freshViewer = async () => 9, read = async (c, u, o) => o.parse({ blockedUserIds: [1, 2, 3], cursor: "" }), write = 0, sleep = 0;', "core/lookups": "export const person = (c, id) => globalThis.__t.person(id);",
    "ui": `export const button = (o) => { globalThis.__t.press(o.onPress); return { ${el} }; }, enter = async () => {}, mask = (e) => e, mount = (box) => ({ box });`, "ui/flow.shared": 'const el = () => document.createElement("div"); export const emptyState = el, failed = el, noMatch = el, skeleton = el;',
    "ui/forms.shared": `export const checkbox = () => ({ ${el} }), searchField = checkbox;`, "ui/list.shared": `export const list = () => { let now = []; globalThis.__t.rows(() => now.map((p) => p.label)); return { ${el}, items(l) { now = l; }, refresh() {} }; };`,
    "ui/toast.shared": "export const toast = 0;", "ui/window.shared": 'export const confirm = 0, openDialog = () => ({ body: document.createElement("div"), close() {} });',
  } });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const pass = async (ms) => { t.mock.timers.tick(ms); for (let i = 0; i < 9; i++) await new Promise(setImmediate); };
  start({ signal: life.signal, url() {}, place() {}, undo() {} }); press(); await pass(0);
  assert.deepEqual(rows(), ["N1 (@n1)", "User 2", "User 3"]);
  lost = false; await pass(15_000);
  assert.deepEqual([rows(), asked], [["N1 (@n1)", "N2 (@n2)", "User 3"], [1, 2, 3, 2]], "only the lost one is asked for again"); life.abort();
});
