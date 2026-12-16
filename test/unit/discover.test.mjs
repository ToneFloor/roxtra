import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/discover.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

// ── counts and ratings ──
assert.equal(m.parseCount("79.7K"), 79700);
assert.equal(m.parseCount("1.2M"), 1200000);
assert.equal(m.parseCount("950"), 950);
assert.equal(m.parseCount("1,234"), 1234);
assert.equal(m.parseCount("904.1K"), 904100);
assert.equal(m.parseCount("89%"), null);
assert.equal(m.parseCount(""), null);
assert.equal(m.parseCount(null), null);
// like ratio rounds DOWN (Roblox: 99.6% shows 99%); 0 votes = unknown
assert.equal(m.likePercent(1907329, 226300), 89);
assert.equal(m.likePercent(996, 4), 99); // would be 100 if rounded
assert.equal(m.likePercent(57, 43), 57);   // 0.57 * 100 is 56.99999999999999 with float maths
assert.equal(m.likePercent(1, 0), 100);
assert.equal(m.likePercent(0, 0), null);
assert.equal(m.likeExact(1907329, 226300), "89.3%");
assert.equal(m.likeExact(999, 1), "99.9%");
assert.equal(m.likeExact(0, 0), null);
assert.equal(m.universeIdFromCard("5569032992", ""), 5569032992);
assert.equal(m.universeIdFromCard("", "https://www.roblox.com/games/1/x?a=b&universeId=77&c=d"), 77);
assert.equal(m.universeIdFromCard("abc", "/games/1/x"), null);
assert.equal(m.placeIdFromHref("https://www.roblox.com/games/16116270224/Dandys-World?x=1"), 16116270224);

// ── chart card sort / filter ──
const rows = [
  { key: 1, name: "banana", players: 500, ratio: 80, index: 0 },
  { key: 2, name: "Apple", players: 9000, ratio: 95, index: 1 },
  { key: 3, name: "cherry", players: null, ratio: null, index: 2 },
  { key: 4, name: "date", players: 500, ratio: 95, index: 3 },
];
assert.deepEqual(m.orderCards(rows, "default", "desc"), [1, 2, 3, 4]);
assert.deepEqual(m.orderCards(rows, "players", "desc"), [2, 1, 4, 3]); // tie 500: original order; unknown last
assert.deepEqual(m.orderCards(rows, "players", "asc"), [1, 4, 2, 3]);  // unknown STILL last when ascending
assert.deepEqual(m.orderCards(rows, "rating", "desc"), [2, 4, 1, 3]);
assert.deepEqual(m.orderCards(rows, "name", "asc"), [2, 1, 3, 4]);      // case-insensitive: Apple < banana
assert.deepEqual(m.orderCards(rows, "name", "desc"), [4, 3, 1, 2]);
assert.deepEqual(rows.map((r) => r.key), [1, 2, 3, 4], "input is not mutated");
const f = { q: "", minPlayers: 600, minRating: 0 };
assert.deepEqual(rows.filter((r) => m.cardMatches(r, f)).map((r) => r.key), [2]); // unknown players fails a players minimum
assert.deepEqual(rows.filter((r) => m.cardMatches(r, { q: "AN", minPlayers: 0, minRating: 0 })).map((r) => r.key), [1]);
assert.deepEqual(rows.filter((r) => m.cardMatches(r, { q: "", minPlayers: 0, minRating: 90 })).map((r) => r.key), [2, 4]);
assert.equal(m.isCardFiltering(m.emptyCardFilter()), false);
assert.equal(m.isCardFiltering({ q: " ", minPlayers: 0, minRating: 1 }), true);

