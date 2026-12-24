// Breaks if: an event id could change the address it goes into, a running or coming event is listed as past, an unreadable answer reads as "no events",
// an unknown count reads as 0, or a lost picture or number stays away, or is asked for again after its card has gone.
import assert from "node:assert/strict";
import test from "node:test";
import { fakePage, load } from "../kit.mjs";
const m = await load("features/games/logic/events.ts"), NOW = Date.parse("2026-12-21T12:00:00Z");
const ev = (id, start, end, more = {}) => ({ id, title: `E${id}`, eventTime: { startUtc: start, endUtc: end }, ...more });

test("reading events", () => {
  const [a, ...rest] = m.parseEvents({ data: [ev("3", "2026-12-25T00:00:00Z", null, { subtitle: " Come ", eventCategories: [{ category: "newContent" }], thumbnails: [{ mediaId: 55 }] }), ev("../x", null, null), ev("a?b", null, null), null] });
  assert.equal(rest.length, 0, "ids that don't belong in an address are left out");
  assert.deepEqual([a.title, a.text, a.category, a.picture, a.end], ["E3", "Come", "New content", 55, null]);
  for (const bad of [null, {}, { errors: [] }]) assert.throws(() => m.parseEvents(bad));
  assert.equal(m.parseGoing({ counters: { going: 0 } }), 0); assert.equal(m.parseGoing({}), null);
});
test("only what is over, the latest first", () => {
  const all = m.parseEvents({ data: [ev("8", "2026-11-01T00:00:00Z", "2026-11-02T00:00:00Z"), ev("1", "2026-12-20T00:00:00Z", "2026-12-28T00:00:00Z"), ev("9", "2026-12-01T00:00:00Z", "2026-12-02T00:00:00Z"), ev("3", "2026-12-25T00:00:00Z", "2026-12-26T00:00:00Z"), ev("7", null, null)] });
  assert.deepEqual(m.past(all, NOW).map((e) => e.id), ["9", "8"]);
});
test("the window: a lost picture or number is asked for again, only that one, and only while its card is there", async (t) => {
  const page = fakePage(), asked = [], files = [], make = document.createElement, life = new AbortController();
  document.createElement = (tag) => { const e = make(tag); if (tag === "img") files.push(e); return e; };
  const warned = t.mock.method(console, "warn", () => {}); let lost = "number picture", status = 503; globalThis.__ask = async (what, value) => { asked.push(what); if (lost.includes(what)) throw Object.assign(new Error("lost"), { status }); return value; };
  const { showEvents } = await load("features/games/eventlist.shared.ts", { stub: {
    "core/net": "export const read = (life, url, o) => globalThis.__ask('number', { counters: { going: 1234 } }).then(o.parse);", "core/lookups": "export const thumb = () => globalThis.__ask('picture', 'https://tr.rbxcdn.com/1');",
    "ui": "export const enter = async () => {};", "ui/flow.shared": "export const card = ({ body }) => body;", "ui/window.shared": "export const openDialog = (o) => { globalThis.__win = o; return {}; };",
    "ui/list.shared": "export const list = (o) => { globalThis.__list = o; return { el: document.createElement('div') }; };",
  } });
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: NOW });
  const pass = async (ms) => { asked.length = 0; t.mock.timers.tick(ms); for (let i = 0; i < 5; i++) await new Promise(setImmediate); return asked.sort().join(); };
  showEvents({ name: "games/events", signal: life.signal }, [{ id: "9", title: "E9", text: "", category: "", end: null, picture: 55 }], false);
  const draw = () => { const c = globalThis.__list.row(globalThis.__list.items[0]); page.body.append(c); return c; }, card = draw(), went = () => card.querySelector(".went").textContent;
  await pass(0); assert.deepEqual([went(), files.length], ["", 0]);
  lost = "picture"; assert.equal(await pass(15_000), "number,picture"); assert.equal(went(), "1,234 went");
  lost = ""; assert.equal(await pass(60_000), "picture", "the number is there"); files[0].onload(); assert.equal(card.querySelectorAll("img").length, 1);
  assert.equal(await pass(600_000), "", "and then it is quiet");
  lost = "number picture"; const gone = draw(); await pass(0); gone.remove(); draw(); await pass(0); // scrolled away and back
  lost = ""; assert.equal(await pass(15_000), "number,picture", "the card that is there asks, the one that has gone does not");
  lost = "number picture"; status = 404; draw(); await pass(0); assert.deepEqual([await pass(600_000), warned.mock.callCount()], ["", 0], "a clear no is not asked again, and not said for each card");
  status = 503; draw(); await pass(0); globalThis.__win.onClose(); assert.equal(await pass(600_000), "", "closed: nothing");
});
