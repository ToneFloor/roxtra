import assert from "node:assert/strict";
import * as esbuild from "esbuild";
const out = await esbuild.build({ entryPoints: ["src/shared/queuejoin.ts"], bundle: true, format: "esm", write: false });
const m = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

const T0 = 1_000_000;
const pres = (o, capacity = "open") => ({ ok: true, presence: o, capacity });
const JOB = "a1b2c3d4-0000-4000-8000-1234567890ab";
const joinable = { type: 2, placeId: 123, gameId: JOB, location: "Cool Game" };
const run = (events, s = m.initial()) => { const effects = []; for (const e of events) { const [n, f] = m.reduce(s, e); s = n; if (f) effects.push(f); } return { s, effects }; };

// ── presence parsing ──
for (const capacity of ["full", "unknown", null]) {
  const result = run([{ t: "start", now: T0 }, { t: "presence", now: T0 + 1, res: pres(joinable, capacity) }]);
  assert.equal(result.effects.length, 0, "must verify capacity before launching: " + capacity);
}
const unknown = run([{ t: "start", now: T0 }, ...Array.from({ length: m.MAX_ERRORS }, (_, i) =>
  ({ t: "presence", now: T0 + i, res: pres(joinable, "unknown") }))]);
assert.equal(unknown.s.phase, "failed");
assert.equal(unknown.effects.length, 0);
assert.match(m.statusLine(unknown.s, "Bob"), /Join on their profile/);
const server = { id: JOB, playing: 2, maxPlayers: 3, players: [{ id: 42 }] };
assert.equal(m.capacityOf([server], JOB, 42), "open");
assert.equal(m.capacityOf([{ ...server, playing: 3 }], JOB, 42), "full");
for (const change of [
  { id: "different" }, { id: undefined }, { players: [{ id: 9 }] }, { players: [] },
  { playing: 0 }, { playing: -1 }, { playing: null }, { playing: 1.2 }, { playing: 2 ** 53 },
  { maxPlayers: "3" }, { maxPlayers: 0 }, { maxPlayers: -1 }, { maxPlayers: 1.5 }, { maxPlayers: 2 ** 53 },
]) {
  assert.equal(m.capacityOf([{ ...server, ...change }], JOB, 42), "unknown");
}
// A server above its limit is full, even after enough polls to exhaust the error budget.
{
  const poll = (playing, i) => ({ t: "presence", now: T0 + i * 15_000,
    res: pres(joinable, m.capacityOf([{ ...server, playing }], JOB, 42)) });
  const waits = m.MAX_ERRORS + 1;
  const waiting = run([{ t: "start", now: T0 }, ...Array.from({ length: waits }, (_, i) => poll(4, i))]);
  assert.equal(waiting.effects.length, 0);
  assert.equal(waiting.s.phase, "queued");
  assert.equal(waiting.s.seen, "full");
  assert.equal(waiting.s.errors, 0);
  const opened = run([poll(2, waits), poll(2, waits + 1)], waiting.s);
  assert.equal(opened.s.launchedAt, T0 + waits * 15_000);
  assert.deepEqual(opened.effects.map((e) => e.kind), ["launch"]);
}
const raw = { userPresences: [{ userId: 9, userPresenceType: 0 }, { userId: 42, userPresenceType: 2, placeId: 123, rootPlaceId: 100, gameId: JOB, lastLocation: "Cool Game" }] };
assert.deepEqual(m.parsePresence(raw, 42), joinable, "picks the right user's row");
assert.equal(m.parsePresence(raw, 7), null);
assert.equal(m.parsePresence({ userPresences: [{ userId: 42, userPresenceType: 2, placeId: 123, gameId: "../x?y" }] }, 42).gameId, null, "a game id that is not an id is dropped (no URL injection)");
assert.equal(m.parsePresence({ userPresences: [{ userId: 42, userPresenceType: 2, placeId: "55", gameId: JOB }] }, 42).placeId, 55);
assert.equal(m.parsePresence("junk", 42), null);

