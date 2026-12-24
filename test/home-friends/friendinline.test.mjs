// Ported from test/unit/friendinline.test.mjs, assertions unchanged. The key names are read from the module, not from its source text.
// The withdraw button's rules are in profile/friend-actions.ts now, so that is the file read below.
// Its "last seen" and bot blocks belong to discover-chat and profile. The check that the old panel's code is gone went with that file.
import assert from "node:assert/strict";
import fs from "node:fs";
import { fakeChrome, load } from "../kit.mjs";
const F = await load("", { code: "export * from \"./features/home-friends/friends/plan.ts\";export * from \"./features/home-friends/data/friendData.ts\";export * from \"./features/home-friends/data/pins.ts\";" });
const FR = await load("", { code: "export * from \"./features/home-friends/friends/requests-model.ts\";export * from \"./features/home-friends/data/track.ts\";export { settingsReady } from \"./core/settings/store\";" });
fakeChrome(); await FR.settingsReady(); // the dates follow the "Date format" setting
const A = await load("features/home-friends/profile/labels.ts");
const T = await load("", { code: "export * from \"./features/home-friends/data/cats.ts\";export * from \"./features/home-friends/data/tagrules.shared.ts\";" });

// ── pins and categories: the shared stores did not change when the panel's Friends / Categories tabs were removed ──
{
  // keys: renaming one would orphan every saved pin / category (BREAKS: a changed literal fails here)
  assert.equal(F.PINS, "roxtra.friends.pins");
  assert.equal(T.CATS, "roxtra.tags.cats");
  assert.equal(FR.TRACK, "roxtra.friends.track");
  // a real-looking account: pins in pinned order, categories with colours, a Best friend and a Title
  const cats = T.normalizeCats({
    defs: [{ id: "c1", name: "Family", color: "#2e7d32" }, { id: "c2", name: "School", color: "#1565c0" }],
    assign: { "101": ["c1", T.BEST_ID], "102": ["c2"], "103": ["c1", "c2"] },
    titles: { "101": "big sis" },
  });
  const pins = [103, 101, 250];
  const all = { "roxtra.friends.pins@7": pins, "roxtra.tags.cats@7": cats, "roxtra.settings": { x: 1 } };
  const exp = F.collectFriendData(all);
  assert.deepEqual(exp.accounts["7"].pins, pins, "pins keep their order");
  assert.deepEqual(exp.accounts["7"].cats, cats, "categories, assignments, Best friend and Titles all survive");
  // putting the file back onto the same device changes nothing (no loss, no duplicate)
  const back = F.mergeFriendData(all, JSON.parse(JSON.stringify(exp)));
  assert.deepEqual(back.set, {}, "merging your own data into itself writes nothing");
  // onto an empty device: exactly the same data comes back
  const fresh = F.mergeFriendData({}, exp);
  assert.deepEqual(fresh.set["roxtra.friends.pins@7"], pins);
  assert.deepEqual(T.normalizeCats(fresh.set["roxtra.tags.cats@7"]), cats);
}

// ── Trusted friends filter ──
{
  assert.deepEqual([...F.parseTrusted({ data: [{ id: 5 }, { userId: 6 }, { targetId: 7 }, { id: -1 }, { id: "x" }, null] })], [5, 6, 7]);
  assert.deepEqual([...F.parseTrusted([8, { id: 9 }])], [8, 9], "a bare array works too");
  assert.equal(F.parseTrusted({ error: 1 }), null, "not a list: null, so the UI says 'couldn't load' and never shows an empty, wrong filter");
  assert.equal(F.parseTrusted(null), null);
  const cards = [1, 2, 3].map((id, idx) => ({ id, name: "n" + id, idx, banned: false }));
  const base = { pins: [], cats: T.normalizeCats(null), presence: null };
  assert.equal(F.matches(cards[0], "trusted", { ...base, trusted: null }), false, "not loaded yet: nobody passes (never a guess)");
  const d = { ...base, trusted: new Set([2]) };
  assert.deepEqual(cards.filter((c) => F.matches(c, "trusted", d)).map((c) => c.id), [2]);
  assert.equal(F.countAll(cards, d).trusted, 1);
  assert.equal(F.countAll(cards, base).trusted, undefined, "no count until the list is known");
  assert.equal(F.validKey("trusted", d.cats), "trusted");
  assert.deepEqual([...F.plan(cards, d, "trusted", "pinned").hidden].sort(), [1, 3]);
}

