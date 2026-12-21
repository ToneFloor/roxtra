// Saved data. What breaks: one tab erasing another's change, a failed read turning into an empty list, one account seeing another's list.
import assert from "node:assert/strict";
import fs from "node:fs";
import * as esbuild from "esbuild";
import { beforeEach, test } from "node:test";
import { fakeChrome, fakePage, load, startWorker } from "../kit.mjs";

let chrome, data, w;
const tab = () => load("core/store.ts"); // its own copy, like another tab
beforeEach(async () => { fakePage(); chrome = fakeChrome(); data = chrome.storage.local.data; w = await startWorker("export const worker = {};"); });
const add = (x) => (have) => ({ "rx.l": [...(have["rx.l"] ?? []), x] });

test("two tabs and the worker add to one list at the same moment: nothing is lost", async () => {
  const [a, b] = [await tab(), await tab()], L = ["rx.l"];
  await Promise.all(Array.from({ length: 6 }, (_, i) => [a.updateFor(1, L, add("a" + i)), b.updateFor(1, L, add("b" + i)), w.as((c) => c.updateFor(1, L, add("c" + i)))]).flat());
  assert.equal(new Set(data["rx.l@1"]).size, 18);
  assert.deepEqual(Object.keys(data), ["rx.l@1"]);
});

test("a failed read or write rejects and changes nothing", async () => {
  data["rx.l@1"] = ["old"];
  const a = await tab(), real = chrome.storage.local.get;
  chrome.storage.local.get = async () => { throw new Error("storage broken"); };
  await assert.rejects(a.updateFor(1, ["rx.l"], () => ({ "rx.l": [] })), /storage broken/);
  await assert.rejects(a.readFor(1, ["rx.l"]), /storage broken/);
  chrome.storage.local.get = real;
  assert.deepEqual(data["rx.l@1"], ["old"]);
  assert.equal(await a.updateFor(1, ["rx.l"], () => null), null);
  chrome.storage.local.set = async () => { throw new Error("full"); };
  await assert.rejects(a.updateFor(1, ["rx.l"], add(1)), /full/);
  assert.deepEqual(data["rx.l@1"], ["old"]);
});

test("accounts are apart, and no account means no read and no write", async () => {
  const a = await tab();
  await a.updateFor(1, ["rx.l"], () => ({ "rx.l": "one" })); await a.updateFor(2, ["rx.l"], () => ({ "rx.l": "two" }));
  assert.deepEqual([await a.readFor(1, ["rx.l"]), await a.readFor(2, ["rx.l"]), await a.readFor(3, ["rx.l"])], [{ "rx.l": "one" }, { "rx.l": "two" }, {}]);
  for (const bad of [0, null, undefined, NaN, 1.5, -1, "x"]) await assert.rejects(async () => a.updateFor(bad, ["rx.l"], () => ({ "rx.l": 1 })), /No account/);
  assert.deepEqual(a.unscoped("rx.pt.recent@42"), { key: "rx.pt.recent", uid: 42 }); assert.equal(a.unscoped("rx.pt.recent"), null); assert.equal(a.unscoped("rx@0"), null);
});

test("a page script can't use it to change the settings, the vault or MCP's records", async () => {
  const a = await tab();
  for (const key of ["roxtra.settings", "rx.accounts.vault", "rx.accounts.restore", "mcp.jobs", "other"]) {
    await assert.rejects(a.update([key], () => ({ [key]: 1 })), /can't change/, key);
    assert.deepEqual(await w.send("swap", { keys: [key], seen: "", next: {} }), { ok: false, error: "Not readable" }, key);
  }
  assert.deepEqual(await w.send("swap", { keys: ["rx.a"], seen: "", next: { "rx.b": 1 } }), { ok: false, error: "Not readable" }, "only keys it read");
  assert.deepEqual(data, {});
});

test("lists from before accounts existed go to one account, once, and never over what it has", async () => {
  Object.assign(data, { "rx.a": 1, "rx.b": 2, "rx.b@7": "mine" });
  await (await tab()).adopt(7, "g", ["rx.a", "rx.b"], 5); await (await tab()).adopt(8, "g", ["rx.a", "rx.b"], 6);
  assert.deepEqual(data, { "rx.a@7": 1, "rx.b": 2, "rx.b@7": "mine", "rx.us.mig.g": { to: 7, at: 5 } });
});

test("a family moves whole, whoever asks first and for whatever list; outfits go to the account that started the rotator", async () => {
  Object.assign(data, { "roxtra.friends.pins": [1], "roxtra.friends.track": [2], "roxtra.outfitRotator": { userId: 9 }, "roxtra.gameOutfits": { a: 1 } });
  const a = await tab();
  await a.adopt(7, "fr", ["roxtra.friends.track"], 5); await a.adopt(7, "of", [], 5);
  assert.deepEqual([data["roxtra.friends.pins@7"], data["roxtra.friends.track@7"], data["roxtra.gameOutfits@9"], data["roxtra.gameOutfits@7"], data["rx.us.mig.of"]], [[1], [2], { a: 1 }, undefined, { to: 9, at: 5 }]);
  // two years of playtime, in ONE write: split up, a browser that closes halfway leaves the rest for whoever signs in next
  const months = Array.from({ length: 24 }, (_, i) => `rx.pt.m.${i}`), set = chrome.storage.local.set, writes = [];
  for (const k of ["rx.pt.recent", "rx.pt.games", ...months]) data[k] = k;
  chrome.storage.local.set = (v) => { writes.push(Object.keys(v).length); return set.call(chrome.storage.local, v); };
  await a.adopt(7, "pt", months, 5);
  assert.deepEqual(writes, [27]);
  assert.ok(months.every((k) => data[`${k}@7`] === k && !(k in data)) && data["rx.us.mig.pt"]);
});

test("0.8.0 knows the same families", { skip: !fs.existsSync("src/shared/userStores.ts") }, async () => {
  const r = await esbuild.build({ stdin: { contents: `export { ALL_GROUPS } from "./userStores"; export { NT_USER_BASES } from "./notify"; export { PT_USER_BASES } from "./playtime";`, resolveDir: "src/shared", loader: "ts" }, bundle: true, format: "esm", write: false, logLevel: "error" });
  const old = await import("data:text/javascript;base64," + Buffer.from(r.outputFiles[0].text).toString("base64")), a = await tab();
  for (const { name, bases } of [...old.ALL_GROUPS, { name: "nt", bases: old.NT_USER_BASES }, { name: "pt", bases: old.PT_USER_BASES }]) {
    for (const k of bases) data[k] = { v: k };
    await a.adopt(3, name);
    for (const k of bases) assert.deepEqual([data[k], data[`${k}@3`]], [undefined, { v: k }], k);
  }
});

test("watchers hear their own keys only, from any tab, until they stop", async () => {
  const a = await tab(), b = await tab(), heard = [], stop = a.watchFor(1, ["rx.l"], (now) => heard.push(now));
  await b.updateFor(1, ["rx.l"], add(1)); await b.updateFor(2, ["rx.l"], add(1)); await b.updateFor(1, ["rx.other"], () => ({ "rx.other": 1 }));
  stop(); await b.updateFor(1, ["rx.l"], add(2));
  assert.deepEqual(heard, [{ "rx.l": [1] }]);
});
