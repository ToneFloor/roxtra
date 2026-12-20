// Request budget on a LIVE public profile (logged out, read-only): every extension-initiated API call is made at most
// once per page load (bundles share one cache / in-flight map / CSRF token through shared/shared.ts), at most one
// CSRF 403 handshake, and the shared DOM waiter has disconnected by the time the page settles.
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const BUDGET = 9; // audit: 13 before the refactor (logged out); 9 after. Guard rail against regressions
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-prof-"));
const ctx = await chromium.launchPersistentContext(userDir, { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
try {
  if (!ctx.serviceWorkers().length) await ctx.waitForEvent("serviceworker", { timeout: 15000 }).catch(() => {});
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable"); await cdp.send("Runtime.enable");
  const reqs = new Map(); const isolated = [];
  cdp.on("Network.requestWillBeSent", (e) => {
    const init = e.initiator.url || e.initiator.stack?.callFrames?.[0]?.url || e.initiator.stack?.parent?.callFrames?.[0]?.url || "";
    if (init.startsWith("chrome-extension://") && e.request.method !== "OPTIONS") reqs.set(e.requestId, { m: e.request.method, u: e.request.url });
  });
  cdp.on("Network.responseReceived", (e) => { const r = reqs.get(e.requestId); if (r) r.s = e.response.status; });
  cdp.on("Runtime.executionContextCreated", (e) => { if (e.context.auxData?.type === "isolated" && e.context.name === "Roxtra") isolated.push(e.context.id); });
  await page.goto("https://www.roblox.com/users/156/profile", { waitUntil: "load", timeout: 60000 });
  await page.waitForSelector("#roxtra-profileextras", { state: "attached", timeout: 25000 });
  await page.waitForTimeout(10000);
  const list = [...reqs.values()];
  const byKey = new Map();
  for (const r of list) { const k = `${r.m} ${r.u}`; (byKey.get(k) ?? byKey.set(k, []).get(k)).push(r.s); }
  for (const r of list) console.log(`  ${r.s ?? "?"} ${r.m} ${r.u.slice(0, 110)}`);
  const dups = [...byKey].filter(([, st]) => st.filter((s) => s !== 403).length > 1);
  check("no API call made twice", dups.length === 0, dups.map(([k, s]) => `${k} x${s.length}`).join(" | "));
  const csrf403 = list.filter((r) => r.m !== "GET" && r.s === 403).length;
  check("at most one CSRF handshake (403) for all bundles", csrf403 <= 1, `403s=${csrf403}`);
  // The Limiteds card (profile.limiteds) reads only when it is on screen; on a short logged-out profile it is. Its own budget:
  // the module, one can-view check, one collectibles page per 100 limiteds (this profile has under 100) and one thumbnail batch.
  const lim = list.filter((r) => /content\/limiteds-ui\.js$|\/can-view-inventory$|\/assets\/collectibles\?/.test(r.u) || (/thumbnails\.roblox\.com\/v1\/assets\?/.test(r.u) && r === list.filter((x) => /thumbnails\.roblox\.com\/v1\/assets\?/.test(x.u)).find((x) => list.indexOf(x) > list.findIndex((y) => /\/assets\/collectibles\?/.test(y.u)))));
  check("Limiteds card requests within its budget (4)", lim.length <= 4, `count=${lim.length}`);
  // the budget is for Roblox API calls: lazy ROXTRA modules (chrome-extension://.../content/*-ui.js, read from disk, no network) do not count.
  // Stale since the 2026-12 lazy-module splits (navbal-ui, accounts-ui, chat-ui, completion-ui) pushed the count to 11 with 7 API calls.
  const rest = list.filter((r) => !lim.includes(r) && !r.u.startsWith("chrome-extension://"));
  check(`total extension requests within budget (${BUDGET}), Limiteds card counted above`, rest.length > 0 && rest.length <= BUDGET, `count=${rest.length}`);
  check("no users/N twice and one group-roles version", !list.some((r) => /groups\/v2\/users\/\d+\/groups\/roles/.test(r.u)));
  // shared registry: one per isolated world, all waiters done and the shared observer gone after settling
  await page.waitForTimeout(9000); // longest profile waitFor ceiling is 15 s + 3 s
  const st = isolated.length ? (await cdp.send("Runtime.evaluate", { contextId: isolated[isolated.length - 1], returnByValue: true,
    expression: "(() => { const s = globalThis.__roxtraShared; return s ? { v: s.v, waiters: s.waits.list.size, obs: !!s.waits.obs, cached: s.cache.size } : null })()" })).result.value : null;
  check("shared registry present in the extension world", !!st, JSON.stringify(st));
  check("shared DOM waiter: no live observer after settle (all waiters resolved or timed out)", st && !st.obs && st.waiters === 0, JSON.stringify(st));
} finally { await ctx.close(); fs.rmSync(userDir, { recursive: true, force: true }); }
const fail = results.filter((x) => !x).length;
console.log(`\n${results.length - fail}/${results.length} passed`);
process.exit(fail ? 1 : 0);
