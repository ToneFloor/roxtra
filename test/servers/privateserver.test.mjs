// Private server overview (shared/privateServer.ts): id from the URL, tolerant parse, status/renewal text, guards, PATCH bodies, confirm text.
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
assert.deepEqual(p.psStatus(ps), { label: "Active", tone: "pos" });
assert.deepEqual(p.psStatus({ ...ps, active: false }), { label: "Inactive", tone: "muted" });
assert.equal(p.psStatus({ ...ps, sub: { ...ps.sub, expired: true } }).label, "Expired");
assert.equal(p.renewalLine(ps, "yyyy-mm-dd"), "Renews on 2027-01-15");
assert.equal(p.renewalLine({ ...ps, sub: { ...ps.sub, active: false } }, "yyyy-mm-dd"), "Ends on 2027-01-15");
assert.equal(p.renewalLine({ ...ps, sub: { ...ps.sub, expired: true } }, "dd/mm/yyyy"), "Expired on 15/01/2027");
assert.equal(p.renewalLine({ ...ps, sub: { ...ps.sub, price: 0 } }, "x"), "Free private server");
assert.equal(p.costsRobux({ ...ps, sub: { ...ps.sub, price: 0 } }), false);
// only a real number of 0 or more is a price. Breaks if anything else reads as free, is not asked about, or is sent as a number
for (const price of [undefined, null, "", "0", "100", false, true, -5, [], Infinity]) {
  const silent = p.normalizePs({ ...raw, subscription: { ...raw.subscription, price } }), on = { kind: "active", on: true }, says = `price ${JSON.stringify(price)}`;
  assert.ok(Number.isNaN(silent.sub.price), says); assert.ok(p.costsRobux(silent), says); assert.equal(p.renewalLine(silent, "yyyy-mm-dd"), "Renews on 2027-01-15", says);
  assert.match(p.describe(silent, on, "x").lines.join(" "), /can cost Robux. Roblox did not say the price/, says); assert.match(p.blocked(silent, { kind: "renew", on: true }), /did not say the price/, says);
  assert.deepEqual(p.requestFor(silent, { kind: "renew", on: false }).body, { active: false }, says);
}
assert.equal(p.normalizePs({ ...raw, subscription: { ...raw.subscription, price: 0 } }).sub.price, 0, "a real 0 is free"); assert.equal(p.blocked(ps, { kind: "renew", on: true }), "");

assert.equal(p.blocked(ps, { kind: "name", name: "  " }), "Type a name first.");
assert.match(p.blocked(ps, { kind: "name", name: "x".repeat(51) }), /at most 50/);
assert.equal(p.blocked(ps, { kind: "name", name: "Hangout" }), "That is already the name.");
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
assert.equal(d.title, "Stop renewing this server?");
assert.ok(d.danger && d.lines.some((l) => /until 2027-01-15/.test(l)) && d.lines.some((l) => /subscription \{"active":false,"price":100\}/.test(l)));
assert.ok(p.describe(expired, { kind: "renew", on: true }, "x").lines.some((l) => /R\$ 100 now/.test(l)));
assert.equal(p.describe(ps, { kind: "remove", user: ps.users[0] }, "x").title, "Remove Ann?");

assert.equal(p.applyChange(ps, { kind: "name", name: " Z " }).name, "Z");
assert.equal(p.applyChange(ps, { kind: "remove", user: ps.users[0] }).users.length, 1);
assert.equal(p.applyChange(ps, { kind: "renew", on: false }).sub.active, false);
assert.equal(p.applyChange(ps, { kind: "friends", on: true }).friendsAllowed, true);
console.log("privateserver.test.mjs ok");
