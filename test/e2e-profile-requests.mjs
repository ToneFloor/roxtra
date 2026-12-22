// Request budget on a LIVE public profile (logged out, read-only): every extension-initiated API call is made at most
// once per page load (every feature asks through the one core, which holds one cache, one in-flight map and one CSRF token), at most one
// CSRF 403 handshake, and nothing of ours keeps working once the page has settled.
import path from "node:path";
import { launchTempContext } from "./temp-profile.mjs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const BUDGET = 9; // audit: 13 before the refactor (logged out); 9 after. Guard rail against regressions
const ctx = await launchTempContext("rx-prof-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
try {
  if (!ctx.serviceWorkers().length) await ctx.waitForEvent("serviceworker", { timeout: 15000 }).catch(() => {});
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable"); await cdp.send("Runtime.enable");
  const reqs = new Map(); const worlds = new Map(); // our private world in the page itself, and in each frame
  cdp.on("Network.requestWillBeSent", (e) => {
    const init = e.initiator.url || e.initiator.stack?.callFrames?.[0]?.url || e.initiator.stack?.parent?.callFrames?.[0]?.url || "";
    if (init.startsWith("chrome-extension://") && e.request.method !== "OPTIONS") reqs.set(e.requestId, { m: e.request.method, u: e.request.url, b: e.request.postData ?? "" });
  });
  cdp.on("Network.responseReceived", (e) => { const r = reqs.get(e.requestId); if (r) r.s = e.response.status; });
  cdp.on("Runtime.executionContextCreated", ({ context: c }) => { if (c.auxData?.type === "isolated" && c.origin.startsWith("chrome-extension://")) worlds.set(c.id, c.auxData.frameId); });
  cdp.on("Runtime.executionContextDestroyed", (e) => worlds.delete(e.executionContextId)); cdp.on("Runtime.executionContextsCleared", () => worlds.clear());
  await page.goto("https://www.roblox.com/users/156/profile", { waitUntil: "load", timeout: 60000 });
  await page.waitForSelector('style[data-rx="profile/order"]', { state: "attached", timeout: 25000 });
  await page.waitForTimeout(10000);
  // 429: Roblox refused for now, and the core asks again on purpose. That is not a second question
  const list = [...reqs.values()].filter((r) => r.s !== 429);
  const byKey = new Map();
  for (const r of list) { const k = `${r.m} ${r.u} ${r.b}`; (byKey.get(k) ?? byKey.set(k, []).get(k)).push(r.s); }
  for (const r of list) console.log(`  ${r.s ?? "?"} ${r.m} ${r.u.slice(0, 110)}`);
  const dups = [...byKey].filter(([, st]) => st.filter((s) => s !== 403).length > 1);
  check("no API call made twice", dups.length === 0, dups.map(([k, s]) => `${k} x${s.length}`).join(" | "));
  const csrf403 = list.filter((r) => r.m !== "GET" && r.s === 403).length;
  check("at most one CSRF handshake (403) for all bundles", csrf403 <= 1, `403s=${csrf403}`);
  // The Limiteds card (profile.limiteds) reads only when it is on screen; on a short logged-out profile it is. Its own budget:
  // one can-view check, one collectibles page per 100 limiteds (this profile has under 100) and one thumbnail batch.
  const lim = list.filter((r) => /\/can-view-inventory$|\/assets\/collectibles\?/.test(r.u) || (/thumbnails\.roblox\.com\/v1\/assets\?/.test(r.u) && r === list.filter((x) => /thumbnails\.roblox\.com\/v1\/assets\?/.test(x.u)).find((x) => list.indexOf(x) > list.findIndex((y) => /\/assets\/collectibles\?/.test(y.u)))));
  check("Limiteds card requests within its budget (4)", lim.length <= 4, `count=${lim.length}`);
  // the budget is for Roblox API calls: lazy ROXTRA files (chrome-extension://.../f/*.js, read from disk, no network) do not count.
  // Stale since the 2026-12 lazy-module splits (navbal-ui, accounts-ui, chat-ui, completion-ui) pushed the count to 11 with 7 API calls.
  const rest = list.filter((r) => !lim.includes(r) && !r.u.startsWith("chrome-extension://"));
  check(`total extension requests within budget (${BUDGET}), Limiteds card counted above`, rest.length > 0 && rest.length <= BUDGET, `count=${rest.length}`);
  check("no users/N twice and one group-roles version", !list.some((r) => /groups\/v2\/users\/\d+\/groups\/roles/.test(r.u)));
  // one core per page, and it is quiet after settling. 0.8.0 took its page observer away once the last waiter had its answer. Now ONE observer stays
  // on purpose (it puts our parts back when Roblox redraws), so what counts is measured: no request any more, and next to no work when the page changes.
  const before = reqs.size;
  await page.waitForTimeout(9000); // longest wait for a part of the profile is 15 s
  check("quiet after settling: no request in 9 s", reqs.size === before, [...reqs.values()].slice(before).map((r) => `${r.m} ${r.u.slice(0, 100)}`).join(" | "));
  const top = (await cdp.send("Page.getFrameTree")).frameTree.frame.id, cores = [];
  for (const [contextId, frame] of worlds) if (frame === top) cores.push((await cdp.send("Runtime.evaluate", { contextId, returnByValue: true, expression: "typeof globalThis.__rx" })).result.value);
  check("one shared core in the extension world of the page", cores.length === 1 && cores[0] === "function", JSON.stringify(cores));
  await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 200 }); await cdp.send("Profiler.start");
  await page.evaluate(async () => { for (let i = 0; i < 200; i++) { const d = document.createElement("div"); d.hidden = true; document.body.append(d); await new Promise((ok) => setTimeout(ok, 5)); } });
  const { profile } = await cdp.send("Profiler.stop"), ours = new Set();
  const walk = (n, inside) => { const mine = inside || n.callFrame.url.startsWith("chrome-extension://"); if (mine) ours.add(n.id); for (const c of n.children ?? []) walk(byId.get(c), mine); };
  const byId = new Map(profile.nodes.map((n) => [n.id, n])); walk(profile.nodes[0], false);
  const ms = profile.samples.reduce((sum, id, i) => sum + (ours.has(id) ? profile.timeDeltas[i] : 0), 0) / 1000;
  check("the shared page observer costs next to nothing: under 50 ms for 200 separate changes", profile.samples.length > 100 && ms < 50, `${ms.toFixed(1)} ms in ${profile.samples.length} samples`);
} catch (e) { console.log("FAIL  threw", e.message); results.push(false); }
finally { await ctx.close(); }
const fail = results.filter((x) => !x).length;
console.log(`\n${results.length - fail}/${results.length} passed`);
process.exit(fail ? 1 : 0);
