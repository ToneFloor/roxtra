// Remote control in a real Chromium: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/mcp/remote.browser.mjs   About 20 s.
// The helper is played by a fake port in the worker; no request leaves the browser. Loading parts after a restart or an update: test/core/parts.browser.mjs.
// Breaks if: Connect or Disconnect does nothing, a tool group's file does not load, a call is not in the activity list, streamer mode shows whom a
// call was about, a failed disconnect says it worked, or Share sends without a connection or another community's roles.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { configPage, GID, ME, routes } from "../communities/mocks.mjs";

const b = await openBrowser(), base = await b.worker.evaluate(() => chrome.runtime.getURL("options/"));
const get = (k) => b.worker.evaluate(async (key) => (await chrome.storage.local.get(key))[key], k);
const until = async (what, ask) => { for (let i = 0; i < 50; i++) { if (await ask()) return; await new Promise((r) => setTimeout(r, 100)); } assert.fail(what); };
b.ctx.setDefaultTimeout(5000);
try {
  await b.ctx.addCookies([{ name: ".ROBLOSECURITY", value: "fake-login", domain: ".roblox.com", path: "/", secure: true, httpOnly: true }]);
  // The permission is given by hand in the browser's own window, which a script can't press.
  await b.worker.evaluate(() => {
    const port = globalThis.fakePort = { sent: [], opened: 0, refuse: "", ls: new Set(), say: (m) => { for (const f of port.ls) f(m); } };
    chrome.permissions.contains = async () => true;
    chrome.runtime.connectNative = () => { port.opened++; port.ls.clear(); return {
      postMessage(m) { port.sent.push(m); if (m.reqId) setTimeout(() => port.say({ reqId: m.reqId, ok: m.op !== port.refuse, connected: true, live: true, hasReport: m.op === "share", takenAt: null }), 5); },
      disconnect() {}, onMessage: { addListener: (f) => port.ls.add(f) }, onDisconnect: { addListener() {} },
    }; };
  });
  const sent = (op) => b.worker.evaluate((o) => globalThis.fakePort.sent.filter((m) => m.op === o), op);
  let n = 0;
  /** What a chat gets for one call. */
  const rpc = async (op, params) => {
    const id = `t${++n}`; await b.worker.evaluate((m) => globalThis.fakePort.say(m), { type: "rpc", id, op, params });
    let r; await until(`${op} did not answer`, async () => r = (await sent("rpc_result")).find((m) => m.id === id)); return r;
  };

  const popup = async () => {
    const p = await b.ctx.newPage(); p.on("pageerror", (e) => b.errors.push(String(e)));
    await p.addInitScript(() => { for (const k of ["request", "contains", "remove"]) chrome.permissions[k] = async () => true; });
    await p.goto(base + "popup.html"); await p.getByRole("button", { name: /Remote control/ }).click(); return p;
  };
  // not connected: Share says so and sends nothing
  const page = await b.page(`/communities/configure?id=${GID}#!/roles`, configPage, routes()), card = page.locator("#rx-gc");
  await card.getByRole("button", { name: "Community tools" }).click(); await card.getByRole("tab", { name: "Roles" }).click();
  await card.getByRole("button", { name: /Load permissions/ }).click(); await card.getByText("Permissions loaded").waitFor();
  const pick = async (field, role) => { await card.getByRole("button", { name: field }).click(); await page.getByRole("option", { name: role }).or(page.getByRole("menuitemradio", { name: role })).click(); };
  await pick(/Compare/, /Mod/); await pick(/With/, /Admin/);
  const share = card.getByRole("button", { name: "Share with MCP" });
  await share.click(); await card.getByText("Connect MCP in the ROXTRA toolbar panel first.").waitFor(); assert.equal((await sent("share")).length, 0);

  // connect
  let p = await popup(); await p.locator("#mcp-st", { hasText: "Nothing is shared until you connect." }).waitFor();
  await p.locator("#mcp-btn").click(); await p.locator("#mcp-st", { hasText: /^Connected\./ }).waitFor();
  assert.equal(await get("mcp.connected"), true); assert.match(await p.locator("#mcp-btn").textContent(), /Disconnect/);

  // one call to every group: a wrong argument, so the group's own file must answer and Roblox is not asked
  for (const [op, params, says] of [["group.info", {}, /groupId/], ["users.byNames", { usernames: [] }, /usernames/], ["dev.games", {}, /universeId/], ...["create.upload", "exp.experience", "ops.ads", "eco.wallet", "social.friends"].map((op) => [op, { action: "nope" }, /Unknown action nope/])]) {
    const r = await rpc(op, params); assert.equal(r.ok, false); assert.match(r.error, says, op);
  }
  assert.equal((await rpc("group.join", { groupId: 7, dryRun: true })).data.title, "Join community");
  // the list in the open popup follows
  await p.locator("#mcp-log-list").getByText("community 7").waitFor(); assert.equal(await p.locator("#mcp-log-list .lg").count(), 9);
  await b.set({ "streamer.preset": "streaming" }); await p.close(); p = await popup(); await p.locator("#mcp-log-list .lg").first().waitFor();
  assert.doesNotMatch(await p.locator("#mcp-log-list").textContent(), /community 7/, "streamer mode hides whom it was about");
  await b.set({ "streamer.preset": "off" });

  // share, connected
  await page.bringToFront(); await share.click(); await card.getByText("Shared Mod → Admin with MCP.").waitFor();
  const [{ snapshot }] = await sent("share"); assert.deepEqual([snapshot.groupId, snapshot.viewerId, snapshot.roles.map((r) => r.name)], [GID, ME, ["Mod", "Admin"]]);

  // disconnect: the helper refuses first
  await p.bringToFront(); await b.worker.evaluate(() => { globalThis.fakePort.refuse = "disconnect"; });
  await p.locator("#mcp-btn").click(); await p.locator("#mcp-st", { hasText: "Could not disconnect" }).waitFor(); assert.equal(await get("mcp.connected"), true);
  await b.worker.evaluate(() => { globalThis.fakePort.refuse = ""; });
  await p.locator("#mcp-btn").click(); await p.locator("#mcp-st", { hasText: /^Disconnected\./ }).waitFor(); assert.equal(await get("mcp.connected"), false);
  assert.deepEqual(b.errors.filter((e) => !/net::ERR/.test(e)), []); assert.deepEqual(b.leaks, []);
  console.log("PASS remote");
} finally { await b.close(); }