// ── joinable needs BOTH ids and type 2 ──
assert.equal(m.isJoinable(joinable), true);
assert.equal(m.isJoinable({ ...joinable, gameId: null }), false, "in a game but no server id (hidden/private): not joinable");
assert.equal(m.isJoinable({ ...joinable, placeId: null }), false);
assert.equal(m.isJoinable({ ...joinable, type: 1 }), false, "online, not in a game");
assert.equal(m.isJoinable(null), false);
assert.equal(m.launchUrl(123, JOB), `roblox://experiences/start?placeId=123&gameInstanceId=${JOB}`);

// ── happy path: queue, wait, launch exactly once ──
{
  let { s, effects } = run([{ t: "start", now: T0 }]);
  assert.equal(s.phase, "queued");
  ({ s, effects } = run([
    { t: "presence", now: T0 + 15e3, res: pres({ type: 0, placeId: null, gameId: null, location: "" }) },
    { t: "presence", now: T0 + 30e3, res: pres({ type: 2, placeId: 123, gameId: null, location: "x" }) },
    { t: "presence", now: T0 + 45e3, res: pres(joinable) },
  ], s));
  assert.equal(s.phase, "launched"); assert.equal(effects.length, 1); assert.equal(effects[0].kind, "launch");
  assert.equal(effects[0].url, `roblox://experiences/start?placeId=123&gameInstanceId=${JOB}`);
  // NO REPEAT: any number of further joinable answers (late responses) change nothing and launch nothing
  const more = run(Array.from({ length: 5 }, (_, i) => ({ t: "presence", now: T0 + 60e3 + i, res: pres(joinable) })), s);
  assert.equal(more.effects.length, 0, "no second launch"); assert.equal(more.s.phase, "launched");
  assert.equal(run([{ t: "tick", now: T0 + 99e3 }], s).effects.length, 0);
  // a start() after launch is a fresh queue and may launch once more
  const again = run([{ t: "start", now: T0 + 100e3 }, { t: "presence", now: T0 + 101e3, res: pres(joinable) }], s);
  assert.equal(again.effects.length, 1, "explicit new queue = one new launch");
}

// ── start while queued is ignored (does not reset the 1 h clock) ──
{
  const { s } = run([{ t: "start", now: T0 }, { t: "start", now: T0 + 3_000_000 }]);
  assert.equal(s.startedAt, T0);
  const g = run([{ t: "tick", now: T0 + 3_600_000 }], s);
  assert.equal(g.s.phase, "gaveup", "gives up 1 h after the FIRST start");
}

// ── give up after an hour: tick and presence both honour it; a joinable answer that arrives late does NOT launch ──
{
  const q = run([{ t: "start", now: T0 }]).s;
  assert.equal(run([{ t: "tick", now: T0 + m.GIVE_UP_MS - 1 }], q).s.phase, "queued", "one ms before the hour: still queued");
  const g = run([{ t: "tick", now: T0 + m.GIVE_UP_MS }], q);
  assert.equal(g.s.phase, "gaveup"); assert.deepEqual(g.effects, [{ kind: "giveup" }]);
  const late = run([{ t: "presence", now: T0 + m.GIVE_UP_MS + 5, res: pres(joinable) }], q);
  assert.equal(late.effects.filter((x) => x.kind === "launch").length, 0, "failing-case guard: past the hour a joinable answer must not launch"); assert.equal(late.s.phase, "gaveup");
  assert.equal(run([{ t: "presence", now: T0 + 10e3, res: pres(joinable) }], g.s).effects.length, 0, "nothing after give-up");
}

