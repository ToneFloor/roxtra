// "Appear as In Studio", the page's side. Breaks if: Studio is sent while you play, while it can't be known whether you do, or from a tab nobody sees.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";

/** What the page sent, with this answer about your own status. */
async function pulses(status) {
  fakeChrome(); chrome.runtime.sendMessage = async () => ({ ok: true, value: "studio" });
  const page = fakePage(), user = page.el("meta", { name: "user-data" }); user.dataset = { userid: "10" }; page.head.append(user);
  const sent = fakeRoblox((q) => q.url.endsWith("/users/authenticated") ? { json: { id: 10 } } : q.url.includes("/presence/users") ? status() : { json: {} });
  const { start } = await load("features/accounts/presence.feature.ts"), life = new AbortController();
  start({ signal: life.signal, get: () => true, watch() {}, on() {}, every: () => () => {} });
  await later(250); life.abort();
  assert.ok(sent.some((q) => q.url.includes("/presence/users")), "it looked first");
  return sent.filter((q) => q.url.endsWith("/pulse")).length;
}
const as = (userPresenceType) => ({ json: { userPresences: [{ userId: 10, userPresenceType }] } });

test("online: sent; playing: not", async () => { assert.equal(await pulses(() => as(1)), 1); assert.equal(await pulses(() => as(2)), 0); });
test("your status can't be read, or is not in the answer: you may be playing, so nothing is sent", async () => {
  assert.equal(await pulses(() => ({ status: 400 })), 0); assert.equal(await pulses(() => ({ json: { userPresences: [] } })), 0);
});
test("the tab was hidden while it looked: nothing is sent", async () => { assert.equal(await pulses(() => { document.hidden = true; return as(1); }), 0); });
