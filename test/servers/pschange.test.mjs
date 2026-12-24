// The one way ROXTRA changes a private server: nothing without a yes, a renewal only at the price that was shown, and never twice by itself.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";
fakeChrome(); fakePage("https://www.roblox.com/games/2/x");
const { changeServer, settingsReady } = await load(null, { code: `export { changeServer } from "./features/servers/private/change"; export { settingsReady } from "./core/settings/store";` });
await settingsReady();
const { alone } = await load("features/servers/private/io.ts");
const M = await load(null, { code: `export { ledger, paymentOf } from "./features/catalog-buying/buy/record"; export { createGate } from "./features/catalog-buying/buy/gate";` });
const { seenServer } = await load("features/servers/private/details.ts");
const { arrangePrivate, openPrivate } = await load("features/servers/private/saved.ts");

const ps = (sub = {}, o = {}) => ({ id: 9, name: "Hangout", active: true, link: "L", joinCode: "", game: { id: 1, name: "Obby", rootPlaceId: 2 }, friendsAllowed: false, users: [], ...o,
  sub: { active: false, expired: true, expirationDate: "2026-01-01T00:00:00Z", price: 100, canRenew: true, insufficient: false, priceChanged: false, ...sub } });
const live = ps({ active: true, expired: false }), renew = { kind: "renew", on: true };
/** `reads`: what Roblox shows, one after another (the last one stays). "gone": can't be read. `pays`: what the gate answers. */
function world({ reads = [ps()], says = [true], pays = [{ kind: "bought" }], write = { state: "done", value: {} }, allowed = () => true, gate = true, waiting = null } = {}) {
  const log = { asked: [], writes: [], orders: [], proven: 0, reads: 0 }, next = (l) => l.length > 1 ? l.shift() : l[0];
  const io = {
    async read() { log.reads++; const r = next(reads); if (r === "gone") throw new Error("no answer"); return r; },
    async confirm(d) { log.asked.push(d); return next(says); },
    async write(r, as) { log.writes.push([r.url, r.body, as]); return write; },
    async gate() {
      if (!gate) throw new Error("Not ready. Nothing was paid.");
      return { async pay(o, again) { log.orders.push([o, again]); return next(pays); }, async open() { return waiting; }, async paid() { return false; }, async proven() { log.proven++; } };
    },
    allowed, alone: (_, run) => run(),
  };
  return { io, log };
}

test("a plain change: asked once, sent once, as the account it was read for", async () => {
  const no = world({ says: [false] });
  assert.equal((await changeServer(no.io, live, { kind: "active", on: false }, 7)).state, "cancelled");
  assert.equal(no.log.writes.length, 0, "breaks if the confirm's answer is ignored");
  const yes = world(), r = await changeServer(yes.io, live, { kind: "active", on: false }, 7);
  assert.equal(r.state, "done"); assert.equal(r.server.active, false);
  assert.deepEqual(yes.log.writes, [["https://games.roblox.com/v1/vip-servers/9", { active: false }, 7]]);
  const off = world({ allowed: () => false });
  assert.equal((await changeServer(off.io, live, { kind: "active", on: false }, 7)).state, "cancelled", "turned off while the confirm was open");
  assert.equal(off.log.writes.length, 0);
});

test("another account, a lost connection and a rate limit are told apart", async () => {
  const say = async (write, reads) => { const w = world({ write, reads }); const r = await changeServer(w.io, live, { kind: "friends", on: true }, 7); assert.equal(w.log.writes.length, 1, "never sent twice"); return r; };
  const other = await say({ state: "refused", why: "account" });
  assert.equal(other.state, "refused"); assert.match(other.text, /same Roblox account. Nothing was changed/);
  assert.match((await say({ state: "refused", why: "rate" })).text, /limiting requests/);
  const lost = await say({ state: "unknown", status: 0 }, [{ ...live, friendsAllowed: true }]);
  assert.equal(lost.state, "unknown"); assert.equal(lost.server.friendsAllowed, true, "shows what Roblox has now"); assert.doesNotMatch(lost.text, /[Nn]othing was changed/);
  assert.equal((await say({ state: "unknown", status: 0 }, ["gone"])).state, "unknown");
});