// ── request sent date ──
{
  const now = Date.UTC(2026, 11, 16, 12);
  const day = 86_400_000;
  assert.equal(FR.requestSentText(0, now), "", "no date from Roblox: nothing shown");
  assert.equal(FR.requestSentText(now - 3_600_000, now), "Sent 1h ago");
  assert.equal(FR.requestSentText(now - 1.2 * day, now), "Sent 1d ago");
  assert.equal(FR.requestSentText(now - 5 * day, now), "Sent 5d ago");
  assert.match(FR.requestSentText(now - 90 * day, now), /^Sent .*2026$/);
  assert.equal(FR.requestSentText(now + 10 * day, now), "", "a date in the future is not shown");
}

// ── profile button labels ──
{
  for (const x of ["Unfriend", "  unfriend ", "Remove Friend", "Remove\n connection"]) assert.ok(A.isUnfriendLabel(A.normalizeLabel(x)), x);
  for (const x of ["Unfriend and block", "Friends", "Add Friend", "Unfollow", ""]) assert.ok(!A.isUnfriendLabel(A.normalizeLabel(x)), x);
  for (const x of ["Pending", "Request Sent", " Friend request sent "]) assert.ok(A.isCancelLabel(A.normalizeLabel(x)), x);
  for (const x of ["Add Friend", "Pending trades", "Cancel request"]) assert.ok(!A.isCancelLabel(A.normalizeLabel(x)), x);
  assert.equal(A.normalizeLabel("x".repeat(41)), "", "a long text is never a button label");
}

// ── Cancel request: never unfriends someone who already accepted ──
{
  const st = (status) => ({ data: [{ id: 7, status }] });
  assert.equal(A.isRequestSent(st("RequestSent"), 7), true);
  for (const s of ["Friends", "NotFriends", "RequestReceived", "Unknown", undefined]) assert.equal(A.isRequestSent(st(s), 7), false, String(s));
  assert.equal(A.isRequestSent({ data: [{ id: 8, status: "RequestSent" }] }, 7), false, "a row for somebody else does not count");
  assert.equal(A.isRequestSent({ data: [] }, 7), false); assert.equal(A.isRequestSent(null, 7), false); assert.equal(A.isRequestSent({ error: 1 }, 7), false);
  const run = async (status) => { let sends = 0; const r = await A.cancelIfPending(7, typeof status === "function" ? status : async () => status, async () => { sends++; }); return { r, sends }; };
  // BREAKS if the live status check is dropped: they accepted while the page still said Pending -> status Friends -> must send ZERO unfriend calls
  assert.deepEqual(await run(st("Friends")), { r: "answered", sends: 0 });
  assert.deepEqual(await run(st("NotFriends")), { r: "answered", sends: 0 });
  assert.deepEqual(await run(st("RequestReceived")), { r: "answered", sends: 0 });
  let sends = 0; await assert.rejects(A.cancelIfPending(7, async () => { throw new Error("500"); }, async () => { sends++; }), /500/, "no answer is not \"They already answered\""); assert.equal(sends, 0, "status check failed: nothing is sent");
  for (const odd of [{}, null, { data: [] }, { data: [{ id: 8, status: "Friends" }] }, st(undefined), st(3)]) await assert.rejects(A.cancelIfPending(7, async () => odd, async () => { sends++; }), "no status word: not known, so not \"They already answered\""); assert.equal(sends, 0, "odd answer: nothing is sent");
  assert.deepEqual(await run(st("RequestSent")), { r: "sent", sends: 1 }, "a still-pending request is withdrawn exactly once");
  const src = fs.readFileSync(new URL("../../src/features/home-friends/profile/friend-actions.ts", import.meta.url), "utf8");
  assert.ok(/cancelIfPending\(/.test(src) && !/await cancelFriendRequest\(/.test(src), "the button goes through the guard, never straight to the unfriend call");
}
console.log("friendinline.test ok");