// ── cancel: in-flight answers after cancel are ignored ──
{
  let { s } = run([{ t: "start", now: T0 }, { t: "cancel" }]);
  assert.equal(s.phase, "cancelled");
  const r = run([{ t: "presence", now: T0 + 5, res: pres(joinable) }], s);
  assert.equal(r.effects.length, 0, "answer that lands after Leave queue does not launch"); assert.equal(r.s.phase, "cancelled");
  assert.equal(run([{ t: "cancel" }], m.initial()).s.phase, "idle", "cancel with nothing queued changes nothing");
}

// ── errors: rate limit backs off, logged-out stops, many failures stop ──
{
  let s = run([{ t: "start", now: T0 }]).s;
  s = run([{ t: "presence", now: T0 + 1, res: { ok: false, status: 429 } }], s).s;
  assert.equal(s.phase, "queued"); assert.equal(s.seen, "ratelimited"); assert.equal(s.errors, 1);
  assert.equal(m.nextDelayMs(s, 15), 30_000, "doubles after a failure");
  const clean = run([{ t: "presence", now: T0 + 2, res: pres(null) }], s).s;
  assert.equal(clean.errors, 0); assert.equal(m.nextDelayMs(clean, 15), 15_000);
  let e = s; for (let i = 0; i < 10; i++) e = run([{ t: "presence", now: T0 + 3 + i, res: { ok: false, status: 429 } }], e).s;
  assert.equal(m.nextDelayMs({ ...clean, errors: 6 }, 60), 300_000, "capped at 5 min");
  assert.equal(e.phase, "failed", "gives up after repeated failures");
  const out = run([{ t: "start", now: T0 }, { t: "presence", now: T0 + 1, res: { ok: false, status: 401 } }]);
  assert.equal(out.s.phase, "failed"); assert.match(m.statusLine(out.s, "Bob"), /logged in/);
}

// ── interval clamp (never faster than 5 s) ──
assert.equal(m.clampPoll(1), 5); assert.equal(m.clampPoll(500), 60); assert.equal(m.clampPoll("20"), 20); assert.equal(m.clampPoll("x"), 15);
assert.equal(m.nextDelayMs(m.initial(), 0), 15_000); assert.equal(m.nextDelayMs(m.initial(), 2), 5_000);

// ── copy ──
{
  const q = run([{ t: "start", now: T0 }]).s;
  assert.match(m.statusLine(q, "Bob"), /Waiting for a seat on Bob's server\./);
  assert.match(m.statusLine(run([{ t: "presence", now: T0 + 1, res: pres({ type: 0, placeId: null, gameId: null, location: "" }) }], q).s, "Bob"), /Bob is offline/);
  assert.equal(m.statusLine(run([{ t: "cancel" }], q).s, "Bob"), "Left the queue");
  assert.equal(m.statusLine(run([{ t: "tick", now: T0 + m.GIVE_UP_MS }], q).s, "Bob"), "Left the queue after an hour without a joinable server.");
  // Streamer Mode (friends hidden): no state names the player; named lines keep the name otherwise
  const all = [];
  for (const phase of ["idle", "queued", "launched", "gaveup", "cancelled", "failed"])
    for (const seen of ["unknown", "offline", "online", "full", "unverified", "ingame", "studio", "nojoin", "ratelimited", "error"])
      for (const checks of [0, 1]) all.push({ ...q, phase, seen, checks, failStatus: 403 });
  for (const s of all) {
    const anon = m.statusLine(s, "Bob", true);
    assert.doesNotMatch(anon, /Bob/, JSON.stringify(s));
    assert.doesNotMatch(anon, /(^|\. )your friend/, "sentences start with a capital: " + anon);
  }
  assert.equal(m.statusLine({ ...q, seen: "offline", checks: 1 }, "Bob", true), "Your friend is offline. Waiting for a seat on your friend's server.");
  assert.match(m.statusLine({ ...q, seen: "offline", checks: 1 }, "Bob"), /^Bob is offline/);
  // after the launch the card says nothing more about opening: the launch notice and the card's one manual link do
  assert.equal(m.statusLine({ ...q, phase: "launched" }, "Bob"), "");
}
console.log("queuejoin.test ok");