// ── hidden list ──
let hid = m.applyHiddenOp(undefined, { type: "hide", universeId: 5, name: "Five" }, 100);
hid = m.applyHiddenOp(hid, { type: "hide", universeId: 6 }, 200);
assert.deepEqual([...m.hiddenIds(hid)].sort(), [5, 6]);
hid = m.applyHiddenOp(hid, { type: "hide", universeId: 5, name: "Renamed" }, 999);
assert.equal(hid.items[5].at, 100, "hiding again keeps the first time");
assert.equal(hid.items[5].name, "Renamed");
hid = m.applyHiddenOp(hid, { type: "unhide", universeId: 5 });
assert.deepEqual([...m.hiddenIds(hid)], [6]);
assert.throws(() => m.applyHiddenOp(hid, { type: "hide", universeId: -3 }));
assert.deepEqual([...m.hiddenIds(m.applyHiddenOp(hid, { type: "clear" }))], []);
assert.deepEqual([...m.hiddenIds("garbage")], []);

// ── playlists ──
let pl = m.applyPlaylistOp(undefined, { type: "create", name: "  Chill  ", id: "a" }, 1);
assert.equal(pl.lists[0].name, "Chill");
pl = m.applyPlaylistOp(pl, { type: "create", name: "Horror", id: "b" }, 2);
assert.throws(() => m.applyPlaylistOp(pl, { type: "create", name: "chill" }), /exists/);
assert.throws(() => m.applyPlaylistOp(pl, { type: "create", name: "   " }));
const item = (u) => ({ universeId: u, rootPlaceId: u * 10, name: "G" + u });
for (const u of [1, 2, 3]) pl = m.applyPlaylistOp(pl, { type: "add", id: "a", item: item(u) }, 5);
pl = m.applyPlaylistOp(pl, { type: "add", id: "a", item: item(2) }); // duplicate: no change
assert.deepEqual(pl.lists[0].items.map((i) => i.universeId), [1, 2, 3]);
assert.throws(() => m.applyPlaylistOp(pl, { type: "add", id: "a", item: { universeId: 0, rootPlaceId: 5 } }));
assert.throws(() => m.applyPlaylistOp(pl, { type: "add", id: "zzz", item: item(9) }), /no longer/);
pl = m.applyPlaylistOp(pl, { type: "move", id: "a", universeId: 3, to: 0 });
assert.deepEqual(pl.lists[0].items.map((i) => i.universeId), [3, 1, 2]);
pl = m.applyPlaylistOp(pl, { type: "move", id: "a", universeId: 3, to: 99 });
assert.deepEqual(pl.lists[0].items.map((i) => i.universeId), [1, 2, 3], "target index is clamped");
pl = m.applyPlaylistOp(pl, { type: "note", id: "a", universeId: 2, note: "x".repeat(500) });
assert.equal(pl.lists[0].items[1].note.length, m.MAX_NOTE);
pl = m.applyPlaylistOp(pl, { type: "remove", id: "a", universeId: 1 });
assert.deepEqual(pl.lists[0].items.map((i) => i.universeId), [2, 3]);
assert.deepEqual(m.playlistsWith(pl, 2).map((l) => l.id), ["a"]);
pl = m.applyPlaylistOp(pl, { type: "rename", id: "b", name: "Scary" });
assert.throws(() => m.applyPlaylistOp(pl, { type: "rename", id: "b", name: "chill" }), /exists/);
// normalising garbage
const dirty = m.normalizePlaylists({ lists: [{ id: "x", name: "ok", items: [{ universeId: 1, rootPlaceId: 2 }, { universeId: 1, rootPlaceId: 3 }, { universeId: "a" }, null] }, { name: "" }, null, { id: "x", name: "dupe id", items: [] }] });
assert.equal(dirty.lists.length, 2);
assert.equal(dirty.lists[0].items.length, 1);
assert.notEqual(dirty.lists[1].id, "x", "a repeated list id is replaced");
assert.deepEqual(m.normalizePlaylists("nope"), { version: 1, lists: [] });
// export / import round trip + merge rules
const exported = m.exportPlaylists(pl, Date.UTC(2026, 11, 15));
const parsed = JSON.parse(exported);
assert.equal(parsed.kind, "playlists");
assert.equal(parsed.exportedAt, "2026-12-15T00:00:00.000Z");
let imp = m.importPlaylists(undefined, exported);
assert.deepEqual(imp.state.lists.map((l) => [l.name, l.items.length]), [["Chill", 2], ["Scary", 0]]);
assert.equal(imp.addedLists, 2); assert.equal(imp.addedItems, 2);
assert.equal(imp.state.lists[0].items[0].note.length, m.MAX_NOTE, "notes survive the round trip");
// merging into existing state: same name -> append new items only, existing note wins
let cur = m.applyPlaylistOp(undefined, { type: "create", name: "CHILL", id: "mine" });
cur = m.applyPlaylistOp(cur, { type: "add", id: "mine", item: item(2) });
cur = m.applyPlaylistOp(cur, { type: "note", id: "mine", universeId: 2, note: "keep me" });
imp = m.importPlaylists(cur, exported);
const chill = imp.state.lists.find((l) => l.id === "mine");
assert.deepEqual(chill.items.map((i) => i.universeId), [2, 3]);
assert.equal(chill.items[0].note, "keep me");
assert.equal(imp.addedLists, 1); assert.equal(imp.addedItems, 1);
assert.throws(() => m.importPlaylists(cur, "{not json"), /not a JSON/);
assert.throws(() => m.importPlaylists(cur, JSON.stringify({ lists: [] })), /No playlists/);
assert.throws(() => m.importPlaylists(cur, "42"), /No playlists/);

