// The greeting's own picture address. Breaks if: a page script can make the greeting load a picture from anywhere, another account's face shows, or it never gets old.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "../kit.mjs";

const box = new Map();
globalThis.localStorage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => void box.set(k, v), removeItem: (k) => void box.delete(k) };
const URL_ = "https://tr.rbxcdn.com/30DAY-AvatarHeadshot-ABC-Png/150/150/AvatarHeadshot/Webp/noFilter", KEY = "rx.motd.head";

test("kept for this user for a day, in 0.8.0's shape; anything a page could plant is not used", async () => {
  const m = await load("features/home-friends/home/head.ts"), put = (o) => box.set(KEY, typeof o === "string" ? o : JSON.stringify({ uid: 10, url: URL_, t: Date.now() - 1000, ...o }));
  assert.equal(m.keptHead(10), null, "nothing yet");
  m.keepHead(10, URL_); assert.deepEqual(Object.keys(JSON.parse(box.get(KEY))), ["uid", "url", "t"]); assert.equal(m.keptHead(10), URL_);
  assert.equal(m.keptHead(11), null, "another account");
  put({ t: Date.now() - 86_400_001 }); assert.equal(m.keptHead(10), null, "a day old");
  for (const t of [Date.now() + 60_000, "1", null, NaN]) { put({ t }); assert.equal(m.keptHead(10), null, `time ${t}`); }
  for (const url of ["http://tr.rbxcdn.com/a", "https://evil.example/a", "https://rbxcdn.com.evil.example/a", "https://evil.example/.rbxcdn.com/a", "https://tr.rbxcdn.com@evil.example/a", "https://evilrbxcdn.com/a", "https://tr.rbxcdn.com:8080/a", "javascript:alert(1)//.rbxcdn.com/", "data:image/svg+xml,x", `${URL_} x`, `${URL_}"`, 5, null]) { put({ url }); assert.equal(m.keptHead(10), null, String(url)); }
  for (const s of ["", "null", "5", "[]", "{"]) { put(s); assert.equal(m.keptHead(10), null, s); }
  put({}); assert.equal(m.keptHead(10), URL_); m.keepHead(10, null); assert.equal(box.has(KEY), false, "forgotten");
  globalThis.localStorage = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); }, removeItem() { throw new Error("blocked"); } };
  assert.equal(m.keptHead(10), null); m.keepHead(10, URL_); m.keepHead(10, null);
});
