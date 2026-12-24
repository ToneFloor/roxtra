// One private server: its id from the address, what Roblox says about it, why a change is refused, the exact request, and what the confirm must name.
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const p = await load("features/servers/private/model.ts");

assert.equal(p.psIdFromUrl("/private-server/configure/123", ""), 123);
assert.equal(p.psIdFromUrl("/de/private-server/configure/77", ""), 77);
assert.equal(p.psIdFromUrl("/private-server/configure", "?privateServerId=55"), 55);
assert.equal(p.psIdFromUrl("/private-server/configure", "?privateServerId=5x"), null);
assert.equal(p.psIdFromUrl("/private-server/configure", ""), null);

const raw = { id: 9, name: "Hangout", active: true, link: "https://www.roblox.com/share?code=abc", joinCode: "abc",
  game: { id: 100, name: "Obby", rootPlace: { id: 200, name: "Obby" } },
  subscription: { active: true, expired: false, expirationDate: "2027-01-15T12:00:00Z", price: 100, canRenew: true, hasInsufficientFunds: false, hasPriceChanged: false },
  permissions: { friendsAllowed: false, users: [{ id: 5, name: "ann", displayName: "Ann" }, { id: "bad" }, { id: 6, name: "bo" }] } };
assert.equal(p.normalizePs(null), null);
assert.equal(p.normalizePs({ ...raw, game: { id: 1 } }), null, "no root place");
assert.equal(p.normalizePs({ ...raw, permissions: undefined }), null);
const ps = p.normalizePs(raw);
assert.deepEqual(ps.users.map((u) => [u.id, u.display]), [[5, "Ann"], [6, "bo"]]);
assert.equal(ps.game.rootPlaceId, 200);
assert.deepEqual(p.psStatus(ps), { label: "Active", tone: "good" });
assert.deepEqual(p.psStatus({ ...ps, active: false }), { label: "Inactive", tone: "neutral" });
assert.deepEqual(p.psStatus({ ...ps, sub: { ...ps.sub, expired: true } }), { label: "Expired", tone: "bad" });
assert.match(p.renewalLine(ps, "yyyy-mm-dd"), /2027-01-15/);
const ends = p.renewalLine({ ...ps, sub: { ...ps.sub, active: false } }, "yyyy-mm-dd"); assert.match(ends, /2027-01-15/); assert.notEqual(ends, p.renewalLine(ps, "yyyy-mm-dd"), "ending is not renewing");
assert.match(p.renewalLine({ ...ps, sub: { ...ps.sub, expired: true } }, "dd/mm/yyyy"), /15\/01\/2027/);
assert.doesNotMatch(p.renewalLine({ ...ps, sub: { ...ps.sub, price: 0 } }, "yyyy-mm-dd"), /\d/, "free: no date to renew by");
assert.equal(p.costsRobux({ ...ps, sub: { ...ps.sub, price: 0 } }), false);
// only a real number of 0 or more is a price. Breaks if anything else reads as free, is not asked about, or is sent as a number
for (const price of [undefined, null, "", "0", "100", false, true, -5, [], Infinity]) {
  const silent = p.normalizePs({ ...raw, subscription: { ...raw.subscription, price } }), says = `price ${JSON.stringify(price)}`;
  assert.ok(Number.isNaN(silent.sub.price), says); assert.ok(p.costsRobux(silent), says); assert.equal(p.renewalLine(silent, "yyyy-mm-dd"), p.renewalLine(ps, "yyyy-mm-dd"), says);
  assert.ok(p.blocked(silent, { kind: "renew", on: true }), says);
  assert.deepEqual(p.requestFor(silent, { kind: "renew", on: false }).body, { active: false }, says);
}
assert.equal(p.normalizePs({ ...raw, subscription: { ...raw.subscription, price: 0 } }).sub.price, 0, "a real 0 is free"); assert.equal(p.blocked(ps, { kind: "renew", on: true }), "");

assert.ok(p.blocked(ps, { kind: "name", name: "  " }));
assert.match(p.blocked(ps, { kind: "name", name: "x".repeat(p.NAME_MAX + 1) }), new RegExp(String(p.NAME_MAX)));
assert.ok(p.blocked(ps, { kind: "name", name: "Hangout" }), "the same name");
assert.equal(p.blocked(ps, { kind: "name", name: "New" }), "");
const expired = { ...ps, sub: { ...ps.sub, expired: true } };
assert.ok(p.blocked(expired, { kind: "active", on: true }));
assert.ok(p.blocked(expired, { kind: "friends", on: true }));
assert.ok(p.blocked({ ...ps, sub: { ...ps.sub, canRenew: false } }, { kind: "renew", on: true }));

assert.deepEqual(p.requestFor(ps, { kind: "name", name: " New " }), { url: "https://games.roblox.com/v1/vip-servers/9", method: "PATCH", body: { name: "New" } });
assert.deepEqual(p.requestFor(ps, { kind: "active", on: false }).body, { active: false });
assert.deepEqual(p.requestFor(ps, { kind: "friends", on: true }), { url: "https://games.roblox.com/v1/vip-servers/9/permissions", method: "PATCH", body: { friendsAllowed: true } });
assert.deepEqual(p.requestFor(ps, { kind: "remove", user: ps.users[0] }).body, { usersToRemove: [5] });
assert.deepEqual(p.requestFor(ps, { kind: "renew", on: false }), { url: "https://games.roblox.com/v1/vip-servers/9/subscription", method: "PATCH", body: { active: false, price: 100 } });

const d = p.describe(ps, { kind: "renew", on: false }, "yyyy-mm-dd");
assert.ok(d.danger && d.lines.some((l) => /2027-01-15/.test(l)) && /subscription \{"active":false,"price":100\}$/.test(d.lines.at(-1)));
assert.ok(p.describe(expired, { kind: "renew", on: true }, "x").lines.some((l) => /R\$ 100/.test(l)));
assert.match(p.describe(ps, { kind: "remove", user: ps.users[0] }, "x").title, /Ann/);

assert.equal(p.applyChange(ps, { kind: "name", name: " Z " }).name, "Z");
assert.equal(p.applyChange(ps, { kind: "remove", user: ps.users[0] }).users.length, 1);
assert.equal(p.applyChange(ps, { kind: "renew", on: false }).sub.active, false);
assert.equal(p.applyChange(ps, { kind: "friends", on: true }).friendsAllowed, true);
// MONEY: a server that was paid must not read as expired, that invites a second payment. Breaks if the date alone makes a renewing server expired, or the old date stays after a renewal
const dated = (sub) => p.normalizePs({ ...raw, subscription: { ...raw.subscription, expired: undefined, expirationDate: "2020-01-01T00:00:00Z", ...sub } }).sub.expired;
assert.deepEqual([dated({ active: true }), dated({ active: false }), dated({ active: undefined }), dated({ active: false, expirationDate: "soon" }), dated({ active: true, expired: true })], [false, true, false, false, true]);
const paid = p.applyChange(expired, { kind: "renew", on: true }).sub;
assert.deepEqual([paid.active, paid.expired, paid.expirationDate], [true, false, ""]);
console.log("privateserver.test.mjs ok");
