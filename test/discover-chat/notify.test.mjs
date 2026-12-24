// Notification rules. Limits are imported and sentences are only searched for what they must tell.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const m = { ...await load("features/discover-chat/notify/model.ts"), ...await load("features/discover-chat/notify/friends.ts"), ...await load("features/discover-chat/notify/trades.ts"), ...await load("features/discover-chat/notify/items.ts") };
Object.assign(m, { K_CREATORS: m.K.creators, K_CSNAP: m.K.known, K_SEEN_R: m.K.seenReleases, K_PREFIX: "rx.nt." }); // the keys have one table now

test("notification rules", async () => {
const at = (h, min = 0, d = 15) => new Date(2026, 11, d, h, min).getTime();
const NOW = at(12);

// ── quiet hours ──
assert.equal(m.inQuietHours(at(23), 22, 8), true, "23:00 is inside 22-8");
assert.equal(m.inQuietHours(at(3), 22, 8), true, "03:00 is inside 22-8 (wraps midnight)");
assert.equal(m.inQuietHours(at(8), 22, 8), false, "end hour is exclusive");
assert.equal(m.inQuietHours(at(22), 22, 8), true, "start hour is inclusive");
assert.equal(m.inQuietHours(at(12), 22, 8), false, "noon is not quiet");
assert.equal(m.inQuietHours(at(10), 9, 17), true, "same-day window"); assert.equal(m.inQuietHours(at(18), 9, 17), false);
assert.equal(m.inQuietHours(at(3), 5, 5), false, "from === to means never quiet");
assert.equal(m.inQuietHours(at(23), "x", undefined), true, "garbage falls back to 22-8");
assert.equal(m.inQuietHours(at(23), 99, -4), true, "out-of-range hours are clamped (23 to 0)");

// ── dedupe ──
const e1 = { key: "a", ttl: 1000 }, e2 = { key: "b", ttl: 1000 };
let d = m.dedupe([e1, e2, e1], {}, 5000);
assert.deepEqual(d.fresh.map((e) => e.key), ["a", "b"], "same key twice in one batch raises once");
let d2 = m.dedupe([e1], d.seen, 5500);
assert.equal(d2.fresh.length, 0, "same event inside its TTL is not raised again");
assert.equal(d2.seen.a, 5000, "a suppressed repeat does not extend the TTL");
assert.equal(m.dedupe([e1], d.seen, 6001).fresh.length, 1, "after the TTL it may be raised again");
assert.equal(m.dedupe([{ key: "a", ttl: 10 }], { a: 99_999 }, 5000).fresh.length, 1, "a memory entry from the future (clock change) is ignored");
const big = {}; for (let i = 0; i < m.MAX_SEEN + 200; i++) big["k" + i] = 1000 + i;
assert.equal(Object.keys(m.dedupe([], big, 5000).seen).length, m.MAX_SEEN, "memory is capped");
assert.ok("k" + (m.MAX_SEEN + 199) in m.dedupe([], big, 5000).seen && !("k0" in m.dedupe([], big, 5000).seen), "cap drops the oldest");

// ── watch list ──
assert.deepEqual(m.watchList([5, 6], [6, 7], true), [5, 6, 7], "chosen first, then pins, unique");
assert.deepEqual(m.watchList([5], [7], false), [5], "pins ignored when the option is off");
assert.deepEqual(m.watchList([0, -1, 1.5, "9", null, 3], "junk", true), [3], "only positive integer ids");
const many = Array.from({ length: 80 }, (_, i) => i + 1);
assert.equal(m.watchList(many, many, true).length, 50, "capped at 50");
assert.equal(m.watchList(many.slice(0, 30), many.slice(30), true).length, 50, "chosen are never pushed out by pins"); assert.deepEqual(m.watchList(many.slice(0, 30), many.slice(30), true).slice(0, 30), many.slice(0, 30));

// ── presence diff ──
const P = (userId, type, rp = 0, extra = {}) => ({ userId, userPresenceType: type, rootPlaceId: rp || null, placeId: rp || null, lastLocation: rp ? "Game " + rp : "Website", ...extra });
const ans = (...l) => ({ userPresences: l });
let r = m.diffPresence({}, ans(P(1, 0), P(2, 2, 100)), [1, 2], { online: true });
assert.equal(r.events.length, 0, "first sight is a baseline: a friend already in a game raises nothing");
assert.deepEqual(r.next, { 1: { t: 0, k: "" }, 2: { t: 2, k: "100" } });
let r2 = m.diffPresence(r.next, ans(P(1, 2, 555), P(2, 2, 100)), [1, 2], { online: true });
assert.deepEqual(r2.events.map((e) => [e.kind, e.id, e.rp, e.game]), [["game", 1, 555, "Game 555"]], "offline -> game is one game event, never also online");
assert.equal(m.diffPresence(r2.next, ans(P(1, 2, 555)), [1, 2], { online: true }).events.length, 0, "staying in the same game raises nothing");
let r3 = m.diffPresence(r2.next, ans(P(1, 2, 556)), [1, 2], { online: true });
assert.deepEqual(r3.events.map((e) => [e.kind, e.rp]), [["game", 556]], "switching to another game is announced");
let r4 = m.diffPresence(r.next, ans(P(1, 1)), [1, 2], { online: true });
assert.deepEqual(r4.events.map((e) => [e.kind, e.id]), [["online", 1]], "offline -> website is online");
assert.equal(m.diffPresence(r.next, ans(P(1, 1)), [1, 2], { online: false }).events.length, 0, "online events can be switched off");
assert.equal(m.diffPresence(r.next, ans(P(1, 3)), [1, 2], { online: true }).events[0].kind, "online", "Studio counts as online");
assert.equal(m.diffPresence(r4.next, ans(P(1, 3)), [1, 2], { online: true }).events.length, 0, "online -> Studio is not a new online");
assert.equal(m.diffPresence({ 1: { t: 2, k: "5" } }, ans(P(1, 4)), [1], { online: true }).next[1].t, 0, "invisible is treated as offline");
assert.deepEqual(m.diffPresence({ 1: { t: 0, k: "" } }, ans(P(1, 5)), [1], { online: true }), { next: { 1: { t: 0, k: "" } }, events: [] }, "an unknown presence number says nothing");
// a friend who is not in the answer keeps the old snapshot, a partial answer never invents events
let part = m.diffPresence(r.next, ans(P(2, 2, 100)), [1, 2], { online: true });
assert.deepEqual(part.next[1], { t: 0, k: "" }); assert.equal(part.events.length, 0);
// people who are no longer watched are dropped from the snapshot, and an unwatched id in the answer is ignored
let un = m.diffPresence(r.next, ans(P(1, 2, 9), P(99, 2, 9)), [1], { online: true });
assert.deepEqual(Object.keys(un.next), ["1"]); assert.deepEqual(un.events.map((e) => e.id), [1]);
// malformed answers change nothing
assert.deepEqual(m.diffPresence(r.next, { nope: 1 }, [1, 2], { online: true }), { next: r.next, events: [] });
assert.deepEqual(m.diffPresence(r.next, ans(null, "x", { userId: 1 }, { userId: 1, userPresenceType: "2" }), [1, 2], { online: true }).events, []);
// hidden game: in a game without a place id
const hid = m.diffPresence({ 1: { t: 0, k: "" } }, ans({ userId: 1, userPresenceType: 2, rootPlaceId: null, placeId: null, lastLocation: "" }), [1], { online: true });
assert.equal(hid.events[0].rp, 0); assert.equal(hid.next[1].k, "hidden");
assert.equal(m.diffPresence(hid.next, ans({ userId: 1, userPresenceType: 2 }), [1], { online: true }).events.length, 0, "hidden -> hidden is not new");
// game names are plain text, trimmed, control characters removed
const nm = m.diffPresence({ 1: { t: 0, k: "" } }, ans(P(1, 2, 7, { lastLocation: "  <b>Hi</b>\u0007\n there  " })), [1], { online: true }).events[0].game;
assert.equal(nm, "<b>Hi</b>   there", nm);
// flapping: the same friend in/out of the same game within a few minutes is announced once
let seen = {}, shown = 0, fsnap = { 1: { t: 0, k: "" } };
for (const [min, type] of [[0, 2], [1, 0], [2, 2], [3, 0], [4, 2]]) {
  const x = m.diffPresence(fsnap, ans(P(1, type, type ? 321 : 0)), [1], { online: true }); fsnap = x.next;
  const y = m.dedupe(x.events, seen, at(12, min)); seen = y.seen; shown += y.fresh.length;
}
assert.equal(shown, 1, "flapping does not spam");
assert.equal(m.dedupe(m.diffPresence({ 1: { t: 0, k: "" } }, ans(P(1, 2, 321)), [1], { online: true }).events, seen, at(14)).fresh.length, 1, "announced again much later");

// ── names + log ──
const names = m.mergeNames({}, { data: [{ id: 1, name: "bob", displayName: "Bobby" }, { id: 2, name: "al" }, { id: 3, name: "" }, { id: "x" }, null] });
assert.deepEqual(names, { 1: { n: "Bobby", u: "bob" }, 2: { n: "al", u: "al" } });
assert.equal(m.mergeNames(Object.fromEntries(Array.from({ length: 300 }, (_, i) => [i + 1, { n: "x", u: "x" }])), { data: [{ id: 999, name: "new" }] })[999]?.n, "new", "a full record never drops the name that was just learned");
const ev = (id, kind, rp = 0, game = "") => ({ kind, id, game, rp, p: rp, key: "k", ttl: 1 });
const rows = m.logRowsFor([ev(1, "game", 55, "Adopt Me"), ev(9, "online")], names, NOW);
assert.deepEqual(rows[0], { t: NOW, id: 1, n: "Bobby", u: "bob", k: "game", g: "Adopt Me", rp: 55 }); assert.equal(rows[1].n, "", "no name yet: the page that shows the row looks it up");
const DAY = 24 * 3600_000;
const oldRows = [{ t: NOW - 31 * DAY, id: 1, n: "old", u: "", k: "game", g: "", rp: 0 }, { t: NOW - 29 * DAY, id: 1, n: "keep", u: "", k: "game", g: "", rp: 0 }, "junk", null, { t: "x", id: 1 }, { t: NOW, id: 0 }];
const kept = m.appendLog(oldRows, rows, NOW);
assert.deepEqual(kept.map((x) => x.n), ["keep", "Bobby", ""], "older than 30 days, malformed and id-less rows are dropped");
const lots = Array.from({ length: 700 }, (_, i) => ({ t: NOW - 1000 + i, id: 1, n: "n" + i, u: "", k: "game", g: "", rp: 0 }));
const capped = m.appendLog(lots, [], NOW);
assert.equal(capped.length, 500); assert.equal(capped[0].n, "n200", "keeps the newest 500"); assert.equal(capped.at(-1).n, "n699");
const before = JSON.stringify(lots); m.appendLog(lots, rows, NOW); assert.equal(JSON.stringify(lots), before, "inputs are not mutated");
assert.deepEqual(m.appendLog("garbage", [], NOW), []);

// ── trades ──
assert.equal(m.parseCount({ count: 3 }), 3); assert.equal(m.parseCount({ count: -1 }), null); assert.equal(m.parseCount({ count: "3" }), null); assert.equal(m.parseCount(null), null);
const lst = (...t) => ({ data: t.map(([id, name]) => ({ id, user: { id: id * 10, name: name + "_u", displayName: name } })) });
assert.deepEqual(m.parsePending(lst([5, "Ann"], [6, "Ben"]), "in"), [{ id: 5, dir: "in", name: "Ann" }, { id: 6, dir: "in", name: "Ben" }]);
const bare = m.parsePending({ data: [{ id: "x" }, { id: 7 }, null] }, "out"); assert.deepEqual(bare, [{ id: 7, dir: "out", name: bare[0].name }]); assert.match(bare[0].name, /^[A-Z]\w+/, "no name: a word stands in");
assert.deepEqual(m.parsePending({}, "in"), []);
const st = (o = {}) => ({ ...m.EMPTY_TRADES, ready: true, inCount: 2, outCount: 1, pending: [], wake: 1, ...o });
assert.equal(m.needsReconcile(m.EMPTY_TRADES, 0, 0), true, "first run reads the lists");
assert.equal(m.needsReconcile(st(), 2, 1), false, "nothing moved: counts only");
assert.equal(m.needsReconcile(st(), 3, 1), true, "inbound count moved"); assert.equal(m.needsReconcile(st(), 1, 1), true, "inbound count dropped");
assert.equal(m.needsReconcile(st(), 2, 0), true, "outbound count moved");
assert.equal(m.needsReconcile(st(), 2, null), false, "a failed outbound call does not trigger by itself");
const passes = Array.from({ length: 60 }, (_, i) => i + 1).filter((wake) => m.needsReconcile(st({ wake }), 2, 1)); assert.ok(passes.length >= 4 && passes.length <= 20, "now and then a safety pass");
assert.ok(passes.every((wake, i) => wake === passes[0] * (i + 1)), "at an even distance");
const pend = (id, dir = "in") => ({ id, dir, name: "P" + id });
const first = m.diffTrades(m.EMPTY_TRADES, [pend(1), pend(2)]);
assert.deepEqual(first, { added: [], gone: [] }, "the baseline never announces existing trades");
const dt = m.diffTrades(st({ pending: [pend(1), pend(2, "out"), pend(3)] }), [pend(1), pend(4), pend(5, "out")]);
assert.deepEqual(dt.added.map((p) => p.id), [4], "new INBOUND only: a new outbound trade is the user's own");
assert.deepEqual(dt.gone.map((p) => p.id), [2, 3]);
assert.equal(m.newTradeEvent(pend(4)).kind, "new");
assert.equal(m.resolvedEvent(pend(2, "out"), "Completed").kind, "completed");
assert.equal(m.resolvedEvent(pend(3, "in"), "Completed").kind, "completed");
assert.equal(m.resolvedEvent(pend(2, "out"), "Declined").kind, "declined", "my sent trade was declined");
assert.equal(m.resolvedEvent(pend(3, "in"), "Declined"), null, "declining an inbound trade is my own action: silent");
for (const s of ["Expired", "Open", "Countered", undefined, 7]) assert.equal(m.resolvedEvent(pend(2, "out"), s), null, "other statuses are silent: " + s);
assert.equal(m.dedupe([m.newTradeEvent(pend(4))], m.dedupe([m.newTradeEvent(pend(4))], {}, NOW).seen, NOW + 3600_000).fresh.length, 0, "a trade is announced once, even an hour later");

// ── watched items ──
const w = (o = {}) => ({ id: 10, type: "Asset", name: "Hat", target: null, added: 0, ...o });
const snap = (price, resale = null, onSale = price !== null) => ({ price, resale, onSale });
const kinds = (evs) => evs.map((e) => e.kind + ":" + e.price);
assert.deepEqual(m.diffItem(w(), undefined, snap(100)), [], "first sight is a baseline");
assert.deepEqual(kinds(m.diffItem(w(), snap(100), snap(80))), ["drop:80"]);
assert.deepEqual(m.diffItem(w(), snap(100), snap(100)), [], "same price: nothing");
assert.deepEqual(m.diffItem(w(), snap(100), snap(120)), [], "a rise is not an alert");
assert.deepEqual(kinds(m.diffItem(w({ target: 90 }), snap(100), snap(95))), [], "a drop that stays above the target is silent");
assert.deepEqual(kinds(m.diffItem(w({ target: 90 }), snap(100), snap(90))), ["drop:90"], "at the target counts (at or below)");
assert.deepEqual(kinds(m.diffItem(w({ target: 90 }), snap(100), snap(50))), ["drop:50"]);
assert.deepEqual(kinds(m.diffItem(w(), snap(null, null, false), snap(60))), ["onsale:60"], "back on sale");
assert.deepEqual(kinds(m.diffItem(w({ target: 10 }), snap(null, null, false), snap(60))), ["onsale:60"], "back on sale ignores the target");
assert.deepEqual(m.diffItem(w(), snap(60), snap(null, null, false)), [], "going off sale is not an alert");
assert.deepEqual(kinds(m.diffItem(w(), snap(null, 500), snap(null, 450))), ["resale:450"], "new lowest resale");
assert.deepEqual(m.diffItem(w(), snap(null, 500), snap(null, 500)), []); assert.deepEqual(m.diffItem(w(), snap(null, 500), snap(null, 520)), [], "a higher lowest resale is not new");
assert.deepEqual(kinds(m.diffItem(w(), snap(null, null, false), snap(null, 400, false))), ["resale:400"], "first resale listing appears");
assert.deepEqual(kinds(m.diffItem(w({ target: 300 }), snap(null, 500), snap(null, 450))), [], "resale above the target is silent");
assert.deepEqual(kinds(m.diffItem(w({ target: 300 }), snap(null, 500), snap(null, 250))), ["resale:250"]);
assert.equal(m.diffItem(w(), snap(100), snap(80))[0].was, 100);
const dk = m.diffItem(w(), snap(100), snap(80))[0];
assert.equal(m.dedupe([dk], m.dedupe([dk], {}, NOW).seen, NOW + 3600_000).fresh.length, 0, "the same price alert is not repeated within a day");
assert.equal(m.dedupe([m.diffItem(w(), snap(100), snap(70))[0]], m.dedupe([dk], {}, NOW).seen, NOW + 3600_000).fresh.length, 1, "a lower price is a new alert");
assert.deepEqual(m.snapOf({ price: 50, lowestResalePrice: 70 }), { price: 50, resale: 70, onSale: true });
assert.deepEqual(m.snapOf({ price: null, lowestPrice: 30, collectibleItemId: "c", totalQuantity: 10, unitsAvailableForConsumption: 4 }), { price: 30, resale: null, onSale: true }, "collectible in stock");
assert.equal(m.snapOf({ price: 30, collectibleItemId: "c", totalQuantity: 10, unitsAvailableForConsumption: 0 }).onSale, false, "sold-out collectible is not on sale");
assert.equal(m.snapOf({ price: 30, isOffSale: true }).onSale, false, "off sale"); assert.equal(m.snapOf({ isOffSale: false }).onSale, false, "no price");
assert.deepEqual(m.snapOf({ price: 0, priceStatus: "Off Sale", lowestResalePrice: 0 }), { price: 0, resale: null, onSale: false }, "0 is what Roblox says of an item nobody sells: not on sale for 0");
assert.equal(m.snapOf({ price: 0, priceStatus: "No Resellers" }).onSale, false);
assert.equal(m.snapOf({ price: 0 }).onSale, true, "free items count as on sale"); assert.equal(m.snapOf(undefined), null);
// watch list management
let wl = []; for (let i = 1; i <= 20; i++) wl = m.addWatch(wl, { id: i, type: "Asset", name: "I" + i, target: null }, 1).list;
assert.equal(wl.length, 20);
const full = m.addWatch(wl, { id: 21, type: "Asset", name: "x", target: null }, 1); assert.equal(full.ok, false); assert.equal(full.reason, "full"); assert.equal(full.list.length, 20, "cap of 20");
assert.equal(m.addWatch(wl, { id: 3, type: "Asset", name: "dup", target: null }, 1).reason, "dup");
assert.equal(m.addWatch(wl.slice(0, 5), { id: 3, type: "Bundle", name: "same id, other type", target: null }, 1).ok, true, "an asset and a bundle may share a number");
assert.equal(m.addWatch([], { id: 0, type: "Asset", name: "x", target: null }, 1).reason, "bad");
assert.equal(m.addWatch([], { id: 4, type: "Asset", name: "x", target: -5 }, 1).list[0].target, null, "negative target ignored");
assert.equal(m.removeWatch(wl, 3, "Asset").length, 19); assert.equal(m.removeWatch(wl, 3, "Bundle").length, 20);
assert.equal(m.cleanWatches([{ id: 1, name: "a" }, { id: 1 }, { id: "z" }, null, ...wl]).length, 20, "clean: dedupes, drops junk, caps");
assert.deepEqual(m.itemsBody([w({ id: 1 }), w({ id: 2, type: "Bundle" })]), { items: [{ itemType: "Asset", id: 1 }, { itemType: "Bundle", id: 2 }] });
assert.equal(m.itemsBody(wl.concat(w({ id: 99 }))).items.length, 20, "one batched call never carries more than 20 ids");
const idx = m.indexDetails({ data: [{ id: 1, itemType: "Asset", price: 5 }, { id: 2, itemType: "Bundle" }, { id: 3, itemType: 2 }, { id: 4, itemType: "AvatarAsset" }, { itemType: "Asset" }] });
assert.deepEqual([...idx.keys()].sort(), ["Asset:1", "Asset:4", "Bundle:2", "Bundle:3"]);
assert.equal(m.indexDetails({}).size, 0);

// ── schedule ──
assert.equal(m.isDue(undefined, NOW, 600_000), true); assert.equal(m.isDue(NOW - 595_000, NOW, 600_000), true, "the alarm is never exact: a little early is fine");
assert.equal(m.isDue(NOW - 500_000, NOW, 600_000), false, "8 minutes is too soon for a 10-minute gap");
assert.equal(m.isDue(NOW + 5000, NOW, 600_000), true, "clock set back: due"); assert.equal(m.isDue(NOW - 295_000, NOW, 300_000), true); assert.equal(m.isDue(NOW - 200_000, NOW, 300_000), false);

// ── notes and click targets ──
const fn = m.friendNote({ ...ev(1, "game", 321, "Brookhaven"), kind: "game" }, names, NOW);
assert.equal(fn.title, "Bobby"); assert.match(fn.message, /Brookhaven/);
assert.equal(m.clickUrl(fn.id), "https://www.roblox.com/games/321", "click opens the game PAGE");
assert.ok(!/roblox:|join|placeId=|launch/i.test(m.clickUrl(fn.id)), "never a join link");
assert.equal(m.clickUrl(m.friendNote(ev(1, "game", 0, ""), names, NOW).id), "https://www.roblox.com/users/1/profile", "hidden game: the friend's profile");
const quiet = m.friendNote(ev(1, "game", 0, ""), names, NOW).message; assert.ok(quiet && !/undefined|null/.test(quiet), "a hidden game still makes a sentence"); assert.equal(m.friendNote(ev(9, "online"), names, NOW).title, "User 9");
assert.equal(m.clickUrl(m.friendNote(ev(2, "online"), names, NOW).id), "https://www.roblox.com/users/2/profile");
assert.equal(m.clickUrl(m.tradeNote(m.newTradeEvent(pend(4)), NOW).id), "https://www.roblox.com/trades");
const told = [m.newTradeEvent(pend(2)), m.resolvedEvent(pend(2, "out"), "Declined"), m.resolvedEvent(pend(2, "out"), "Completed")].map((e) => m.tradeNote(e, NOW));
assert.equal(new Set(told.map((n) => n.title)).size, 3, "the title says which of the three it is"); assert.ok(told.every((n) => n.title && n.message.includes("P2")), "the text says with whom");
const inote = m.itemNote(m.diffItem(w({ name: "Hat" }), snap(100), snap(80))[0], NOW);
assert.equal(inote.title, "Hat"); assert.match(inote.message, /R\$ 80\b/); assert.match(inote.message, /R\$ 100\b/, "the price before");
assert.equal(m.clickUrl(inote.id), "https://www.roblox.com/catalog/10");
assert.equal(m.clickUrl(m.itemNote(m.diffItem(w({ type: "Bundle" }), snap(100), snap(80))[0], NOW).id), "https://www.roblox.com/bundles/10");
assert.match(m.itemNote(m.diffItem(w(), snap(null, null, false), snap(60))[0], NOW).message, /R\$ 60\b/);
assert.equal(new Set(["drop", "onsale", "resale"].map((kind) => m.itemNote({ ...dk, kind }, NOW).message)).size, 3, "the text says what happened");
for (const bad of ["", "rxn:", "rxn:g:abc:1", "rxn:i:0:1", "rxn:i:../../x:1", "other:g:1:2", "rxn:x:1:2", "rxn:m:0:5", "rxn:i:12345678901234567890:1"]) assert.equal(m.clickUrl(bad), null, "bad id rejected: " + bad);
const many5 = Array.from({ length: 8 }, (_, i) => ({ id: "rxn:t:" + i, title: "t", message: "m" }));
const lim = m.limitNotes(many5, 5, NOW);
assert.equal(lim.length, 5); assert.match(lim[4].message, /\b4\b/, "says how many are not shown"); assert.equal(m.clickUrl(lim[4].id), null);
assert.equal(m.limitNotes(many5.slice(0, 5), 5, NOW).length, 5); assert.deepEqual(m.limitNotes([], 5, NOW), []);

// ── watched creators / new releases ──
{
  const row = (id, extra = {}) => ({ id, itemType: "Asset", name: "Hat " + id, price: 100, creatorName: "Maker", ...extra });
  // input parsing
  assert.deepEqual(m.parseCreatorInput("123", "User"), { id: 123, type: "User" }); assert.deepEqual(m.parseCreatorInput(" 55 ", "Group"), { id: 55, type: "Group" });
  assert.deepEqual(m.parseCreatorInput("https://www.roblox.com/users/42/profile", "Group"), { id: 42, type: "User" }, "a user link wins over the fallback kind");
  assert.deepEqual(m.parseCreatorInput("https://www.roblox.com/de/communities/7/Some-Name#!/about", "User"), { id: 7, type: "Group" });
  assert.deepEqual(m.parseCreatorInput("roblox.com/groups/9/x", "User"), { id: 9, type: "Group" });
  for (const bad of ["", "0", "abc", "https://evil.example/users/5", "https://www.roblox.com.evil.example/users/5", "https://www.roblox.com/games/5", "-4", "12.5"]) assert.equal(m.parseCreatorInput(bad, "User"), null, "rejected: " + bad);
  // list helpers
  let cl = []; const a = m.addCreator(cl, { id: 5, type: "User", name: "A\n b" }, 1000); assert.equal(a.ok, true); assert.equal(a.list[0].name, "A  b", "control characters become spaces");
  assert.equal(m.addCreator(a.list, { id: 5, type: "User" }, 2).reason, "dup"); assert.equal(m.addCreator(a.list, { id: 5, type: "Group" }, 2).ok, true, "same id as a group is another creator");
  assert.equal(m.addCreator(a.list, { id: 0, type: "User" }, 2).reason, "bad"); assert.equal(m.addCreator(a.list, { id: 3, type: "Nope" }, 2).reason, "bad");
  const ten = Array.from({ length: m.MAX_CREATORS }, (_, i) => ({ id: i + 1, type: "User", name: "", added: 0 }));
  assert.equal(m.addCreator(ten, { id: 99, type: "User" }, 3).reason, "full"); assert.equal(m.cleanCreators(Array(25).fill(0).map((_, i) => ({ id: i + 1, type: "User" }))).length, m.MAX_CREATORS);
  assert.deepEqual(m.removeCreator([{ id: 5, type: "User" }, { id: 5, type: "Group" }], 5, "User"), [{ id: 5, type: "Group" }]);
  assert.deepEqual(m.cleanCreators([null, { id: 4, type: "Group", name: 7 }, { id: 4, type: "Group" }, { id: -1 }, "x"]).map((c) => [c.id, c.type, c.name]), [[4, "Group", ""]]);
  assert.equal(m.creatorKey({ id: 4, type: "Group" }), "Group:4");
  // url: public GET search, newest-updated first
  const u = new URL(m.creatorSearchUrl({ id: 77, type: "Group" }));
  assert.equal(u.origin + u.pathname, "https://catalog.roblox.com/v1/search/items/details"); assert.equal(u.searchParams.get("CreatorTargetId"), "77"); assert.equal(u.searchParams.get("CreatorType"), "Group"); assert.equal(u.searchParams.get("SortType"), "3"); assert.equal(u.searchParams.get("Limit"), "30");
  // answer parsing
  assert.equal(m.parseReleases({ nope: 1 }), null); assert.equal(m.parseReleases(null), null);
  assert.deepEqual(m.parseReleases({ data: [row(1), row(1), { id: 0 }, null, row(2, { itemType: "Bundle", price: undefined, lowestPrice: 9 }), row(3, { price: null })] }),
    [{ id: 1, type: "Asset", name: "Hat 1", price: 100, creator: "Maker" }, { id: 2, type: "Bundle", name: "Hat 2", price: 9, creator: "Maker" }, { id: 3, type: "Asset", name: "Hat 3", price: null, creator: "Maker" }]);
  // diff: baseline, new item, no repeat, cap
  const r1 = m.parseReleases({ data: [row(3), row(2), row(1)] });
  let st = m.diffReleases(undefined, r1); assert.deepEqual(st.events, [], "first check = baseline, nothing raised"); assert.deepEqual(st.known, ["a3", "a2", "a1"]);
  const r2 = m.parseReleases({ data: [row(4), row(3), row(2)] });
  let st2 = m.diffReleases(st.known, r2); assert.deepEqual(st2.events.map((e) => [e.id, e.key, e.ttl]), [[4, "r:Asset:4", m.TTL_RELEASE]]); assert.deepEqual(st2.known, ["a4", "a3", "a2", "a1"]);
  assert.deepEqual(m.diffReleases(st2.known, r2).events, [], "the same answer again raises nothing");
  assert.deepEqual(m.diffReleases(st2.known, m.parseReleases({ data: [row(1), row(2)] })).events, [], "older items that move around are not new");
  assert.deepEqual(m.diffReleases([], m.parseReleases({ data: [row(8)] })).events.map((e) => e.id), [8], "a creator who had nothing at the baseline: the first item counts");
  assert.deepEqual(m.diffReleases(undefined, []).known, [], "an empty first answer is stored as an empty (ready) list"); assert.deepEqual(m.diffReleases([], []).events, []);
  assert.deepEqual(m.diffReleases(["a1", 5, null], m.parseReleases({ data: [row(1)] })).known, ["a1"], "junk in storage is dropped");
  assert.equal(m.diffReleases("junk", r1).events.length, 0, "unreadable stored state = baseline again");
  const bundle = m.diffReleases(["a2"], m.parseReleases({ data: [row(2, { itemType: "Bundle" })] }));
  assert.equal(bundle.events.length, 1, "bundle 2 is not asset 2"); assert.equal(bundle.events[0].key, "r:Bundle:2");
  const big = m.diffReleases(Array.from({ length: m.MAX_KNOWN }, (_, i) => "a" + (1000 + i)), m.parseReleases({ data: [row(1), row(2)] }));
  assert.equal(big.known.length, m.MAX_KNOWN, "stored ids are capped"); assert.deepEqual(big.known.slice(0, 2), ["a1", "a2"], "newest first, oldest memory dropped"); assert.ok(!big.known.includes("a" + (999 + m.MAX_KNOWN)));
  // note + click
  const ev = st2.events[0]; const note = m.releaseNote(ev, NOW);
  assert.equal(note.title, "Hat 4"); assert.match(note.message, /\bMaker\b/); assert.match(note.message, /R\$ 100\b/); assert.equal(m.clickUrl(note.id), "https://www.roblox.com/catalog/4");
  const bareNote = m.releaseNote({ ...ev, price: null, creator: "", type: "Bundle" }, NOW).message; assert.ok(bareNote); assert.doesNotMatch(bareNote, /R\$|null|undefined|\bby\b/, "no price is not 0, and nobody is named"); assert.equal(m.clickUrl(m.releaseNote({ ...ev, type: "Bundle" }, NOW).id), "https://www.roblox.com/bundles/4");
  // dedupe memory
  const dd = m.dedupe([ev], {}, NOW); assert.equal(dd.fresh.length, 1); assert.equal(m.dedupe([ev], dd.seen, NOW + 3600_000).fresh.length, 0);
  assert.ok([m.K_CREATORS, m.K_CSNAP, m.K_SEEN_R].every((k) => k.startsWith(m.K_PREFIX)), "creator keys live under the notification prefix (account data pickers and wipes find them)");
}

console.log("notify.test.mjs: all assertions passed");

const alert = { t: NOW, id: 8, type: "Bundle", name: "Example", message: "Price drop" };
assert.deepEqual(m.itemAlerts([null, alert, { ...alert, t: NOW - 31 * 86400000 }, { ...alert, type: "Other" }], NOW), [alert]);
assert.equal(m.itemAlerts(Array(110).fill(alert), NOW).length, 100);
});

