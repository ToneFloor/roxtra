// Banned friends: which cards count, whose name is shown, and which pictures are used. The checks of 0.8.0's test/unit/reveal.test.mjs run
// here on the new functions through `m`, which only gives them their old names. What changed is listed in docs/rewrite/areas/profile.md.
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage, later, load } from "../kit.mjs";
const n = await load("", { code: `
  export * from "./features/profile/person"; export * from "./features/profile/reveal/names"; export * from "./features/profile/reveal/picture"; export * from "./features/profile/reveal/find";
  export { definitionKey, renderBody } from "./features/avatar/public";` });
const m = {
  ...n, parseIdentities: n.parseReal, renderBody2d: (av) => ({ ...n.renderBody(av), thumbnailConfig: n.PICTURE }), avatarKey: n.definitionKey, renderOutcome: n.outcome,
  RENDER_TRIES: n.TRIES, RENDER_GAP_MS: n.GAP, cleanImgStore: n.clean, freshImage: n.fresh, sameDefinition: n.same, putImage: n.put, IMG_MAX: n.MAX,
  shouldReveal: (s, p) => !!p && (s.labelHit || s.ours || s.hashHit) && n.isGone(s.labelHit || s.ours ? "sure" : "maybe", s.labelText, p),
};

test("0.8.0's checks", () => {
// ── placeholder picture (the real URL seen on a logged-in Home tile and from the public thumbnails API for banned ids 6 and 17) ──
const REAL = "https://tr.rbxcdn.com/180DAY-87249609dae614261c1058785f217b72/150/150/UnapprovedImage/Webp/noFilter";
assert.equal(m.isPlaceholderSrc(REAL), true);
assert.equal(m.isPlaceholderSrc(REAL.toUpperCase().replace("HTTPS", "https")), true, "hash match ignores case");
assert.equal(m.isPlaceholderSrc("https://t4.rbxcdn.com/180DAY-87249609dae614261c1058785f217b72/420/420/Image/Png"), true, "same hash, other size/type");
assert.equal(m.isPlaceholderSrc("https://tr.rbxcdn.com/180DAY-0123456789abcdef0123456789abcdef/150/150/UnapprovedImage/Webp/noFilter"), true, "Roblox rotates the hash: the UnapprovedImage type still matches");
// failing-case guards: a normal headshot, another host, http, junk and empty are NOT the placeholder
assert.equal(m.isPlaceholderSrc("https://tr.rbxcdn.com/30DAY-AvatarHeadshot-5D3112D29FE230F31350D3346E66000E-Png/150/150/AvatarHeadshot/Webp/noFilter"), false);
assert.equal(m.isPlaceholderSrc("https://evil.example/180DAY-87249609dae614261c1058785f217b72/x"), false, "hash on a foreign host");
assert.equal(m.isPlaceholderSrc("https://rbxcdn.com.evil.example/87249609dae614261c1058785f217b72"), false, "lookalike host");
assert.equal(m.isPlaceholderSrc(REAL.replace("https:", "http:")), false, "http");
assert.equal(m.isPlaceholderSrc(""), false); assert.equal(m.isPlaceholderSrc(null), false); assert.equal(m.isPlaceholderSrc("not a url ::"), false);
assert.equal(m.isPlaceholderSrc("data:image/png;base64,AAAA"), false);

// ── "Account Deleted" label ──
assert.equal(m.isDeletedLabel("Account Deleted"), true);
assert.equal(m.isDeletedLabel("  account   deleted \n"), true);
assert.equal(m.isDeletedLabel("Account Deleted!"), false, "exact label only");
assert.equal(m.isDeletedLabel("My Account Deleted Friend"), false);
assert.equal(m.isDeletedLabel(""), false); assert.equal(m.isDeletedLabel(null), false);

// ── profile links ──
assert.equal(m.profileId("https://www.roblox.com/users/6/profile"), 6);
assert.equal(m.profileId("/users/83410246/profile"), 83410246);
assert.equal(m.profileId("/en/users/17/profile?x=1"), 17);
assert.equal(m.profileId("/users/profile"), null, "own profile has no id");
assert.equal(m.profileId("/users/friends"), null);
assert.equal(m.profileId("/users/6/friends"), null);
assert.equal(m.profileId("/users/0/profile"), null);
assert.equal(m.profileId("/users/1234567890123456789/profile"), null, "too long / unsafe");
assert.equal(m.profileId(null), null);

// ── identities ──
const rows = { data: [
  { hasVerifiedBadge: false, id: 17, name: "test", displayName: "Test Dn" },
  { id: 6, name: "qa", displayName: "" },
  { id: "x", name: "bad" },            // no id
  { id: 8, name: "" },                 // no name
  { id: 9, name: "[ Deleted ]", displayName: "[ Deleted ]" },
  { id: 10, name: "Account Deleted" },
  { id: 11, name: "ok‮\u0000name", displayName: "Disp​lay" },
  null, 5,
] };
const ids = m.parseIdentities(rows);
assert.deepEqual([...ids.keys()].sort((a, b) => a - b), [6, 11, 17], "only rows with a real id and name survive; one bad row never hides the others");
assert.deepEqual(ids.get(17), { id: 17, name: "test", displayName: "Test Dn" });
assert.deepEqual(ids.get(6), { id: 6, name: "qa", displayName: "qa" }, "empty display name falls back to the username");
assert.equal(ids.get(11).name, "okname"); assert.equal(ids.get(11).displayName, "Display", "control and bidi characters stripped");
for (const bad of [null, { data: "no" }]) assert.throws(() => m.parseIdentities(bad), "changed: an answer we can't read is asked for again, it does not mean nobody"); // was: size 0

// ── detection decision ──
const A = { id: 6, name: "qa", displayName: "QA Dn" };
const sig = (o) => ({ labelHit: false, hashHit: false, labelText: "", ...o });
assert.equal(m.shouldReveal(sig({ labelHit: true, hashHit: true, labelText: "Account Deleted" }), A), true, "label + picture");
assert.equal(m.shouldReveal(sig({ labelHit: true, labelText: "Account Deleted" }), A), true, "label alone (Roblox changed the picture)");
assert.equal(m.shouldReveal(sig({ hashHit: true, labelText: "Konto gelöscht" }), A), true, "localized label: the picture alone, label differs from the real name");
// failing-case guards
assert.equal(m.shouldReveal(sig({ hashHit: true, labelText: "QA Dn" }), A), false, "blocked picture but a normal visible name: not a deleted friend");
assert.equal(m.shouldReveal(sig({ hashHit: true, labelText: "qa" }), A), false, "same with the username");
assert.equal(m.shouldReveal(sig({ hashHit: true, labelText: "@qa" }), A), false);
assert.equal(m.shouldReveal(sig({}), A), false, "nothing deleted-looking");
assert.equal(m.shouldReveal(sig({ labelHit: true }), undefined), false, "no identity from Roblox: leave the tile alone");
assert.equal(m.shouldReveal(sig({ hashHit: true, labelText: "QA Dn", ours: true }), A), true, "already revealed by us (name painted, picture still coming)");

// ── render body (2D) and cache keys ──
const av = { playerAvatarType: "R15", scales: { height: 1 }, bodyColor3s: { headColor3: "F2F3F3", torsoColor3: "635F62" }, assets: [{ id: 5, assetType: { id: 8, name: "Hat" }, currentVersionId: 9 }, { id: 2, assetType: { id: 2, name: "TShirt" } }] };
const b2 = m.renderBody2d(av);
assert.deepEqual(b2.thumbnailConfig, { thumbnailId: 1, thumbnailType: "2d", size: "420x420" }, "2D picture, not the 3D model");
assert.deepEqual(b2.avatarDefinition.bodyColors, { headColor: "#F2F3F3", torsoColor: "#635F62" });
assert.equal(b2.avatarDefinition.assets.length, 2);
assert.equal(b2.avatarDefinition.playerAvatarType.playerAvatarType, "R15");
const k = m.avatarKey(b2);
assert.match(k, /^[0-9a-f]{16}$/);
assert.equal(m.avatarKey(m.renderBody2d({ ...av, assets: [...av.assets].reverse() })), k, "asset order does not change the key");
assert.notEqual(m.avatarKey(m.renderBody2d({ ...av, assets: [...av.assets, { id: 77, assetType: { id: 8, name: "Hat" } }] })), k, "a new item changes the key");
assert.notEqual(m.avatarKey(m.renderBody2d({ ...av, bodyColor3s: { headColor3: "000000", torsoColor3: "635F62" } })), k, "a new colour changes the key");
assert.notEqual(m.avatarKey(m.renderBody2d({ ...av, playerAvatarType: "R6" })), k);

// ── render response ──
assert.deepEqual(m.renderOutcome({ state: "Completed", imageUrl: "https://tr.rbxcdn.com/x/420/420/Avatar/Png" }), { kind: "done", url: "https://tr.rbxcdn.com/x/420/420/Avatar/Png" });
assert.deepEqual(m.renderOutcome({ state: "Pending" }), { kind: "pending" });
assert.deepEqual(m.renderOutcome({ state: "Completed" }), { kind: "fail" }, "completed without a url");
assert.deepEqual(m.renderOutcome({ state: "Completed", imageUrl: "https://evil.example/a.png" }), { kind: "fail" }, "an image off the Roblox CDN is never used");
assert.deepEqual(m.renderOutcome({ state: "Completed", imageUrl: "http://tr.rbxcdn.com/x" }), { kind: "fail" });
assert.deepEqual(m.renderOutcome({ state: "Error" }), { kind: "fail" });
assert.deepEqual(m.renderOutcome(null), { kind: "fail" });
assert.equal(m.RENDER_TRIES, 8); assert.equal(m.RENDER_GAP_MS, 1500);

// ── picture cache (a day; keyed by user id + avatar definition hash) ──
const NOW = Date.UTC(2026, 11, 16, 12);
const U = "https://tr.rbxcdn.com/abc/420/420/Avatar/Png";
const raw = { "6": { k: "kk", u: U, t: NOW - 3600_000 }, "17": { k: "k2", u: U, t: NOW - 2 * 86_400_000 }, "99": { k: "k3", u: U, t: NOW - 40 * 86_400_000 },
  "abc": { k: "k", u: U, t: NOW }, "8": { k: "", u: U, t: NOW }, "9": { k: "k", u: "https://evil.example/x.png", t: NOW }, "10": { k: "k", u: U, t: "now" }, "11": { k: "k", u: U, t: NOW + 3_600_000 }, "12": null };
const st = m.cleanImgStore(raw, NOW);
assert.deepEqual(Object.keys(st).sort(), ["17", "6"], "bad ids, empty key, foreign url, bad time, far-future time, null and >30-day entries are dropped");
assert.equal(m.cleanImgStore("junk", NOW) && Object.keys(m.cleanImgStore("junk", NOW)).length, 0); assert.deepEqual(m.cleanImgStore([1, 2], NOW), {});
assert.equal(m.freshImage(st, 6, NOW), U, "under a day old: used as is");
assert.equal(m.freshImage(st, 17, NOW), null, "two days old: not fresh");
assert.equal(m.freshImage(st, 5, NOW), null, "unknown user");
assert.equal(m.sameDefinition(st, 17, "k2"), U, "stale entry, same avatar definition: reused without a new render");
assert.equal(m.sameDefinition(st, 17, "other"), null, "avatar changed: must render again");
const p1 = m.putImage(st, 5, "kn", U, NOW);
assert.equal(m.freshImage(p1, 5, NOW), U); assert.equal(st["5"], undefined, "putImage never mutates its input");
let many = {}; for (let i = 1; i <= m.IMG_MAX + 25; i++) many = m.putImage(many, i, "k", U, NOW + i);
assert.equal(Object.keys(many).length, m.IMG_MAX, "capped");
assert.equal(many["1"], undefined, "oldest dropped first"); assert.ok(many[String(m.IMG_MAX + 25)], "newest kept");
});

