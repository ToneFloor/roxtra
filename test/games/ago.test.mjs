// Ported from test/unit/updatedago.test.mjs, checks unchanged. Its timer tests are in data.test.mjs: the timer is the core's now.
import assert from "node:assert/strict";
import test from "node:test";
import { fakeChrome, load } from "../kit.mjs";
const m = await load(null, { code: `export * from "./features/games/logic/ago"; export { settingsReady } from "./core/settings/store";` });
fakeChrome(); await m.settingsReady(); // the dates follow the "Date format" setting
const { MIN, HOUR, DAY } = m;

test("agoText boundaries", () => {
  const now = new Date(2026, 11, 18, 15, 0, 0).getTime(); // local 3 pm
  const at = (ms) => m.agoText(now - ms, now, "en-US");
  assert.equal(at(0), "just now");
  assert.equal(at(-5000), "just now"); // clock skew: a future time is "just now"
  assert.equal(at(MIN - 1), "just now");
  assert.equal(at(MIN), "1 minute ago");
  assert.equal(at(2 * MIN - 1), "1 minute ago");
  assert.equal(at(2 * MIN), "2 minutes ago");
  assert.equal(at(12 * MIN + 30_000), "12 minutes ago");
  assert.equal(at(HOUR - 1), "59 minutes ago");
  assert.equal(at(HOUR), "1 hour ago");
  assert.equal(at(2 * HOUR), "2 hours ago");
  assert.equal(at(DAY - 1), "23 hours ago");
  assert.equal(at(DAY), "yesterday"); // 3 pm the day before
  assert.equal(m.agoText(new Date(2026, 11, 17, 0, 0, 0).getTime(), now, "en-US"), "yesterday"); // first instant of yesterday
  assert.equal(m.agoText(new Date(2026, 11, 16, 23, 59, 59).getTime(), now, "en-US"), "Dec 16, 2026"); // the day before yesterday: the date
  // just after midnight: 20 hours ago is still "hours", 25 hours ago is two calendar days back, so the date
  const early = new Date(2026, 11, 18, 0, 30).getTime();
  assert.equal(m.agoText(early - 20 * HOUR, early, "en-US"), "20 hours ago");
  assert.equal(m.agoText(early - 25 * HOUR, early, "en-US"), "Dec 16, 2026");
  assert.match(m.exactText(now, "en-US"), /December 18, 2026.*3:00:00/);
});

test("tickDelay cadence", () => {
  assert.equal(m.tickDelay(0), 30_000);
  assert.equal(m.tickDelay(HOUR - 1), 30_000);
  assert.equal(m.tickDelay(HOUR), 5 * MIN);
  assert.equal(m.tickDelay(DAY - 1), 5 * MIN);
  assert.equal(m.tickDelay(DAY), 30 * MIN);
});
