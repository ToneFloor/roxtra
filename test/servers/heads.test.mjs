// The faces on the cards of public servers.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";

test("a face that is still being drawn, or whose answer got lost, is asked for again: three times, and only for a card that is there", async () => {
  const asked = [], timers = [], got = [], answer = (states) => { globalThis.T = async (tokens) => { asked.push(tokens.join()); if (typeof states === "number") throw Object.assign(new Error("lost"), { status: states }); return { data: tokens.map((t) => ({ requestId: t, state: states[t] ?? "Completed", imageUrl: states[t] ? "" : "https://tr.rbxcdn.com/x" })) }; }; };
  const { heads } = await load("features/servers/game/heads.ts", { stub: { "core/net": "export const read = async (_, url, o) => o.parse(await globalThis.T(o.body.map((b) => b.token)));" } });
  const card = (name) => ({ el: { isConnected: true }, face: (t) => got.push(name + t) }), picture = heads({ after: (ms, run) => timers.push([ms, run]) });
  const next = async (states) => { answer(states); const [ms, run] = timers.shift(); run(); await new Promise(setImmediate); return ms; };
  const one = card("1"), two = card("2"), three = card("3");
  picture(["a", "b", "c"], one);
  assert.equal(await next({ b: "Pending", c: "Blocked" }), 50);
  assert.equal(await next(500), 1000);
  picture(["b"], two); // waits with the first
  assert.equal(await next({}), 5000);
  assert.deepEqual([asked.splice(0), got.splice(0), timers.length], [["a,b,c", "b", "b"], ["1a", "1b", "2b"], 0]);

  picture(["d"], three);
  await next({ d: "Pending" }); three.el.isConnected = false; await next({});
  assert.deepEqual([asked.splice(0), timers.length], [["d"], 0], "its card is gone");
  picture(["d"], two); await next(400);
  assert.deepEqual([asked.splice(0), timers.length], [["d"], 0], "a clear no is not asked again");
  picture(["d"], two); for (const ms of [50, 1000, 5000, 15_000]) assert.equal(await next({ d: "Pending" }), ms);
  assert.deepEqual([asked.length, timers.length, got], [4, 0, []], "then it stops");
});
