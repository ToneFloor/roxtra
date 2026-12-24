// Copy outfit's purchases as the window starts them: the real gate, the core's requests, the worker's record and a fake Roblox.
// Breaks if the window's signal no longer reaches the purchase request itself: then closing during the gate's last checks still buys.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, load, startWorker } from "../kit.mjs";

const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const line = (id) => ({ key: `Asset:${id}`, kind: "Asset", id, name: `Hat ${id}`, expected: 55, resale: false });
const buys = () => R.asked.filter((q) => /purchase/.test(q.url));
const jobs = async () => Object.values((await chrome.storage.local.get("mcp.jobs"))["mcp.jobs"] ?? {});
let R;
/** A new browser: empty record, new worker with its message limits unused. */
async function world() {
  fakeChrome(); const page = fakePage("https://www.roblox.com/users/5/profile"), user = page.el("meta", { name: "user-data" });
  user.dataset = { userid: "10" }; page.head.append(user);
  R = { steps: [], at() {}, buy: () => ({ json: { purchased: true, pending: false } }) };
  const step = (name) => { R.steps.push(name); R.at(name, R.steps.filter((s) => s === name).length); };
  R.asked = fakeRoblox((q) => {
    if (/purchase/.test(q.url)) { step("purchase"); return R.buy(q); }
    const id = /assets\/(\d+)\/details/.exec(q.url)?.[1];
    step(id ? "details" : q.url.split("?")[0].split("/").at(-1));
    if (q.url.includes("/users/authenticated")) return { json: { id: 10 } };
    if (q.url.includes("/is-owned")) return { json: false };
    if (q.url.endsWith("/currency")) return { json: { robux: 1000 } };
    return id ? { json: { AssetId: +id, Name: `Hat ${id}`, PriceInRobux: 55, IsForSale: true, ProductId: 9000 + +id, Creator: { CreatorTargetId: 7, CreatorType: "User", Name: "Maker" }, CollectibleItemId: U(id), CollectibleProductId: U(50 + +id) } } : { status: 404 };
  });
  await startWorker('export { worker } from "./features/catalog-buying/worker";');
  const post = chrome.runtime.sendMessage;
  chrome.runtime.sendMessage = (m) => { step(m.type); return post(m); };
}
beforeEach(world);
/** One run. `close(step, n)`: true closes the window when that step happens for the nth time. */
async function run(ids, close = () => false) {
  const M = await load("features/profile/copy/run.ts"), stop = new AbortController(), said = [];
  R.steps.length = 0; R.at = (name, n) => { if (close(name, n)) stop.abort(); };
  const end = await M.buyRun({ signal: new AbortController().signal }, ids.map(line), { viewer: 10, signal: stop.signal, say: (key, state) => said.push(`${key} ${state}`) });
  return { ...end, said };
}

test("not closed: both are bought", async () => {
  const r = await run([1, 2]);
  assert.deepEqual([r.bought, r.text, r.bad, r.stoppedByUser, buys().length], [["Asset:1", "Asset:2"], "Bought 2 of 2.", false, false, 2]);
});

test("closed during the final purchase-lock check: nothing is sent and nothing is called bought", async () => {
  const r = await run([1], (s, n) => s === "rx-pay-lease" && n === 2); // the first takes the lock, the second is the last look before paying
  assert.ok(R.steps.filter((s) => s === "rx-pay-lease").length >= 2, "the window was closed at that check");
  assert.deepEqual([buys().length, r.bought, r.notSent, r.failed, r.unknown, r.stoppedByUser], [0, [], ["Asset:1"], null, null, true]);
  assert.deepEqual([r.text, r.bad, r.said.at(-1)], ["Bought 0 of 1. Stopped.", false, "Asset:1 notsent"]);
});

test("closed at any step before the purchase leaves: never sent, and the item can be bought later", async () => {
  await run([1]);
  const before = R.steps.slice(0, R.steps.indexOf("purchase"));
  assert.ok(before.includes("rx-pay-reserve") && before.length > 6, before.join());
  for (let k = 0; k < before.length; k++) {
    await world();
    let n = 0; const r = await run([1], () => n++ === k);
    assert.deepEqual([buys().length, r.bought, r.text], [0, [], "Bought 0 of 1. Stopped."], `closed at step ${k}, ${before[k]}`);
    assert.ok(!(await jobs()).some((j) => j.state === "sending" || j.state === "unknown"), `step ${k}: no payment stays open for something that never left`);
    assert.deepEqual([(await run([1])).bought, buys().length], [["Asset:1"], 1], `step ${k}: a new run buys it, so no lock is left behind`);
  }
});

test("closed after a purchase left: its true end is told, the next one is not sent", async () => {
  const r = await run([1, 2], (s) => s === "purchase");
  assert.deepEqual([buys().length, r.bought, r.notSent, r.text], [1, ["Asset:1"], ["Asset:2"], "Bought 1 of 2. Stopped."]);
});

test("closed after a purchase left and no answer came: unknown stays unknown and is never sent again", async () => {
  R.buy = () => "lost";
  const r = await run([1, 2], (s) => s === "purchase");
  assert.deepEqual([r.bought, r.unknown, r.failed, r.bad, buys().length], [[], "Asset:1", null, true, 1]);
  assert.match(r.text, /inventory|history|may have/i, "it says that the purchase may have gone through");
  R.buy = () => ({ json: { purchased: true, pending: false } });
  assert.deepEqual([(await run([1])).unknown, buys().length], ["Asset:1", 1]);
});
