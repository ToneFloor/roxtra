// "Appear as In Studio", the page's side. Breaks if: Studio is sent while you play, while it can't be known whether you do, or from a tab nobody sees.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeChrome, fakePage, fakeRoblox, later, load } from "../kit.mjs";

const signedIn = () => { const page = fakePage(), user = page.el("meta", { name: "user-data" }); user.dataset = { userid: "10" }; page.head.append(user); };
/** What the page sent, with this answer about your own status. */
async function pulses(status) {
  fakeChrome(); chrome.runtime.sendMessage = async () => ({ ok: true, value: "studio" });
  signedIn();
  const sent = fakeRoblox((q) => q.url.endsWith("/users/authenticated") ? { json: { id: 10 } } : q.url.includes("/presence/users") ? status() : { json: {} });
  const { start } = await load("features/accounts/presence.feature.ts"), life = new AbortController();
  start({ signal: life.signal, get: () => true, watch() {}, on() {}, undo() {}, every: () => () => {} });
  await later(250); life.abort();
  assert.ok(sent.some((q) => q.url.includes("/presence/users")), "it looked first");
  return sent.filter((q) => q.url.endsWith("/pulse")).length;
}
const as = (userPresenceType) => ({ json: { userPresences: [{ userId: 10, userPresenceType }] } });

/** What the user reads after a yes to "Appear offline?", when the worker then answers this. */
async function told(answer) {
  fakeChrome(); const answers = ["ask", answer]; chrome.runtime.sendMessage = async () => ({ ok: true, value: answers.shift() });
  signedIn(); const said = globalThis.__said = [], life = new AbortController();
  const { start } = await load("features/accounts/presence.feature.ts", { stub: { "ui/window.shared": "export const confirm = async () => true;", "ui/toast.shared": "export const toast = (t) => { globalThis.__said.push(t); };" } });
  start({ signal: life.signal, get: (id) => id === "presence.offline", watch() {}, on() {}, undo() {}, every: () => () => {} });
  await later(50); life.abort();
  assert.deepEqual(answers, [], "asked, and the yes was passed on");
  return said;
}
test("a yes that did not work is said, not only one that did", async () => {
  assert.deepEqual((await told("offline")).map((t) => t.kind), ["good"]);
  for (const answer of [null, "ask"]) { const said = await told(answer); assert.deepEqual(said.map((t) => t.kind), ["bad"]); assert.match(said[0].text, /still see you online/); }
});

test("online: sent; playing: not", async () => { assert.equal(await pulses(() => as(1)), 1); assert.equal(await pulses(() => as(2)), 0); });
test("your status can't be read, or is not in the answer: you may be playing, so nothing is sent", async () => {
  assert.equal(await pulses(() => ({ status: 400 })), 0); assert.equal(await pulses(() => ({ json: { userPresences: [] } })), 0);
});
test("the tab was hidden while it looked: nothing is sent", async () => { assert.equal(await pulses(() => { document.hidden = true; return as(1); }), 0); });
