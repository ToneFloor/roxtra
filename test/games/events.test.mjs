// Breaks if: an event id could change the address it goes into, a running event is not first, one that just ended stays under Upcoming or shows
// twice, an unreadable answer reads as "no events", or an unknown count reads as 0.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
const m = await load("features/games/logic/events.ts"), NOW = Date.parse("2026-12-21T12:00:00Z");
const ev = (id, start, end, more = {}) => ({ id, title: `E${id}`, eventTime: { startUtc: start, endUtc: end }, ...more });

test("reading events", () => {
  const [a, ...rest] = m.parseEvents({ data: [ev("3", "2026-12-25T00:00:00Z", null, { subtitle: " Come ", eventCategories: [{ category: "newContent" }], thumbnails: [{ mediaId: 55 }], rootPlaceId: 9, userRsvpStatus: "going" }), ev("../x", null, null), ev("a?b", null, null), null] });
  assert.equal(rest.length, 0, "ids that don't belong in an address are left out");
  assert.deepEqual([a.title, a.text, a.category, a.picture, a.placeId, a.going, a.end], ["E3", "Come", "New content", 55, 9, true, null]);
  for (const bad of [null, {}, { errors: [] }]) assert.throws(() => m.parseEvents(bad));
  assert.equal(m.parseGoing({ counters: { going: 0 } }), 0); assert.equal(m.parseGoing({}), null);
});
test("upcoming and past", () => {
  const active = m.parseEvents({ data: [ev("3", "2026-12-25T00:00:00Z", "2026-12-26T00:00:00Z"), ev("2", "2026-12-22T00:00:00Z", null), ev("1", "2026-12-20T00:00:00Z", "2026-12-28T00:00:00Z"), ev("9", "2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z"), ev("7", null, null)] });
  const old = m.parseEvents({ data: [ev("8", "2026-11-01T00:00:00Z", "2026-11-02T00:00:00Z"), ev("9", "2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z")] });
  assert.deepEqual(m.upcoming(active, NOW).map((e) => e.id), ["1", "2", "3", "7"]);
  assert.deepEqual(m.past(old, active, NOW).map((e) => e.id), ["9", "8"]);
  assert.deepEqual(active.map((e) => m.isLive(e, NOW)), [false, false, true, false, false]);
});
