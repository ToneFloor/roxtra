// Live "Updated" time on game pages: text boundaries, redraw cadence, the one timer (pause while hidden, 5-minute API re-check).
import assert from "node:assert/strict";
import test from "node:test";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/updatedAgo.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));
const { MIN, HOUR, DAY, REFRESH } = m;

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

/** Fake clock + timers + visibility. */
function world(t0Age, fetched = []) {
  let now = 1_000_000_000_000, hidden = false, vis = null, seq = 0;
  const timers = new Map(), renders = [], fetches = [];
  const d = {
    now: () => now,
    setTimeout: (fn, ms) => { const id = ++seq; timers.set(id, { fn, at: now + ms, ms }); return id; },
    clearTimeout: (id) => timers.delete(id),
    hidden: () => hidden,
    onVisibility: (fn) => { vis = fn; },
    fetch: async () => { fetches.push(now); return fetched.length ? fetched.shift() : null; },
    render: (t) => renders.push({ now, text: m.agoText(t, now, "en-US") }),
  };
  const advance = async (ms) => {
    const end = now + ms;
    for (;;) {
      const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0];
      if (!next || next[1].at > end) break;
      timers.delete(next[0]); now = next[1].at; next[1].fn(); await Promise.resolve(); await Promise.resolve();
    }
    now = end;
  };
  const t0 = now - t0Age;
  return { d, t0, advance, renders, fetches, timers, setHidden: (h) => { hidden = h; vis(); }, nowOf: () => now };
}

test("one timer: 30 s under an hour, text changes 59 minutes -> 1 hour", async () => {
  const w = world(HOUR - 40_000);
  m.startLive(w.t0, w.d);
  assert.equal(w.renders.at(-1).text, "59 minutes ago");
  assert.equal(w.timers.size, 1);
  assert.equal([...w.timers.values()][0].ms, 30_000);
  await w.advance(30_000);
  assert.equal(w.renders.at(-1).text, "59 minutes ago");
  await w.advance(30_000);
  assert.equal(w.renders.at(-1).text, "1 hour ago");
  assert.equal(w.timers.size, 1, "never more than one timer");
  assert.equal([...w.timers.values()][0].ms, 5 * MIN, "every 5 minutes after the first hour");
});

test("older than a day: the API re-check caps the delay at 5 minutes", async () => {
  const w = world(3 * DAY);
  m.startLive(w.t0, w.d);
  assert.equal([...w.timers.values()][0].ms, REFRESH);
});

test("pauses while hidden, catches up on return; re-reads updated every 5 min while visible", async () => {
  const w = world(10 * MIN, []);
  const live = m.startLive(w.t0, w.d);
  assert.equal(w.fetches.length, 0, "no re-read at start (the caller just read it)");
  await w.advance(REFRESH);
  assert.equal(w.fetches.length, 1, "re-read after 5 minutes");
  w.setHidden(true);
  assert.equal(w.timers.size, 0, "no timer while hidden");
  const n = w.renders.length;
  await w.advance(2 * HOUR);
  assert.equal(w.renders.length, n, "nothing drawn while hidden");
  assert.equal(w.fetches.length, 1, "nothing fetched while hidden");
  w.setHidden(false);
  assert.equal(w.renders.at(-1).text, "2 hours ago", "redrawn at once on return");
  assert.equal(w.fetches.length, 2, "stale on return: re-read at once");
  assert.equal(w.timers.size, 1);
  live.stop();
  assert.equal(w.timers.size, 0);
});

test("a new upload found by the re-check is shown", async () => {
  const w = world(2 * HOUR);
  m.startLive(w.t0, w.d);
  assert.equal(w.renders.at(-1).text, "2 hours ago");
  w.d.fetch = async () => w.nowOf() - 30_000; // uploaded 30 s before the re-check
  await w.advance(REFRESH);
  assert.equal(w.renders.at(-1).text, "just now");
});
