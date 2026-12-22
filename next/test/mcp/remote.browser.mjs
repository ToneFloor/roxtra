// Remote control in a real Chromium: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/mcp/remote.browser.mjs   About 20 s.
// The helper is played by a fake port in the worker; no request leaves the browser. Loading parts after a restart or an update: test/core/parts.browser.mjs.
// Breaks if: Connect or Disconnect does nothing, a tool group's file does not load, a call is not in the activity list, streamer mode shows whom a
// call was about, a failed disconnect says it worked, or Share sends without a connection or another community's roles.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { configPage, GID, ME, routes } from "../communities/mocks.mjs";
import { closeWelcome, press, until as reads } from "../look/page.mjs";

const b = await openBrowser(), base = await b.worker.evaluate(() => chrome.runtime.getURL("options/"));
const get = (k) => b.worker.evaluate(async (key) => (await chrome.storage.local.get(key))[key], k);
const until = async (what, ask) => { for (let i = 0; i < 50; i++) { if (await ask()) return; await new Promise((r) => setTimeout(r, 100)); } assert.fail(what); };
b.ctx.setDefaultTimeout(5000);
/** One part. A failed one is printed and the rest goes on; only a part that needs what a failed one left behind is skipped. */
const passed = new Set(); let bad = 0;
const step = async (name, needs, run) => {
  const missing = needs.filter((x) => !passed.has(x));
  if (missing.length) { bad++; console.log(`SKIP ${name}: needs "${missing.join('", "')}"`); return; }
  try { await run(); passed.add(name); console.log(`PASS ${name}`); } catch (e) { bad++; console.log(`FAIL ${name}: ${String(e.message).split("\n").slice(0, 6).join(" | ")}`); }
};
try {
  await closeWelcome(b.ctx); // it lies over our tabs, and a covered tab draws nothing
  await b.ctx.addCookies([{ name: ".ROBLOSECURITY", value: "fake-login", domain: ".roblox.com", path: "/", secure: true, httpOnly: true }]);
  // The permission is given by hand in the browser's own window, which a script can't press.
  await b.worker.evaluate(() => {
    const port = globalThis.fakePort = { sent: [], opened: 0, refuse: "", ls: new Set(), say: (m) => { for (const f of port.ls) f(m); } };
    chrome.permissions.contains = async () => true;
    chrome.runtime.connectNative = () => { port.opened++; port.ls.clear(); return {
      postMessage(m) { port.sent.push(m); if (m.reqId) setTimeout(() => port.say({ reqId: m.reqId, ok: m.op !== port.refuse, connected: true, live: true, hasReport: m.op === "share", takenAt: null, ...(port.guests ? { guests: port.guests } : {}) }), 5); },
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
    await p.goto(base + "popup.html"); await press(p.getByRole("button", { name: /Remote control/ })); return p;
  };
  const says = (p, want) => reads(() => p.locator("#mcp-st").textContent(), want, "the popup says", 5000);
  const toggle = (p) => press(p.locator("#mcp-btn"));

  const page = await b.page(`/communities/configure?id=${GID}#!/roles`, configPage, routes()), card = page.locator("#rx-gc");
  const pick = async (field, role) => {
    await press(card.getByRole("button", { name: new RegExp(`^${field}: `) }));
    await press(page.locator("[role=listbox]:not([inert])").getByRole("option", { name: role })); // inert: the list before this one, still fading out
    await card.getByRole("button", { name: new RegExp(`^${field}: ${role}`) }).waitFor();
  };
  const share = async (want) => { await page.bringToFront(); await press(card.getByRole("button", { name: "Share with MCP" })); await reads(() => card.locator(".say span[role=status]").textContent(), want, "the report says", 5000); };
  await step("two roles picked", [], async () => {
    await press(card.getByRole("button", { name: "Community tools" })); await press(card.getByRole("tab", { name: "Roles" }));
    await press(card.getByRole("button", { name: /Load permissions/ })); await card.getByText("Permissions loaded").waitFor();
    await pick("Compare", "Mod"); await pick("With", "Admin");
  });
  await step("share, not connected: says so and sends nothing", ["two roles picked"], async () => {
    await share("Connect MCP in the ROXTRA toolbar panel first."); assert.equal((await sent("share")).length, 0);
  });

  let p;
  await step("connect", [], async () => {
    p = await popup(); await says(p, "Nothing is shared until you connect. Connecting restarts ROXTRA once, and that locks your saved accounts.");
    await toggle(p); await says(p, /^Connected\./);
    assert.equal(await get("mcp.connected"), true); assert.match(await p.locator("#mcp-btn").textContent(), /Disconnect/);
  });
  // a wrong argument, so the group's own file must answer and Roblox is not asked
  const CALLS = [["group.info", {}, /groupId/], ["users.byNames", { usernames: [] }, /usernames/], ["dev.games", {}, /universeId/], ...["create.upload", "exp.experience", "ops.ads", "eco.wallet", "social.friends"].map((op) => [op, { action: "nope" }, /Unknown action nope/])];
  for (const [op, params, want] of CALLS) await step(`call ${op}`, ["connect"], async () => { const r = await rpc(op, params); assert.equal(r.ok, false); assert.match(r.error, want, op); });
  await step("dry run", ["connect"], async () => assert.equal((await rpc("group.join", { groupId: 7, dryRun: true })).data.title, "Join community"));

  await step("the list in the open popup follows", ["dry run"], async () => {
    await p.bringToFront(); await p.locator("#mcp-log-list").getByText("community 7").waitFor(); assert.equal(await p.locator("#mcp-log-list .lg").count(), 9);
  });
  await step("a guest's call is listed with who made it", ["the list in the open popup follows"], async () => {
    const r = await rpc("guest", { guest: { name: "partner", account: ME, robuxPerDay: 0, allow: [] }, op: "accounts.list", params: {} }); assert.equal(r.code, "forbidden");
    await p.locator("#mcp-log-list").getByText("by partner").waitFor();
  });
  await step("the window says who the account is shared with", ["connect"], async () => {
    await b.worker.evaluate(() => { globalThis.fakePort.guests = ["partner"]; });
    const q = await popup(); await reads(() => q.locator("#mcp-st").textContent(), /shared with partner: they can use it now/, "the popup says", 5000); await q.close();
    await b.set({ "streamer.preset": "streaming" }); try { const z = await popup(); await reads(() => z.locator("#mcp-st").textContent(), /shared with somebody/, "the popup says", 5000); await z.close(); } finally { await b.set({ "streamer.preset": "off" }); await b.worker.evaluate(() => { delete globalThis.fakePort.guests; }); }
  });
  await step("share, connected", ["two roles picked", "connect"], async () => {
    await share("Shared Mod → Admin with MCP.");
    const [{ snapshot }] = await sent("share"); assert.deepEqual([snapshot.groupId, snapshot.viewerId, snapshot.roles.map((r) => r.name)], [GID, ME, ["Mod", "Admin"]]);
  });
  await step("streamer mode hides whom a call was about, and who made it", ["a guest's call is listed with who made it"], async () => {
    await b.set({ "streamer.preset": "streaming" });
    try {
      const q = await popup(); await q.locator("#mcp-log-list .lg").first().waitFor();
      assert.doesNotMatch(await q.locator("#mcp-log-list").textContent(), /community 7|partner/); await q.close();
    } finally { await b.set({ "streamer.preset": "off" }); }
  });

  await step("a refused disconnect says so and stays connected", ["connect"], async () => {
    p = await popup(); await says(p, /^Connected\./); await b.worker.evaluate(() => { globalThis.fakePort.refuse = "disconnect"; });
    try { await toggle(p); await says(p, /Could not disconnect/); assert.equal(await get("mcp.connected"), true); } finally { await b.worker.evaluate(() => { globalThis.fakePort.refuse = ""; }); }
  });
  await step("disconnect", ["connect"], async () => {
    await p.bringToFront(); await toggle(p); await says(p, /^Disconnected\./); assert.equal(await get("mcp.connected"), false);
  });
  await step("no error", [], async () => assert.deepEqual(b.errors.filter((e) => !/net::ERR/.test(e)), []));
  await step("no request left the browser", [], async () => assert.deepEqual(b.leaks, []));
  console.log(bad ? `FAIL remote: ${bad} not passed` : "PASS remote"); process.exitCode = bad ? 1 : 0;
} finally { await b.close(); }