test("a new link: the old one is never shown as the new one", async () => {
  const w = world({ reads: ["gone"] }), r = await changeServer(w.io, live, { kind: "link" }, 7);
  assert.equal(r.state, "done"); assert.equal(r.server.link, "");
});

test("a renewal: the confirm names Roblox's price of now, and one more read before paying agrees with it", async () => {
  const w = world({ reads: [ps({ price: 150 })] }), r = await changeServer(w.io, ps({ price: 100 }), renew, 7);
  assert.equal(r.state, "done");
  assert.ok(w.log.asked[0].lines.some((l) => /R\$ 150/.test(l)), "breaks if the price on the page is trusted");
  const [o] = w.log.orders[0];
  assert.deepEqual([o.viewer, o.kind, o.target, o.price, o.request("t").body], [7, "ps_renew", "9", 150, { active: true, price: 150 }]);
  assert.equal(w.log.writes.length, 0, "money only goes through the gate");
});

test("a renewal stops, with nothing paid, when anything is unsure", async () => {
  const stops = async (o, text) => { const w = world(o), r = await changeServer(w.io, ps(), renew, 7); assert.equal(w.log.orders.length, 0, text); assert.match(r.text, text); assert.notEqual(r.state, "done"); };
  await stops({ reads: ["gone"] }, /Couldn't read the price/);
  await stops({ reads: [ps(), ps({ price: 101 })] }, /changed while you were looking/);
  await stops({ reads: [ps(), live] }, /changed while you were looking/); // renewed in another tab
  await stops({ reads: [ps(), "gone"] }, /Couldn't read the price again/);
  await stops({ reads: [ps({ insufficient: true })] }, /Robux/);
  await stops({ gate: false }, /Nothing was paid/);
  await stops({ says: [false] }, /^$/);
  let on = true;
  const w = world({ allowed: () => on }); w.io.confirm = async () => { on = false; return true; };
  await changeServer(w.io, ps(), renew, 7); assert.equal(w.log.orders.length, 0, "the setting went off while the confirm was open");
});

test("no clear answer: never paid again by itself, and settled only when Roblox shows it", async () => {
  const open = { id: "p1" };
  const dark = world({ pays: [{ kind: "unknown", message: "" }], waiting: open }), r = await changeServer(dark.io, ps(), renew, 7);
  assert.equal(r.state, "unknown"); assert.equal(dark.log.orders.length, 1); assert.equal(dark.log.proven, 0); assert.match(r.text, /Check your transactions/);
  const paid = world({ pays: [{ kind: "unknown", message: "" }], waiting: open, reads: [ps(), ps(), live] });
  assert.equal((await changeServer(paid.io, ps(), renew, 7)).state, "done"); assert.equal(paid.log.proven, 1); assert.equal(paid.log.orders.length, 1);
});

test("an earlier unclear payment: a second one needs its own yes and one more read", async () => {
  const was = { kind: "open", payment: { id: "p1" }, message: "" };
  const no = world({ pays: [was, { kind: "bought" }], says: [true, false] });
  assert.equal((await changeServer(no.io, ps(), renew, 7)).state, "cancelled"); assert.equal(no.log.orders.length, 1); assert.equal(no.log.asked[1].title, "Pay again?");
  const late = world({ pays: [was, { kind: "bought" }], reads: [ps(), ps(), live], waiting: was.payment }); // it went through while they were deciding
  assert.equal((await changeServer(late.io, ps(), renew, 7)).state, "refused"); assert.equal(late.log.orders.length, 1); assert.equal(late.log.proven, 1, "closed, or it is asked about again next month");
  const yes = world({ pays: [was, { kind: "bought" }] });
  assert.equal((await changeServer(yes.io, ps(), renew, 7)).state, "done"); assert.deepEqual(yes.log.orders[1][1], { again: { id: "p1" } });
});

test("an earlier unclear payment, and Roblox shows the server as renewed: it is closed as paid, and no second one is offered", async () => { // breaks if: the questions come before the look at what Roblox shows
  const w = world({ pays: [{ kind: "open", payment: { id: "p1" }, message: "" }, { kind: "bought" }], reads: [live], waiting: { id: "p1" } }), r = await changeServer(w.io, ps(), renew, 7);
  assert.deepEqual([r.state, w.log.asked.length, w.log.orders.length, w.log.proven], ["done", 0, 0, 1]); assert.match(r.text, /already renewed. Nothing was paid now/); assert.equal(r.server, live);
});

test("a payment that starts while Roblox is still answering is not settled by that answer", async () => { // breaks if: the open payment is looked up after the server was read
  const w = world({ reads: [live] }), read = w.io.read; let job = null;
  w.io.gate = async () => ({ async open() { return job; }, async proven() { w.log.proven++; } });
  w.io.read = () => { job = { id: "newer" }; return read(); };
  assert.equal((await changeServer(w.io, ps(), renew, 7)).state, "done"); assert.equal(w.log.proven, 0);
  assert.equal((await changeServer(w.io, ps(), renew, 7)).state, "done"); assert.equal(w.log.proven, 1, "the next look settles it");
});

test("turning a server on: another price while the question was open stops it", async () => { // breaks if: nothing is read between the yes and the request
  const off = (price) => ps({ active: true, expired: false, price }, { active: false }), on = { kind: "active", on: true };
  const w = world({ reads: [off(0), off(150)] }), r = await changeServer(w.io, off(0), on, 7);
  assert.deepEqual([r.state, w.log.asked.length, w.log.writes.length], ["refused", 1, 0]); assert.match(r.text, /price or the server changed/);
  for (const now of [off(NaN), ps({ active: true, expired: false, priceChanged: true }, { active: false }), seenServer({ id: 9, active: false, subscription: { expired: false } }, "9").ps]) { // breaks if: a price nobody agreed to is sent
    const w = world({ reads: [now] }), r = await changeServer(w.io, now, on, 7);
    assert.deepEqual([r.state, w.log.asked.length, w.log.writes.length], ["refused", 0, 0]); assert.match(r.text, /Roblox's own page/);
  }
});

test("turning a server on: a changed price stops it in the game page's list too, and when it comes while the question is open", async () => {
  const raw = { id: 9, active: false, subscription: { active: true, expired: false, price: 150, canRenew: true, hasPriceChanged: true } }, on = { kind: "active", on: true };
  const listed = seenServer(raw, "9").ps, w = world({ reads: [listed] }), r = await changeServer(w.io, listed, on, 7); // breaks if: the list loses Roblox's flag
  assert.deepEqual([r.state, w.log.asked.length, w.log.writes.length], ["refused", 0, 0]); assert.match(r.text, /changed this server's price/);
  const before = seenServer({ ...raw, subscription: { ...raw.subscription, hasPriceChanged: false } }, "9").ps, fine = world({ reads: [before] });
  assert.equal((await changeServer(fine.io, before, on, 7)).state, "done"); assert.equal(fine.log.writes.length, 1);
  const late = world({ reads: [before, listed] }), l = await changeServer(late.io, before, on, 7); // breaks if: same() leaves the flag out
  assert.deepEqual([l.state, late.log.asked.length, late.log.writes.length], ["refused", 1, 0]); assert.match(l.text, /price or the server changed/);
});

test("turning a server on says that it can cost Robux, with Roblox's price of now", async () => { // breaks if: the price is the page's old one
  const said = async (sub) => { const w = world({ says: [false], reads: [ps(sub, { active: false })] }); await changeServer(w.io, ps({ active: true, expired: false }), { kind: "active", on: true }, 7); return w.log.asked[0].lines.join(" "); };
  assert.match(await said({ active: true, expired: false, price: 150 }), /R\$ 150/);
  assert.doesNotMatch(await said({ active: true, expired: false, price: 0 }), /Robux/);
});

test("paid but still read as expired: not shown as expired, which would invite a second payment", async () => {
  const w = world({ reads: [ps()] }), r = await changeServer(w.io, ps(), renew, 7);
  assert.equal(r.state, "done"); assert.equal(r.server.sub.expired, false); assert.equal(r.server.sub.active, true);
});

/** Two tabs with the real gate and payment record. Tab A stops right after its last price check; tab B renews from start to end; A goes on. */
async function twoTabs({ lock, lag = false }) {
  fakeChrome();
  let paid = false; const sent = [];
  const tab = (pause) => {
    let reads = 0;
    const gate = M.createGate({ async read() { throw new Error("not for a server"); }, async send(r) { sent.push(r); paid = true; return { status: 200, body: {} }; }, viewer: async () => 7, ledger: M.ledger, payment: M.paymentOf });
    return { read: async () => { const now = paid && !lag ? live : ps(); if (++reads === 2) await pause?.(); return now; }, confirm: async () => true, write: async () => assert.fail("money only goes through the gate"), gate: async () => gate, allowed: () => true, alone: lock };
  };
  let checked, go; const stopped = new Promise((r) => checked = r), wait = new Promise((r) => go = r);
  const a = changeServer(tab(() => { checked(); return wait; }), ps(), renew, 7);
  await stopped;
  const b = await changeServer(tab(), ps(), renew, 7);
  go();
  return { a: await a, b, sent };
}

test("the question names the server and game of Roblox's answer, whatever the page's title says", async () => {
  const el = document.createElement("div"), title = document.createElement("h1");
  el.setAttribute("class", "game-title-container"); title.textContent = "Another game"; el.append(title); document.body.append(el);
  assert.equal(document.querySelector(".game-title-container h1")?.textContent, "Another game", "the trap is set");
  const raw = { id: 9, name: "Hangout", active: true, link: "", game: { id: 1, name: "Obby", rootPlace: { id: 2 } }, subscription: { active: true, expired: false, price: 100 }, permissions: { friendsAllowed: false } };
  const first = async (answer, c) => {
    const w = world({ says: [false] }), seen = seenServer(answer, "9");
    await changeServer(w.io, seen.ps, c, 7);
    assert.doesNotMatch(JSON.stringify(w.log.asked), /Another game/, "breaks if the name is read from the page");
    return w.log.asked[0].lines[0];
  };
  for (const c of [{ kind: "active", on: false }, { kind: "friends", on: true }, { kind: "link" }]) {
    assert.match(await first(raw, c), /Hangout.*Obby/);
    assert.match(await first({ ...raw, game: { id: 1, rootPlace: { id: 2 } } }, c), /Hangout.*\b2\b/, "no name: the id");
    assert.match(await first({ ...raw, name: undefined, game: undefined }, c), /\b9\b/);
  }
  assert.equal(seenServer({ ...raw, id: 10 }, "9"), null, "an answer about another server");
  el.remove();
});

test("two tabs, one renewal: the second tab can't start while the first is between its price check and the payment", async () => {
  const { a, b, sent } = await twoTabs({ lock: alone });
  assert.equal(sent.length, 1, "breaks if the last read is outside the lock");
  assert.equal(a.state, "done"); assert.equal(b.state, "refused"); assert.match(b.text, /Another tab is renewing/);
});

test("two tabs, and the page broke the lock: the payment record refuses the second, also while Roblox still shows the old state", async () => {
  for (const lag of [false, true]) {
    const { a, b, sent } = await twoTabs({ lock: (_, run) => run(), lag });
    assert.equal(sent.length, 1, "breaks if the order has no `since`");
    assert.equal(b.state, "done"); assert.equal(a.state, "refused"); assert.match(a.text, /You paid for this a moment ago/); assert.equal(a.server.sub.expired, false, "not shown as expired, which would invite a third try");
  }
});

test("renewed, and Roblox still says expired: a tab that asks later doesn't pay again for 10 minutes; a server that runs is not held up", async () => { // breaks if: only payments after the question count
  fakeChrome();
  const sent = [], real = Date.now; let now = ps();
  const tab = () => changeServer({ read: async () => now, confirm: async () => true, write: async () => assert.fail("money only goes through the gate"), allowed: () => true, alone,
    gate: async () => M.createGate({ async read() { throw new Error("not for a server"); }, async send(r) { sent.push(r); return { status: 200, body: {} }; }, viewer: async () => 7, ledger: M.ledger, payment: M.paymentOf }) }, now, renew, 7);
  try {
    assert.equal((await tab()).state, "done"); await later(5);
    const second = await tab();
    assert.deepEqual([second.state, second.server.sub.expired, sent.length], ["refused", false, 1]); assert.match(second.text, /renewed this a moment ago.*Nothing was paid now/);
    now = ps({ expired: false }); assert.equal((await tab()).state, "done"); assert.equal(sent.length, 2, "renewal off and on again");
    now = ps(); Date.now = () => real() + 11 * 60_000; assert.equal((await tab()).state, "done"); assert.equal(sent.length, 3);
  } finally { Date.now = real; }
});

test("the lock taken away by the page: the answer of the payment still arrives", async () => {
  let go; const run = alone(5, () => new Promise((r) => go = r));
  while (!go) await new Promise((r) => setTimeout(r));
  await navigator.locks.request("roxtra-renew@5", { steal: true }, () => {});
  go("paid"); assert.equal(await run, "paid", "breaks if a lost lock is reported as nothing sent");
});

// Breaks if: the end of a change goes to a page that is gone, or a change that never went out is told as one.
test("the page was left before Roblox answered: what became of the change is said until it is closed, with the server's name", async () => {
  const { change, normalizePs, settingsReady } = await load(null, { code: `export { change } from "./features/servers/private/io"; export { normalizePs } from "./features/servers/private/model"; export { settingsReady } from "./core/settings/store";`, stub: { "ui/toast.shared": "export const toast = (t) => { globalThis.__said.push(t); }, copy = async () => true;", "ui/window.shared": "export const confirm = async () => globalThis.__at('question');",
    "features/catalog-buying/public": "export const payments = async () => ({ open: async () => null, paid: async () => false, pay: async () => { globalThis.__at('sent'); return globalThis.__paid; } });" } });
  await settingsReady();
  const raw = { id: 9, name: "Hangout", active: true, game: { id: 1, name: "Obby", rootPlace: { id: 2 } }, subscription: { active: false, expired: true, price: 100, canRenew: true }, permissions: { friendsAllowed: false } };
  /** What is said when the page is left at this moment. `end`: Roblox's answer to the change, or how the payment ended. */
  const said = async (leave, c, end) => {
    const life = new AbortController(), at = (now) => { if (now === leave) life.abort(); return !life.signal.aborted; };
    Object.assign(globalThis, { __said: [], __at: at, __paid: end });
    fakeRoblox((q) => q.method === "PATCH" ? (at("sent"), end) : q.url.endsWith("/users/authenticated") ? (at("account"), { json: { id: 7 } }) : { json: raw });
    await change({ signal: life.signal, get: () => true }, "servers.privateManage", c === renew ? ps() : live, c, 7, async () => { life.signal.throwIfAborted(); return normalizePs(raw); });
    return globalThis.__said.map((t) => { assert.equal(t.ms, 0); assert.equal(t.body[1].getAttribute("data-rx-private"), "servers", "streamer mode covers the name"); return `${t.kind}: ${t.text} ${t.body[0]}${t.body[1].textContent}`; }).join();
  };
  const friends = { kind: "friends", on: true }, no = (code) => ({ kind: "refused", code, message: "Nothing was paid." });
  assert.equal(await said("sent", friends, { json: {} }), "good: Saved. Private server Hangout");
  assert.equal(await said("sent", friends, { status: 400 }), "bad: Roblox did not accept the change. Nothing was changed. Private server Hangout");
  assert.equal(await said("sent", friends, "lost"), "bad: No clear answer from Roblox, so this may have worked. Open the server's settings to see. Private server Hangout");
  assert.equal(await said("sent", renew, { kind: "bought" }), "good: Renewed. Private server Hangout");
  assert.equal(await said("sent", renew, { kind: "unknown", message: "" }), "bad: No clear answer from Roblox, so this may have worked. Check your transactions before you try again. Private server Hangout");
  assert.equal(await said("sent", renew, no("HTTP 400")), "bad: Nothing was paid. Private server Hangout");
  assert.deepEqual([await said("account", friends, { json: {} }), await said("sent", renew, no("Stopped"))], ["bad: Nothing was changed. Private server Hangout", "bad: Nothing was paid. Private server Hangout"], "left after the yes, before it went out: nobody thinks it was done");
  assert.deepEqual([await said("question", friends, { json: {} }), await said("question", renew, { kind: "bought" })], ["", ""], "left at the question: there was no yes");
  assert.equal(await said("never", friends, { json: {} }), "", "the page is still there and says it in its own place");
});

// Breaks if: a Cancel is asked about again because the address changed around it, or a question the page closed counts as a Cancel.
test("friends on a new server: a Cancel is an answer. Only when another tab of the page closed the question, it comes once more", async () => {
  const { start } = await load("features/servers/private/created.feature.ts", { stub: { "core/net": "export const viewer = () => 7, sleep = async () => {}, read = async (_, url, o) => o.parse({ id: Number(url.split('/').pop()), name: 'New', active: true });",
    "features/servers/private/lists": "export const serversOf = async () => ({ complete: true, rows: globalThis.__rows.map((id) => ({ id, ownerId: 7 })) });",
    "features/servers/private/io": `import { elsewhere } from "./core/pages"; // closes by itself when the real question does
      export const change = () => new Promise((ok) => { const no = () => ok({ state: "cancelled", text: "" }); globalThis.__asked.push(no); navigation.addEventListener("currententrychange", (e) => { if (elsewhere(e)) no(); }); });` } });
  let created; const asked = globalThis.__asked = [], life = new AbortController();
  globalThis.PerformanceObserver = class { constructor(seen) { created = (id) => { globalThis.__rows.push(id); seen({ getEntriesByType: () => [{ name: "https://games.roblox.com/v1/games/vip-servers/50", responseStatus: 200 }] }); return later(20); }; } observe() {} disconnect() {} };
  Object.defineProperty(navigator, "userActivation", { configurable: true, value: { hasBeenActive: true } });
  const go = (to) => { const from = { url: location.href }; location.href = new URL(to, from.url).href; navigation.dispatchEvent(Object.assign(new Event("currententrychange"), { from, navigationType: "push" })); return later(20); };
  globalThis.__rows = ["91"];
  await start({ signal: life.signal, page: { id: 2 }, after() {}, undo() {}, on: (target, type, run) => target.addEventListener(type, run) }); await later(20);
  await go("#!/store"); await created("95"); assert.equal(asked.length, 1);
  await go("?x=1#!/store"); asked[0](); await later(20); assert.equal(asked.length, 1, "Cancel, after the address changed twice: not asked again");
  await created("96"); await go("#!/about"); assert.equal(asked.length, 3, "closed by the page: once more");
  asked[2](); await later(20); assert.equal(asked.length, 3);
  life.abort();
});

test("saved pins and links: unreadable data stops a change instead of being saved over", () => {
  for (const bad of [null, "x", 5, []]) assert.throws(() => openPrivate(bad));
  assert.deepEqual(openPrivate(undefined), { pinned: [], hidden: [], links: [] });
  const rows = ["a", "b", "c"].map((id) => ({ id })), got = arrangePrivate(rows, { pinned: ["c"], hidden: ["a"], links: [] });
  assert.deepEqual([got.shown.map((r) => r.id), got.hidden.map((r) => r.id)], [["c", "b"], ["a"]]);
});