const now = new Date(2026, 11, 15, 12).getTime(), DAY = 86_400_000;
const pend = (id, dir = "in", more = {}) => ({ id, dir, name: "P" + id, ...more });
const state = (pending, more = {}) => ({ ready: true, inCount: pending.length, outCount: -1, wake: 1, pending, ...more });
const range = (from, to) => Array.from({ length: from - to + 1 }, (_, i) => pend(from - i));

test("26 waiting trades: when the newest one closes, the oldest one that moves into sight is not new", () => {
  const before = m.readTrades(state(range(126, 102), { cut: true }));
  const d = m.diffTrades(before, range(125, 101), { in: false });
  assert.deepEqual(d.added, []);
  assert.deepEqual(d.gone.map((p) => p.id), [126]);
});
test("a trade pushed below a cut-off page is kept, not looked up as finished", () => {
  const d = m.diffTrades(m.readTrades(state(range(125, 101))), range(126, 102), { in: true });
  assert.deepEqual([d.added.map((p) => p.id), d.gone, d.kept.map((p) => p.id)], [[126], [], [101]]);
});
test("a full page stored by 0.8.0 counts as cut off; a short one does not", () => {
  assert.equal(m.readTrades(state(range(125, 101))).cut, true);
  assert.equal(m.readTrades(state(range(103, 101))).cut, false);
  assert.deepEqual(m.readTrades("junk"), { ...m.EMPTY_TRADES, cut: false });
});
test("is there a next page: Roblox's cursor decides, else the length", () => {
  const rows = (n) => ({ data: Array.from({ length: n }, (_, i) => ({ id: i + 1 })) });
  assert.deepEqual([m.isCut({ ...rows(25), nextPageCursor: null }), m.isCut({ ...rows(25), nextPageCursor: "x" }), m.isCut(rows(25)), m.isCut(rows(3))], [false, true, true, false]);
});
const rel = (id, created) => ({ id, type: "Asset", name: "I" + id, price: 1, creator: "", ...(created ? { created } : {}) });
test("an old item that moves up in the search is not a new release", () => {
  const known = ["a50", "a40"];
  assert.deepEqual(m.diffReleases(known, [rel(12), rel(50)]).events, [], "no date: its number is lower than one we know");
  assert.deepEqual(m.diffReleases(known, [rel(60, now - 30 * DAY)], now - DAY).events, [], "made before the creator was added");
  assert.deepEqual(m.diffReleases(known, [rel(60, now)], now - DAY).events.map((e) => e.id), [60]);
  assert.deepEqual(m.diffReleases(known, [rel(61)]).events.map((e) => e.id), [61], "no date: the highest number so far");
  assert.deepEqual(m.diffReleases(["b900"], [rel(5)]).events.map((e) => e.id), [5], "bundles have their own numbers");
  assert.equal(m.parseReleases({ data: [{ id: 1, itemCreatedUtc: "2026-12-01T00:00:00Z" }] })[0].created, Date.UTC(2026, 11, 1));
  assert.equal("created" in m.parseReleases({ data: [{ id: 1, itemCreatedUtc: "soon" }] })[0], false);
  for (const none of ["0001-01-01T00:00:00Z", "1970-01-01T00:00:00Z"]) {
    const rows = m.parseReleases({ data: [{ id: 50, itemCreatedUtc: none }] });
    assert.equal("created" in rows[0], false, "a placeholder is no date");
    assert.deepEqual(m.diffReleases(["a4"], rows, now - 30 * DAY).events.map((e) => e.id), [50]);
  }
});
test("while streaming a pop-up has no name, game or text, and still opens the right page", () => {
  const n = m.friendNote({ kind: "game", id: 7, game: "Secret Game", rp: 321, p: 321 }, { 7: { n: "Ann", u: "ann1" } }, now), h = m.hidden(n, "Friend activity");
  assert.doesNotMatch(h.title + h.message, /Ann|ann1|Secret|321/);
  assert.equal(m.clickUrl(h.id), "https://www.roblox.com/games/321");
});
test("junk in storage never throws", () => {
  for (const junk of [null, "x", 5, [], { 1: null }]) {
    m.diffPresence(junk, { userPresences: [] }, [1], { online: true }); m.recordLastSeen(junk, null, [1], now); m.dedupe([], junk, now); m.cleanWatches(junk); m.cleanCreators(junk); m.itemAlerts(junk, now); m.appendLog(junk, [], now); m.readTrades(junk);
  }
});
test("an item back on sale with a new lowest resale price: two pop-ups, the second does not replace the first", () => {
  const w = { id: 10, type: "Asset", name: "Hat", target: null, added: 0 };
  const notes = m.diffItem(w, { price: null, resale: null, onSale: false }, { price: 60, resale: 50, onSale: true }).map((e) => m.itemNote(e, now));
  assert.equal(new Set(notes.map((n) => n.id)).size, 2);
  assert.ok(notes.every((n) => m.clickUrl(n.id) === "https://www.roblox.com/catalog/10"));
});
test("saved trades: a missing name gets the stand-in word, a broken number goes, and without the list it is a first look", () => {
  const word = m.parsePending({ data: [{ id: 1 }] }, "in")[0].name;
  assert.deepEqual(m.readTrades(state([{ id: 5, dir: "out", tries: 0, user: 9 }, { id: 6, dir: "in", name: "Ann", tries: "2", user: -1 }, { id: 7, dir: "up" }])).pending, [{ id: 5, dir: "out", name: word, tries: 0, user: 9 }, { id: 6, dir: "in", name: "Ann" }]);
  assert.deepEqual(m.diffTrades(m.readTrades({ ready: true, inCount: 1, pending: "junk" }), [pend(1)]).added, []);
});
test("a new item nobody can buy has no price, a free one costs 0", () => {
  const price = (more) => m.parseReleases({ data: [{ id: 1, price: 0, ...more }] })[0].price;
  assert.deepEqual([price({ priceStatus: "Off Sale" }), price({ isOffSale: true }), price({})], [null, null, 0]);
});