test("a blank card counts as banned only when Roblox says so for that id", () => {
  const u = { id: 5, name: "amy", displayName: "Amy" };
  assert.deepEqual(n.parseUser({ ...u, isBanned: true }, 5), { ...u, banned: true });
  assert.equal(n.parseUser({ ...u, isBanned: false }, 5).banned, false);
  assert.equal(n.parseUser(u, 5), null, "no isBanned: unknown");
  assert.equal(n.parseUser({ ...u, isBanned: true }, 6), null, "an answer about someone else");
  assert.equal(n.parseUser({ id: 5, name: "x", displayName: "[ Deleted ]", isBanned: true }, 5), null);
});

test("a card whose name comes later than the card: alone, and beside one that was known at once", async () => {
  // breaks when only new cards or a new link are looked at: on Friends, Requests the card is there first, and stays "Account Deleted" until a reload.
  // Also when our file did not come at the first try and nobody tries again, or when a picture that did not come is never asked for again
  // Also when a friend with a grey picture and no name yet stays "Banned" after Roblox wrote the real name
  const page = fakePage("https://www.roblox.com/users/friends#!/friend-requests"), P = Object.getPrototypeOf(page.body), life = new AbortController();
  P.after = function (e) { this.insertAdjacentElement("afterend", e); };
  const card = (id) => page.el("li", { id, class: "card" }, page.el("b", { class: "name" })), cards = [card(6), card(17), card(5)], write = (c, cls, text) => c.querySelector(".name").append(page.el("i", { class: cls }, text)), gone = (c) => write(c, "gone", "Account Deleted"), chips = () => cards.map((c) => c.querySelectorAll(".rx-rv-chip").length).join("");
  const soon = async (want, why) => { for (let i = 0; i < 400 && chips() !== want; i++) await later(10); await later(30); assert.equal(chips(), want, why); }; // not a fixed time: this computer can be busy
  page.body.append(...cards);
  const { start } = await load("features/profile/reveal/findBanned.feature.ts", { stub: {
    "features/profile/reveal/find": `export const CARDS = ".card", WATCHED = [], inspect = (c) => c.querySelector(".gone,.grey") ? { id: Number(c.id), name: c.querySelector(".name"), pictures: [], why: c.querySelector(".gone") ? "sure" : "maybe", bare: false } : c.querySelector("i") ? null : undefined;`,
    "features/profile/people.shared": "export const people = async (c, ids) => new Map(ids.map((id) => [id, { id, name: 'n' + id, displayName: 'N' + id }]));", "features/profile/reveal/pictures": "export const picture = async (id) => { globalThis.__asked.push(id); return null; };",
    "core/lookups": "export const thumb = async () => null;", "core/net": "export class ApiError extends Error {} export const read = 0;", "ui": "export const enter = async () => {}, mask = (e) => e, tip = (e) => e, pageCss = () => { if (!globalThis.__tries++) throw new Error('the file did not come'); };",
  } });
  const asked = globalThis.__asked = [], waits = []; globalThis.__tries = 0;
  await start({ signal: life.signal, after: (ms, run) => { if (ms > 4_000) waits.push([ms, run]); }, again: async (go) => { try { await go(); } catch { await later(5); await go(); } }, near: (el, run) => { run(); return () => {}; }, each: (sel, run) => { for (const c of cards) run(c); } });
  await soon("000");
  gone(cards[0]); await soon("100", "nobody was known yet");
  for (const n of [2, 3, 3]) { for (const [ms, run] of waits.splice(0)) { assert.ok(ms > 90_000, "pictures.ts gives the same answer for 90 s"); run(); } await later(20); assert.deepEqual(asked, Array(n).fill(6), "asked again twice, then left"); }
  gone(cards[1]); await soon("110", "beside a known one");
  cards[2].append(page.el("i", { class: "grey" })); await soon("111", "a grey picture, no name");
  write(cards[2], "real", "N5"); await soon("110", "the real name came: only the picture is moderated");
});
