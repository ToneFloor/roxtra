// Trusted friend actions (src/shared/trustedFriends.ts): status parsing, allowed actions, request URLs, and the live re-check before a write.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/trustedFriends.ts"], bundle: true, format: "esm", write: false, define: { chrome: "undefined" } });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

// parsing: only RoGold's string enum; numbers, missing, odd shapes -> null
for (const s of ["NotFriends", "Friends", "RequestSent", "RequestReceived", "TrustedFriends"]) assert.equal(m.parseTrustStatus({ status: s }), s);
for (const bad of [null, undefined, {}, { status: 2 }, { status: "friends" }, "Friends", []]) assert.equal(m.parseTrustStatus(bad), null);

// allowed actions per status
assert.deepEqual(m.actionsFor("Friends"), ["add"]);
assert.deepEqual(m.actionsFor("RequestReceived"), ["accept", "decline"]);
assert.deepEqual(m.actionsFor("TrustedFriends"), ["remove"]);
for (const s of ["NotFriends", "RequestSent", null]) assert.deepEqual(m.actionsFor(s), []);

// request building (RoGold chunk-276 9262-9295, main-1 55005)
assert.equal(m.actionUrl(5, "add"), "https://friends.roblox.com/v1/users/5/send-trusted-friend-request");
assert.equal(m.actionUrl(5, "accept"), "https://friends.roblox.com/v1/users/5/accept-trusted-friend-request");
assert.equal(m.actionUrl(5, "decline"), "https://friends.roblox.com/v1/users/5/decline-trusted-friend-request");
assert.equal(m.actionUrl(5, "remove"), "https://friends.roblox.com/v1/users/5/remove-trusted-friend");
assert.equal(m.statusUrl(7), "https://friends.roblox.com/v1/my/trusted-friends/7/status");
assert.equal(m.afterAction("add"), "RequestSent");
assert.equal(m.afterAction("accept"), "TrustedFriends");
assert.equal(m.afterAction("remove"), "Friends");
assert.equal(m.afterAction("decline"), "Friends");
assert.ok(m.confirmText("remove", "Amy").danger && /stay your friend/.test(m.confirmText("remove", "Amy").body));
assert.equal(m.confirmText("add", "Amy").danger, false);
assert.equal(m.statusLabel("NotFriends"), "");

// runAction: the live status decides; a stale page never sends
let sent = 0;
const send = async () => { sent++; return {}; };
assert.equal(await m.runAction(1, "add", 9, async () => "Friends", send), "sent");
assert.equal(sent, 1);
assert.equal(await m.runAction(1, "add", 9, async () => "TrustedFriends", send), "changed");
assert.equal(await m.runAction(1, "remove", 9, async () => "NotFriends", send), "changed");
assert.equal(await m.runAction(1, "accept", 9, async () => { throw new Error("x"); }, send), "changed");
assert.equal(await m.runAction(1, "decline", 9, async () => null, send), "changed");
assert.equal(sent, 1, "nothing sent when the status no longer allows it");
// a failing send propagates (the UI shows "Roblox refused that")
await assert.rejects(m.runAction(1, "remove", 9, async () => "TrustedFriends", async () => { throw new Error("403"); }));
console.log("trustedfriends.test.mjs ok");
