// Pure logic of the RoValra trade-lane ports (src/shared/rvTrade.ts) and their settings.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const load = async (f) => import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: [f], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));
const T = await load("src/shared/rvTrade.ts");
const { OPTIONS } = await load("src/shared/settings.ts");

for (const [t, want] of [["Your Offer", "give"], ["Your Request", "get"], ["Items you gave", "give"], ["Items you will receive", "get"], ["Items you will give", "give"], ["Total Value", null], ["Your Robux", null]]) assert.equal(T.windowSide(t), want, t);
assert.ok(T.isTradeButton(" Make Offer ") && T.isTradeButton("Send") && T.isTradeButton("Accept"));
assert.ok(!T.isTradeButton("Decline") && !T.isTradeButton("Send Robux"));
assert.equal(T.tradeWindowPartner("/users/42/trade"), 42);
assert.equal(T.tradeWindowPartner("/de/users/42/trade"), 42);
assert.equal(T.tradeWindowPartner("/users/42/profile"), null);
const m = T.instanceMap({ items: [{ itemTarget: { targetId: "7" }, instances: [{ collectibleItemInstanceId: "a", recentAveragePrice: 100 }, { nope: 1 }] }] });
assert.deepEqual([...m], [["a", { assetId: 7, rap: 100 }]]);

assert.equal(T.shortDate("2026-03-05T12:00:00Z"), "03/05/2026");
assert.equal(T.shortDate("x"), "");
assert.ok(T.sameItems([1, 2], [3], [2, 1], [3]));
assert.ok(!T.sameItems([1], [3], [2], [3]) && !T.sameItems([], [], [], []));

// transfers: refunds come off, other people's rows ignored
const now = Date.parse("2026-12-21T12:00:00Z"), ago = (d) => new Date(now - d * T.DAY_MS).toISOString();
const row = (id, role, amount, created, sender = 10) => ({ created, currency: { amount }, details: { senderTargetId: sender, transferRole: role, transferRequestId: id } });
const sent = T.sentTransfers([row("a", "Sender", -100, ago(0.5)), row("b", "Sender", -50, ago(10)), row("b", "SenderRefund", 50, ago(9)), row("c", "Sender", -30, ago(40)), row("d", "Sender", -999, ago(1), 11), row("e", "Recipient", 500, ago(1))], 10);
assert.deepEqual(sent.map((t) => t.amount), [100, 30]);
const lim = T.parseLimits({ dailyLimit: 150, monthlyLimit: 1000, perTransferLimit: 500 });
assert.deepEqual(lim, { daily: 150, monthly: 1000, perTransfer: 500 });
assert.equal(T.parseLimits({}), null);
const st = T.limitStats(sent, lim, now);
assert.deepEqual([st.sentDay, st.leftDay, st.sentMonth, st.leftMonth, st.refill.amount], [100, 50, 100, 900, 100]);

for (const [text, max, want] of [["25", null, 25], ["0", null, null], ["-5", null, null], ["1.5", null, null], ["1e3", null, null], ["", null, null], ["600", 500, null], ["500", 500, 500]]) assert.equal(T.sendAmount(text, max), want, `${text}/${max}`);
assert.equal(T.transferProblem({}), null);
assert.match(T.transferProblem({ ampRecourseActions: ["ParentConsentRecourse"] }), /parent/);
assert.match(T.transferProblem({ failureReason: "Limit", errorMessage: "Too much" }), /Too much/);

assert.deepEqual(T.parseIds("12, 13 abc 12\n14"), [12, 13, 14]);
assert.deepEqual(T.ownedGroups({ data: [{ group: { id: 1, name: "A" }, role: { rank: 255 } }, { group: { id: 2, name: "B" }, role: { rank: 1 } }] }), [{ id: 1, name: "A" }]);
assert.deepEqual(T.parseBetas({ betaPrograms: [{ id: "p", displayName: "P" }, { programId: "p" }, {}] }), [{ id: "p", name: "P", desc: "" }]);
assert.equal(T.optedInto({ optIn: { programId: "p" } }), "p");
assert.equal(T.optedInto({}), "");
assert.equal(T.themeClass("kids"), "age-kids-theme");
assert.equal(T.themeClass(""), "");
assert.equal(T.badgeText("  a   b  " + "x".repeat(50)).length, 30);

const by = new Map(OPTIONS.map((o) => [o.id, o]));
for (const id of ["plus.sendRobux", "bar.privacy", "bar.betaPrograms"]) { assert.equal(by.get(id).default, false, id); assert.equal(by.get(id).risk, "acts-on-account", id); }
for (const id of ["trades.confirm", "trades.proof", "trades.preview", "trades.quick", "profile.sendTrade", "plus.stats", "plus.transferLimits", "plus.psTooltip"]) assert.equal(by.get(id).default, true, id);
for (const id of ["bar.friendsButton", "bar.messagesButton", "bar.groupFunds", "hide.plusAds"]) assert.equal(by.get(id).default, false, id);
assert.equal(by.get("bar.ageTheme").default, "");
console.log("rovalra-trade.test.mjs ok");
