// The one way ROXTRA changes a private server: nothing without a yes, a renewal only at the price that was shown, and never twice by itself.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, load } from "../kit.mjs";
fakeChrome(); fakePage("https://www.roblox.com/games/2/x");
const { changeServer, settingsReady } = await load(null, { code: `export { changeServer } from "./features/servers/private/change"; export { settingsReady } from "./core/settings/store";` });
await settingsReady();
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
      return { async pay(o, again) { log.orders.push([o, again]); return next(pays); }, async open() { return waiting; }, async proven() { log.proven++; } };
    },
    allowed,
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
  assert.equal(other.state, "refused"); assert.match(other.text, /account changed. Nothing was changed/);
  assert.match((await say({ state: "refused", why: "rate" })).text, /wait/);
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
  assert.ok(w.log.asked[0].lines.some((l) => /R\$ 150 now/.test(l)), "breaks if the price on the page is trusted");
  const [o] = w.log.orders[0];
  assert.deepEqual([o.viewer, o.kind, o.target, o.price, o.request("t").body], [7, "ps_renew", "9", 150, { active: true, price: 150 }]);
  assert.equal(w.log.writes.length, 0, "money only goes through the gate");
});

test("a renewal stops, with nothing paid, when anything is unsure", async () => {
  const stops = async (o, text) => { const w = world(o), r = await changeServer(w.io, ps(), renew, 7); assert.equal(w.log.orders.length, 0, text); assert.match(r.text, text); assert.notEqual(r.state, "done"); };
  await stops({ reads: ["gone"] }, /Could not read the price/);
  await stops({ reads: [ps(), ps({ price: 101 })] }, /changed while you were looking/);
  await stops({ reads: [ps(), live] }, /changed while you were looking/); // renewed in another tab
  await stops({ reads: [ps(), "gone"] }, /Could not read the price again/);
  await stops({ reads: [ps({ insufficient: true })] }, /enough Robux/);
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
  const late = world({ pays: [was, { kind: "bought" }], reads: [ps(), ps(), live] }); // it went through while they were deciding
  assert.equal((await changeServer(late.io, ps(), renew, 7)).state, "refused"); assert.equal(late.log.orders.length, 1);
  const yes = world({ pays: [was, { kind: "bought" }] });
  assert.equal((await changeServer(yes.io, ps(), renew, 7)).state, "done"); assert.deepEqual(yes.log.orders[1][1], { again: { id: "p1" } });
});

test("paid but still read as expired: not shown as expired, which would invite a second payment", async () => {
  const w = world({ reads: [ps()] }), r = await changeServer(w.io, ps(), renew, 7);
  assert.equal(r.state, "done"); assert.equal(r.server.sub.expired, false); assert.equal(r.server.sub.active, true);
});

test("saved pins and links: unreadable data stops a change instead of being saved over", () => {
  for (const bad of [null, "x", 5, []]) assert.throws(() => openPrivate(bad));
  assert.deepEqual(openPrivate(undefined), { pinned: [], hidden: [], links: [] });
  const rows = ["a", "b", "c"].map((id) => ({ id })), got = arrangePrivate(rows, { pinned: ["c"], hidden: ["a"], links: [] });
  assert.deepEqual([got.shown.map((r) => r.id), got.hidden.map((r) => r.id)], [["c", "b"], ["a"]]);
});