// ── events ──
const NOW = Date.parse("2026-12-15T12:00:00Z");
const api = { data: [
  { id: "300", title: "T", displayTitle: "Upcoming, with; punctuation", subtitle: "s", eventTime: { startUtc: "2026-12-18T20:00:15.497+00:00", endUtc: "2026-12-25T20:00:15.497+00:00" }, universeId: 9, placeId: 90, eventStatus: "active", host: { hostName: "Studio" }, eventCategories: [{ category: "newContent" }], thumbnails: [{ mediaId: 123 }] },
  { id: "100", title: "Live now", eventTime: { startUtc: "2026-12-11T20:00:28.26+00:00", endUtc: "2026-12-20T00:00:00+00:00" }, universeId: 9, placeId: 90 },
  { id: "200", title: "Soon", eventTime: { startUtc: "2026-12-16T00:00:00Z" } },
  { id: "400", title: "Over", eventTime: { startUtc: "2026-12-01T00:00:00Z", endUtc: "2026-12-02T00:00:00Z" } },
  { id: "500", title: "Cancelled", eventStatus: "cancelled", eventTime: { startUtc: "2026-12-17T00:00:00Z" } },
  { id: "abc", title: "bad id", eventTime: { startUtc: "2026-12-17T00:00:00Z" } },
  { id: "600", title: "no time" },
  { id: "300", title: "duplicate", eventTime: { startUtc: "2026-12-30T00:00:00Z" } },
  null,
] };
const evs = m.normalizeEvents(api);
assert.deepEqual(evs.map((e) => e.id), ["300", "100", "200", "400"]);
assert.equal(evs[0].title, "Upcoming, with; punctuation");
assert.equal(evs[0].thumbnailId, 123);
assert.equal(evs[0].host, "Studio");
assert.equal(evs[2].endMs, null);
assert.equal(m.eventPhase(evs[1], NOW), "live");
assert.equal(m.eventPhase(evs[0], NOW), "upcoming");
assert.equal(m.eventPhase(evs[3], NOW), "past");
assert.equal(m.eventPhase({ startMs: NOW - 1, endMs: null }, NOW), "live");
assert.equal(m.eventPhase({ startMs: NOW - 10, endMs: NOW }, NOW), "past", "end is exclusive");
assert.deepEqual(m.sortEvents(evs, NOW).map((e) => e.id), ["100", "200", "300"]);
assert.deepEqual(m.normalizeEvents(null), []);
assert.equal(m.goingCount({ counters: { none: 0, going: 457425, maybeGoing: 0, notGoing: 4829 } }), 457425);
assert.equal(m.goingCount({ counters: { going: 0 } }), 0);
assert.equal(m.goingCount({}), null);
assert.equal(m.goingCount({ counters: { going: "5" } }), null);
assert.equal(m.formatEventTime(Date.parse("2026-12-18T20:00:15Z"), { locale: "en-US", timeZone: "America/Los_Angeles" }), "Fri, Dec 18, 12:00 PM");
assert.equal(m.formatEventTime(Date.parse("2026-12-18T20:00:15Z"), { locale: "en-US", timeZone: "UTC", zone: true }), "Fri, Dec 18, 8:00 PM UTC");
assert.equal(m.untilText(NOW + 25 * 60_000, NOW), "in 25 min");
assert.equal(m.untilText(NOW + 5 * 3600_000 + 10 * 60_000, NOW), "in 5h 10m");
assert.equal(m.untilText(NOW + 3 * 86400_000 + 4 * 3600_000, NOW), "in 3d 4h");
assert.equal(m.untilText(NOW + 1000, NOW), "starting now");

