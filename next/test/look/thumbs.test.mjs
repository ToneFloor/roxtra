// Breaks if: one of Roblox's requests is changed that is not its picture list, or the script does something while the switches are off.
import assert from "node:assert/strict";
import { load } from "../kit.mjs";
const { run } = await load("features/look/thumbs.early.ts");
const BATCH = "https://thumbnails.roblox.com/v1/batch", list = [{ requestId: "a", targetId: 1, type: "AvatarHeadShot", includeBackground: true, includeProfileFrame: true }, { requestId: "b", targetId: 2, type: "Asset" }], body = JSON.stringify(list);
function world(flag) {
  const sent = [], store = new Map(flag ? [["rx.thumbs", flag]] : []);
  class XHR { open(m, u) { this.u = u; } send(b) { sent.push([this.u, b]); } }
  const fetch = (u, o) => { sent.push([String(u), o?.body, o]); return "answer"; };
  Object.assign(globalThis, { window: { fetch }, XMLHttpRequest: XHR, localStorage: { getItem: (k) => store.get(k) ?? null, removeItem: (k) => store.delete(k) } });
  const was = [XHR.prototype.open, XHR.prototype.send]; run();
  return { sent, store, touched: window.fetch !== fetch || XHR.prototype.open !== was[0] || XHR.prototype.send !== was[1], xhr: (u, b) => { const x = new XHR(); x.open("POST", u); x.send(b); return sent.at(-1)[1]; }, fetch: (u, b) => { assert.equal(window.fetch(u, b === undefined ? undefined : { method: "POST", body: b }), "answer"); return sent.at(-1)[1]; } };
}
assert.equal(world("").touched, false);
const both = world("includeBackground includeProfileFrame"); assert.equal(both.store.size, 0, "for one page");
const plain = JSON.stringify([{ requestId: "a", targetId: 1, type: "AvatarHeadShot" }, list[1]]);
for (const go of [both.xhr, both.fetch]) {
  assert.equal(go(BATCH, body), plain); assert.equal(go(new URL(BATCH), body), plain);
  for (const [u, b] of [["https://thumbnails.roblox.com/v1/batchother", body], ["https://evil.com/?https://thumbnails.roblox.com/v1/batch", body], ["https://apis.roblox.com/x", body], [BATCH, "not json"], [BATCH, "null"], [BATCH, "[null]"], [BATCH, ' [{"targetId":1}]']]) assert.equal(go(u, b), b, `${u} ${b}`);
}
const form = new FormData(); assert.equal(both.fetch(BATCH, form), form); both.fetch(BATCH); assert.equal(both.sent.at(-1)[2], undefined);
assert.deepEqual(JSON.parse(world("includeBackground").xhr(BATCH, body))[0], { requestId: "a", targetId: 1, type: "AvatarHeadShot", includeProfileFrame: true });
// one request object used twice: first for pictures, then for something else
const { sent } = world("includeBackground"), x = new XMLHttpRequest(); x.open("POST", BATCH); x.open("POST", "/other"); x.send(body); assert.equal(sent[0][1], body);
console.log("thumbs: ok");
