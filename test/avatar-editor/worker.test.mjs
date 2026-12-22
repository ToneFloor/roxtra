// The worker's gate: who may ask, what may be asked. Breaks if: a frame without the code, from another tab, another page or after the tab moved on gets an
// answer; an address that is not listed is sent; an answer carries more headers than needed; or a change goes out for another account.
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../kit.mjs";
import { CODE, FRAME, ME, roblox, TOP, worker } from "./frame.mjs";

const W = await worker(), w = roblox();
const ask = (over = {}, from = FRAME) => W.send("rx-editor-ask", { token: CODE, method: "GET", url: "https://avatar.roblox.com/v2/avatar/avatar", headers: {}, ...over }, from);
const put = (over = {}, from = FRAME) => W.send("rx-editor-put", { token: CODE, as: ME, method: "POST", url: "https://avatar.roblox.com/v1/outfits/5/delete", body: "", ...over }, from);
const no = async (run, text) => { const n = w.asked.length, r = await run; assert.ok(!r?.ok, text); assert.equal(w.asked.length, n, `${text}: something was asked`); };

test("our own frame gets an answer, and only the headers it needs", async () => {
  const r = await ask();
  assert.equal(r.ok, true, r.error); assert.equal(r.value.status, 200); assert.equal(JSON.parse(r.value.text).playerAvatarType, "R15"); assert.ok(Object.keys(r.value.headers).every((k) => ["content-type", "retry-after", "x-ratelimit-reset"].includes(k)));
});
test("nobody else does", async () => {
  await no(ask({ token: "f".repeat(32) }), "wrong code"); await no(ask({ token: "" }), "no code");
  await no(ask({}, { ...FRAME, documentId: "x", tab: { id: 8, url: TOP.url } }), "another tab");
  await no(ask({}, { ...FRAME, documentId: "x", url: "chrome-extension://roxtra-test/options/index.html" }), "another page of ours");
  await no(ask({}, { ...FRAME, documentId: "x", tab: { id: 7, url: "https://evil.example/" } }), "framed by another site");
  await no(ask({}, TOP), "the Roblox page itself"); await no(put({}, TOP), "the Roblox page itself, a change");
  await no(ask({}, { ...FRAME, id: "other-extension" }), "another extension");
});
test("only listed lookups, with nothing hidden in the address", async () => {
  for (const url of ["https://economy.roblox.com/v1/users/10/currency", "https://auth.roblox.com/v2/logout", "https://avatar.roblox.com.evil.example/v2/avatar/avatar", "https://avatar.roblox.com/v2/avatar/avatar/../../../v1/x", "https://avatar.roblox.com/v2/avatar/avatar#x", "http://avatar.roblox.com/v2/avatar/avatar", "https://a@avatar.roblox.com/v2/avatar/avatar"])
    await no(ask({ url }), url);
  await no(ask({ method: "POST" }), "a lookup sent as POST"); await no(ask({ method: "DELETE" }), "DELETE");
});
test("a change: listed, whole, and for the account the editor was opened with", async () => {
  await no(put({ url: "https://avatar.roblox.com/v1/outfits/0/delete" }), "id 0"); await no(put({ body: { a: 1 } }), "contents where none belong"); await no(put({ method: "GET" }), "GET as a change"); await no(put({ as: 0 }), "no account");
  const r = await put({ as: 11 });
  assert.equal(r.value.state, "refused"); assert.equal(r.value.why, "account"); assert.equal(w.sent.length, 0);
  assert.equal((await put()).value.state, "done"); assert.deepEqual(w.sent.map((x) => x.method + x.url), ["POSThttps://avatar.roblox.com/v1/outfits/5/delete"]);
});
test("the tab moved on: the code is worth nothing any more", async () => {
  chrome.webNavigation.getFrame = async () => ({ documentId: "top2" });
  await no(ask({}, { ...FRAME, documentId: "frame2" }), "another Roblox page in this tab");
  chrome.webNavigation.getFrame = async () => ({ documentId: "top1" });
  await W.send("rx-editor-open", { token: CODE }, TOP); await W.send("rx-editor-close", {}, TOP);
  await no(ask(), "after closing");
});
test("messages between page and frame: anything odd is dropped", async () => {
  const l = await load("features/avatar/editor/link.ts"), good = { rxEditor: "open", token: CODE, me: ME, theme: "dark", tester: true };
  assert.deepEqual(l.readHello({ ...good, extra: 1 }), good);
  for (const bad of [null, "x", { ...good, token: "x" }, { ...good, me: "10" }, { ...good, me: -1 }, { ...good, rxEditor: "x" }]) assert.equal(l.readHello(bad), null);
  assert.deepEqual(l.readSay({ rxEditor: "tester", items: [{ id: 5, kind: "asset", x: 1 }, { id: -5, kind: "asset" }, { id: 6, kind: "script" }, null] }), { rxEditor: "tester", items: [{ id: 5, kind: "asset" }] });
  assert.equal(l.readSay({ rxEditor: "buy" }), null);
});