// ── ics ──
assert.equal(m.icsDate(Date.UTC(2026, 11, 18, 20, 0, 15, 497)), "20261218T200015Z");
assert.equal(m.icsDate(Date.UTC(2027, 0, 1, 0, 0, 0)), "20270101T000000Z");
assert.equal(m.icsEscape("a,b;c\\d"), "a\\,b\\;c\\\\d");
assert.equal(m.icsEscape("line1\r\nline2\nline3\rline4"), "line1\\nline2\\nline3\\nline4");
assert.equal(m.icsEscape("bell\u0007 tab\there"), "bell tab\there");
assert.equal(m.icsEscape("plain"), "plain");
// a backslash must be escaped BEFORE the others, or "\," would become "\\," -> wrong: check the combination
assert.equal(m.icsEscape("\\,"), "\\\\\\,");
const folded = m.icsFold("DESCRIPTION:" + "é".repeat(100));
assert.ok(folded.length > 1);
for (const [i, l] of folded.entries()) { assert.ok(new TextEncoder().encode(l).length <= 75, "line within 75 octets"); if (i) assert.ok(l.startsWith(" ")); }
assert.equal(folded.map((l, i) => (i ? l.slice(1) : l)).join(""), "DESCRIPTION:" + "é".repeat(100), "folding loses nothing and never splits a character");
assert.deepEqual(m.icsFold("short"), ["short"]);
const ics = m.buildIcs([
  { id: "300", title: "Upcoming, with; punctuation", subtitle: "feat. Bobette", description: "Line one\nLine two", startMs: Date.parse("2026-12-18T20:00:15.497Z"), endMs: Date.parse("2026-12-25T20:00:15.497Z"), url: m.eventUrl("300") },
  { id: "200", title: "No end", startMs: Date.parse("2026-12-16T00:00:00Z"), endMs: null },
  { id: "bad", title: "NaN start", startMs: NaN },
], { now: NOW, alarmMin: 15 });
const L = ics.split("\r\n");
assert.equal(L[0], "BEGIN:VCALENDAR"); assert.equal(L[L.length - 2], "END:VCALENDAR"); assert.equal(L[L.length - 1], "");
assert.ok(!/[^\r]\n/.test(ics), "every line ends with CRLF");
assert.equal(ics.split("BEGIN:VEVENT").length - 1, 2, "event with no start is skipped");
assert.ok(L.includes("DTSTART:20261218T200015Z"));
assert.ok(L.includes("DTEND:20261225T200015Z"));
assert.ok(L.includes("DTSTAMP:20261215T120000Z"));
assert.ok(L.includes("SUMMARY:Upcoming\\, with\\; punctuation"));
assert.ok(L.includes("UID:300@roxtra"));
assert.ok(L.includes("DTSTART:20261216T000000Z") && L.includes("DTEND:20261216T010000Z"), "missing end = one hour");
const U = ics.replace(/\r\n /g, "").split("\r\n"); // unfolded
assert.ok(U.some((l) => l.startsWith("DESCRIPTION:feat. Bobette\\n\\nLine one\\nLine two\\n\\nhttps://www.roblox.com/events/300")));
assert.ok(L.includes("TRIGGER:-PT15M"));
for (const l of L) assert.ok(new TextEncoder().encode(l).length <= 75, "no unfolded long line: " + l);
// a title that would end the field early if left unescaped
const evil = m.buildIcs([{ id: "1", title: "x\r\nEND:VEVENT\r\nBEGIN:VEVENT", startMs: NOW }], { now: NOW });
assert.equal(evil.split("\r\n").filter((l) => l === "BEGIN:VEVENT").length, 1, "an injected newline cannot add a fake event");
assert.equal(m.buildIcs([], { now: NOW }).includes("VEVENT"), false);

// ── reminders ──
const ev = { id: "300", universeId: 9, placeId: 90, title: "Upcoming", startMs: NOW + 3 * 86400_000, endMs: NOW + 4 * 86400_000 };
let rem = m.applyReminderOp(undefined, { type: "add", event: ev, leadMin: 15 }, NOW);
assert.equal(rem.items["300"].remindAtMs, ev.startMs - 15 * 60_000);
assert.equal(rem.items["300"].leadMin, 15);
rem = m.applyReminderOp(rem, { type: "add", event: ev, leadMin: 60 }, NOW + 5);
assert.equal(rem.items["300"].remindAtMs, ev.startMs - 60 * 60_000, "re-adding recomputes remindAt");
assert.equal(rem.items["300"].addedAt, NOW, "addedAt is kept");
assert.equal(m.applyReminderOp(rem, { type: "add", event: ev, leadMin: -4 }, NOW).items["300"].leadMin, 1, "lead is clamped to at least 1 minute");
assert.equal(m.applyReminderOp(rem, { type: "add", event: ev, leadMin: 0 }, NOW).items["300"].leadMin, 15, "no lead = default 15");
assert.throws(() => m.applyReminderOp(rem, { type: "add", event: { ...ev, id: "x" }, leadMin: 5 }));
assert.throws(() => m.applyReminderOp(rem, { type: "add", event: { ...ev, startMs: 0 }, leadMin: 5 }));
rem = m.applyReminderOp(rem, { type: "add", event: { ...ev, id: "301", startMs: NOW - 5 * 3600_000, endMs: NOW - 4 * 3600_000 }, leadMin: 5 }, NOW);
assert.equal(Object.keys(rem.items).length, 2);
rem = m.applyReminderOp(rem, { type: "prune" }, NOW);
assert.deepEqual(Object.keys(rem.items), ["300"], "prune drops ended events only");
rem = m.applyReminderOp(rem, { type: "remove", id: "300" });
assert.deepEqual(rem.items, {});
assert.deepEqual(m.normalizeReminders({ items: { a: { id: "a" }, 5: { id: "5", startMs: 1000, leadMin: 15 } } }).items["5"].remindAtMs, 1000 - 15 * 60_000);
assert.equal(m.REMINDERS_KEY, "roxtra.eventReminders");

console.log("discover.test: all assertions passed");

// ── logged-in (SDUI) card links ──
const sdui = "https://www.roblox.com/games/16116270224/Dandys-World?appliedFilters=x&placeId=16116270224&universeId=5569032992&position=0&sortPos=1&isAd=false";
assert.deepEqual(m.idsFromHref(sdui), { universeId: 5569032992, placeId: 16116270224 });
assert.deepEqual(m.idsFromHref("https://www.roblox.com/games/77/Name?universeId=5"), { universeId: 5, placeId: 77 }, "placeId falls back to the path");
assert.deepEqual(m.idsFromHref("/games/77/Name"), { universeId: null, placeId: 77 });
assert.deepEqual(m.idsFromHref("https://www.roblox.com/games/77/Name?placeId=88&universeId=abc"), { universeId: null, placeId: 88 }, "query wins, bad universe rejected");
assert.deepEqual(m.idsFromHref(null), { universeId: null, placeId: null });
assert.equal(m.parsePercent("93%"), 93);
assert.equal(m.parsePercent(" 7 %"), 7);
assert.equal(m.parsePercent("12.3K"), null);
assert.equal(m.parsePercent(""), null);
console.log("discover.test (sdui ids): ok");
