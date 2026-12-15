// Group tools. Part A runs on PUBLIC logged-out roblox.com community pages (read-only GETs, a handful of calls).
// Part B stubs the logged-in endpoints (membership, funds, leave) so nothing real is touched. Never run against a logged-in profile.
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "rx-gx-")), { channel: "chromium", headless: true, viewport: { width: 1200, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const ORIGIN = "https://www.roblox.com";
const cors = { "access-control-allow-origin": ORIGIN, "access-control-allow-credentials": "true", "access-control-expose-headers": "retry-after,x-csrf-token", "content-type": "application/json" };
const pre = { "access-control-allow-origin": ORIGIN, "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,DELETE,OPTIONS" };
const json = (route, body, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, body: JSON.stringify(body) });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const ignorable = (m) => /rbxcdn\.com|Maximum call stack/.test(m);
try {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", e => { if (!ignorable(e.stack ?? e.message)) errs.push(e.message); });

  // ── A1. live public page, logged out: created date, visits, hidden games ──────────────
  await page.goto(`${ORIGIN}/groups/1200769/Roblox`, { waitUntil: "domcontentloaded" });   // old /groups/ shape; Roblox redirects to /communities/
  await page.waitForSelector(".rx-gx-created", { timeout: 25000 });
  check("URL redirects to /communities/ and the script still runs", /\/communities\/1200769/.test(page.url()), page.url());
  const created = await page.textContent(".rx-gx-created");
  check("created date matches the Roblox API (Oct 31, 2014)", created.trim() === "Created Oct 31, 2014", created);
  await page.waitForSelector(".rx-gx-visits", { timeout: 25000 });
  const visitsText = await page.textContent(".rx-gx-visits");
  const apiVisits = await page.evaluate(async () => {   // independent count straight from the API
    let sum = 0, cur = "";
    for (;;) { const r = await (await fetch(`https://games.roblox.com/v2/groups/1200769/gamesV2?accessFilter=2&limit=50&sortOrder=Desc${cur ? "&cursor=" + encodeURIComponent(cur) : ""}`)).json(); sum += r.data.reduce((n, g) => n + (g.placeVisits || 0), 0); if (!r.nextPageCursor) return sum; cur = r.nextPageCursor; }
  });
  check("visits pill equals the independently summed API total", visitsText.replace(/[^\d]/g, "") === String(apiVisits), `${visitsText} vs ${apiVisits}`);
  check("no role / funds pill when logged out", !(await page.$(".rx-gx-role")) && !(await page.$(".rx-gx-funds")));
  check("pills sit inside the insights container", !!(await page.$(".profile-insights-container .rx-gx-visits")));
  await page.screenshot({ path: path.join(OUT, "groups-header.png") });

  await page.click(".rx-gx-hidden");
  await page.waitForSelector(".rx-gx-card", { timeout: 30000 });
  const hiddenInfo = await page.textContent(".rx-gx-modal .rx-gx-sub");
  const liveHidden = await page.evaluate(async () => {
    const all = async (f) => { const out = []; let cur = ""; for (;;) { const r = await (await fetch(`https://games.roblox.com/v2/groups/1200769/gamesV2?accessFilter=${f}&limit=50&sortOrder=Desc${cur ? "&cursor=" + encodeURIComponent(cur) : ""}`)).json(); out.push(...r.data); if (!r.nextPageCursor) return out; cur = r.nextPageCursor; } };
    const [a, p] = await Promise.all([all(1), all(2)]); const ps = new Set(p.map(g => g.id)); return a.filter(g => !ps.has(g.id)).length;
  });
  check("hidden-games count equals independent all minus public", hiddenInfo.startsWith(`${liveHidden} hidden games`) && liveHidden > 0, `${hiddenInfo} | independent ${liveHidden}`);
  const cards = await page.$$eval(".rx-gx-modal .rx-gx-card b", els => els.length);
  check("cards shown (first page, max 48)", cards === Math.min(48, liveHidden), String(cards));
  await page.selectOption(".rx-gx-modal select >> nth=0", "name"); await page.selectOption(".rx-gx-modal select >> nth=1", "asc");
  await page.waitForTimeout(1500);
  const names = await page.$$eval(".rx-gx-modal .rx-gx-card b", els => els.map(e => e.textContent));
  const sortedNames = [...names].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
  check("sort by name ascending is alphabetical", JSON.stringify(names) === JSON.stringify(sortedNames), names.slice(0, 3).join("|"));
  await page.screenshot({ path: path.join(OUT, "groups-hidden.png") });
  await page.keyboard.press("Escape");
  await page.waitForSelector(".rx-gx-back", { state: "detached", timeout: 3000 }); // the overlay fades out before it is removed
  check("Escape closes the overlay", !(await page.$(".rx-gx-back")));

  // ── A2. live: canvas hashing of real headshots works (CORS), then the member check pipeline on a real open group ──
  const canvasOk = await page.evaluate(async () => {
    const j = await (await fetch("https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=1,2&size=48x48&format=Png")).json();
    const url = j.data.find(d => d.imageUrl)?.imageUrl; if (!url) return "no-url";
    return await new Promise(res => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => { try { const c = document.createElement("canvas"); c.width = 9; c.height = 8; const x = c.getContext("2d"); x.drawImage(i, 0, 0, 9, 8); x.getImageData(0, 0, 9, 8); res("ok"); } catch (e) { res("tainted: " + e.message); } }; i.onerror = () => res("load error"); i.src = url; });
  });
  check("real headshots are readable for hashing (CORS)", canvasOk === "ok", canvasOk);
  await page.goto(`${ORIGIN}/communities/2794513/x`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".rx-gx-check", { timeout: 25000 });
  await page.click(".rx-gx-check");
  await page.selectOption(".rx-gx-modal select", "100");
  await page.click(".rx-gx-modal .rx-gx-bar2 button");
  await page.waitForFunction(() => /Scanned|Could not|rate limiting/.test(document.querySelector(".rx-gx-modal .rx-gx-msg")?.textContent ?? ""), null, { timeout: 60000 });
  const scanMsg = await page.textContent(".rx-gx-modal .rx-gx-msg");
  check("live member scan completes", /^Scanned 100 newest members/.test(scanMsg), scanMsg);
  console.log("   live flagged rows:", await page.$$eval(".rx-gx-row", e => e.length));
  await page.screenshot({ path: path.join(OUT, "groups-members-live.png") });
  await page.keyboard.press("Escape");

  // ── B1. mocked: member check finds a clearly seeded bot ring ──────────────────────────────────
  const svg = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48">${inner}</svg>`;
  const IMG = {
    bot: svg(`<defs><linearGradient id="g"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient></defs><rect width="48" height="48" fill="url(#g)"/>`),
    a: svg(`<defs><linearGradient id="g" x1="1" x2="0"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient></defs><rect width="48" height="48" fill="url(#g)"/>`),
    b: svg(`<rect width="48" height="48" fill="#888"/><rect x="0" y="0" width="48" height="12" fill="#000"/><rect x="0" y="12" width="12" height="36" fill="#fff"/>`),
    c: svg(`<rect width="48" height="48" fill="#fff"/><rect x="5" y="0" width="5" height="48" fill="#000"/><rect x="16" y="0" width="5" height="48" fill="#000"/><rect x="27" y="0" width="5" height="48" fill="#000"/><rect x="38" y="0" width="5" height="48" fill="#000"/>`),
  };
  const roles = { groupId: 77, roles: [{ id: 1, name: "Guest", rank: 0 }, { id: 2, name: "Member", rank: 1 }, { id: 4, name: "Member B", rank: 1 }, { id: 3, name: "Admin", rank: 250 }] };
  const mem = (id, dn, role = 2) => ({ user: { userId: id, username: "user" + id, displayName: dn }, role: { id: role, name: role === 2 ? "Member" : "Admin", rank: role === 2 ? 1 : 250 } });
  const members = [mem(1, "xXbotXx"), mem(2, "xXbotXx"), mem(3, "xXbotXx"), mem(4, "xXbotXx"), mem(5, "xXbotXx"), mem(6, "xXbotXx"), mem(7, "Alice"), mem(8, "Bob"), mem(9, "Cara"), mem(10, "Boss", 3), { ...mem(11, "xXbotXx"), role: { id: 4, name: "Member B", rank: 1 } }];
  const imgFor = { 1: "bot", 2: "bot", 3: "bot", 4: "bot", 5: "bot", 6: "bot", 7: "a", 8: "b", 9: "c", 10: "bot", 11: "bot" };
  let memberCalls = 0;
  await page.route("https://groups.roblox.com/v1/groups/2794513/roles**", r => json(r, roles));
  await page.route("https://groups.roblox.com/v1/groups/2794513/users**", r => { memberCalls++; json(r, { previousPageCursor: null, nextPageCursor: null, data: members }); });
  await page.route("https://thumbnails.roblox.com/v1/users/avatar-headshot**", r => {
    const ids = new URL(r.request().url()).searchParams.get("userIds").split(",").map(Number);
    json(r, { data: ids.map(id => ({ targetId: id, state: "Completed", imageUrl: `https://tr.rbxcdn.com/mock/${imgFor[id]}/${id}.svg` })) });
  });
  await page.route("https://tr.rbxcdn.com/mock/**", r => { const k = /mock\/(\w+)\//.exec(r.request().url())[1]; r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "content-type": "image/svg+xml" }, body: IMG[k] }); });
  await page.goto(`${ORIGIN}/communities/2794513/x`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".rx-gx-check", { timeout: 25000 });
  await page.waitForTimeout(500);
  check("member list not fetched before the click", memberCalls === 0);
  const writes = []; const onReq = (r) => { if ((/^(DELETE|PUT|PATCH)$/.test(r.method()) || (r.method() === "POST" && /groups\.roblox\.com/.test(r.url()) && !/\/realtime\/token/.test(r.url()))) && /roblox\.com/.test(r.url())) writes.push(r.method() + " " + r.url()); }; page.on("request", onReq);
  await page.click(".rx-gx-check"); await page.selectOption(".rx-gx-modal select", "100"); await page.click(".rx-gx-modal .rx-gx-bar2 button");
  await page.waitForFunction(() => /Scanned/.test(document.querySelector(".rx-gx-modal .rx-gx-msg")?.textContent ?? ""), null, { timeout: 20000 });
  const rows = await page.$$eval(".rx-gx-row", els => els.map(e => ({ uid: e.dataset.uid, score: e.querySelector(".rx-gx-score").textContent, why: e.textContent })));
  check("exactly the 7 seeded bots are flagged, incl. one in a second rank-1 role (not Alice/Bob/Cara, not the Admin)", rows.length === 7 && rows.every(r => [1,2,3,4,5,6,11].includes(Number(r.uid))), JSON.stringify(rows.map(r => r.uid)));
  check("score = name 7x (35) + 7 identical avatars (30) = 65", rows.every(r => r.score === "Score 65"), rows[0]?.score);
  check("reason text names both signals", /display name used by 7/.test(rows[0].why) && /near-identical to 6 others/.test(rows[0].why), rows[0].why);
  page.off("request", onReq);
  check("scan is read-only (no DELETE/PUT/PATCH, no POST to the groups API)", writes.length === 0, writes.join(","));
  await page.screenshot({ path: path.join(OUT, "groups-members-mock.png") });
  await page.keyboard.press("Escape");

  // ── B2. mocked: viewer role + funds pill on a real page ───────────────────────────────────────────
  let membership = { userRole: { role: { name: "Admin", rank: 250 } }, permissions: { groupEconomyPermissions: { spendGroupFunds: true, viewGroupPayouts: false } } };
  let fundsCalls = 0;
  // Only the extension's own calls (no urlLocale param) get the stub; Roblox's own page calls stay real so its React app does not crash on an incomplete body.
  const own = (r) => !/urlLocale/.test(r.request().url());
  await page.route(/groups\.roblox\.com\/v1\/groups\/1200769\/membership/, r => own(r) ? json(r, membership) : r.continue());
  await page.route(/economy\.roblox\.com\/v1\/groups\/1200769\/currency/, r => { fundsCalls++; json(r, { robux: 12345 }); });
  await page.route(/groups\.roblox\.com\/v1\/groups\/1200769\/settings/, r => own(r) ? json(r, { areGroupFundsVisible: false }) : r.continue());
  await page.goto(`${ORIGIN}/communities/1200769/x`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".rx-gx-funds", { timeout: 25000 });
  check("role pill shows viewer's role", (await page.textContent(".rx-gx-role")) === "Your role: Admin");
  const funds = await page.textContent(".rx-gx-funds");
  check("funds pill shows balance, marked private", funds === "R$ 12,345 (private)", funds);
  check("funds pill links to the revenue page", (await page.getAttribute(".rx-gx-funds", "href")) === "/communities/configure?id=1200769#!/revenue/summary");
  await page.screenshot({ path: path.join(OUT, "groups-role-funds.png") });
  // member without funds permission: role yes, funds no and no currency call
  membership = { userRole: { role: { name: "Member", rank: 1 } }, permissions: { groupEconomyPermissions: { spendGroupFunds: false, viewGroupPayouts: false } } };
  fundsCalls = 0;
  await page.goto(`${ORIGIN}/communities/1200769/x`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".rx-gx-role", { timeout: 25000 }); await page.waitForTimeout(1200);
  check("no funds pill and no currency request without permission", !(await page.$(".rx-gx-funds")) && fundsCalls === 0);
  // settings off -> nothing injected
  await setSettings({ "groups.viewerRole": false, "groups.fundsPill": false, "groups.createdDate": false, "groups.placeVisits": false, "groups.hiddenGames": false, "groups.memberCheck": false });
  await page.goto(`${ORIGIN}/communities/1200769/x`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".profile-insights-container", { timeout: 25000 }); await page.waitForTimeout(1500);
  check("all toggles off -> no Roxtra group UI", !(await page.$(".rx-gx-role, .rx-gx-funds, .rx-gx-created, .rx-gx-visits, .rx-gx-bar")));
  await setSettings({ "groups.viewerRole": true, "groups.fundsPill": true, "groups.createdDate": true, "groups.placeVisits": true, "groups.hiddenGames": true, "groups.memberCheck": true });

  // ── B3. mocked: bulk leave ──────────────────────────────────────────────────────────────────────
  const stub = "<!doctype html><title>c</title><body style='font:16px sans-serif'><h1>My communities (stub)</h1></body>";
  await page.route(`${ORIGIN}/communities`, r => r.fulfill({ status: 200, contentType: "text/html", body: stub }));
  await page.route("https://users.roblox.com/v1/users/authenticated", r => json(r, { id: 10, name: "me" }));
  const row = (id, name, rank, rn) => ({ group: { id, name }, role: { rank, name: rn } });
  await page.route(/groups\.roblox\.com\/v1\/users\/10\/groups\/roles/, r => json(r, { data: [row(101, "Zeta Club", 1, "Member"), row(102, "Mine", 255, "Owner"), row(103, "Beta Fans", 5, "Mod"), row(104, "Gamma Guild", 1, "Member"), row(105, "Alpha Crew", 1, "Member")] }));
  const deletes = []; let haveToken = false, tried103 = 0;
  await page.route(/groups\.roblox\.com\/v1\/groups\/(\d+)\/users\/10$/, r => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    if (!haveToken) { haveToken = true; return json(r, { errors: [] }, 403, { "x-csrf-token": "tok123" }); }   // csrf handshake
    const id = Number(/groups\/(\d+)\/users/.exec(req.url())[1]);
    deletes.push({ id, method: req.method(), t: Date.now(), tok: req.headers()["x-csrf-token"] });
    if (id === 103 && tried103++ === 0) return json(r, {}, 429, { "retry-after": "1" });
    if (id === 104) return json(r, { errors: [{ code: 500 }] }, 500);
    json(r, {});
  });
  // default OFF
  await page.goto(`${ORIGIN}/communities`, { waitUntil: "domcontentloaded" }); await page.waitForTimeout(1500);
  check("bulk leave is OFF by default (no button)", !(await page.$("#rx-gx-leave")));
  await setSettings({ "groups.bulkLeave": true });
  await page.goto(`${ORIGIN}/communities`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-gx-leave button", { timeout: 8000 });
  await page.waitForTimeout(400);
  check("nothing requested before click", deletes.length === 0);
  await page.click("#rx-gx-leave button"); await page.waitForSelector(".rx-gx-pick");
  const listed = await page.$$eval(".rx-gx-pick b", e => e.map(x => x.textContent));
  check("owned community is not listed; others A-Z", JSON.stringify(listed) === JSON.stringify(["Alpha Crew", "Beta Fans", "Gamma Guild", "Zeta Club"]), listed.join("|"));
  check("Leave button disabled with nothing selected", await page.$eval(".rx-gx-go", b => b.disabled));
  await page.screenshot({ path: path.join(OUT, "groups-leave-list.png") });
  // pick Alpha(105), Beta(103), Gamma(104); leave Zeta(101) unselected
  for (const gid of [105, 103, 104]) await page.check(`.rx-gx-pick[data-gid="${gid}"] input`);
  check("counter updates", (await page.textContent(".rx-gx-bar2 .rx-gx-sub")) === "3 of 4 selected");
  await page.click(".rx-gx-go");
  await page.waitForSelector(".rx-gx-confirm");
  const conf = await page.$$eval(".rx-gx-confirm li", e => e.map(x => x.textContent));
  check("confirm lists exactly the 3 chosen", JSON.stringify(conf) === JSON.stringify(["Alpha Crew (id 105)", "Beta Fans (id 103)", "Gamma Guild (id 104)"]), conf.join("|"));
  await page.screenshot({ path: path.join(OUT, "groups-leave-confirm.png") });
  await page.click(".rx-gx-no"); await page.waitForTimeout(300);
  check("Cancel -> still nothing sent, and the selection is kept", deletes.length === 0 && (await page.$$eval(".rx-gx-pick input:checked", e => e.length)) === 3);
  await page.click(".rx-gx-go"); await page.waitForSelector(".rx-gx-yes"); await page.click(".rx-gx-yes");
  await page.waitForSelector(".rx-gx-result", { timeout: 30000 });
  const res = await page.textContent(".rx-gx-result");
  const order = deletes.map(d => d.id);
  check("only the confirmed groups are DELETEd, in list order, 103 retried after 429", JSON.stringify(order) === JSON.stringify([105, 103, 103, 104]), order.join(","));
  check("never touched unselected 101 or owned 102", !order.includes(101) && !order.includes(102));
  check("DELETE verb with the csrf token from the handshake", deletes.every(d => d.method === "DELETE" && d.tok === "tok123"));
  const gaps = deletes.slice(1).map((d, i) => d.t - deletes[i].t);
  check("calls spaced: >=1.3s between different groups, >= retry-after (1s) between a 429 and its retry", gaps.every((g, i) => deletes[i + 1].id === deletes[i].id ? g >= 950 : g >= 1300), gaps.join(","));
  check("summary: 2 of 3 left, 1 failed", /Left 2 of 3\. 1 failed\./.test(res), res);
  const lis = await page.$$eval(".rx-gx-modal li", e => e.map(x => x.textContent));
  check("result names who left and who failed", lis.includes("Left: Alpha Crew") && lis.includes("Left: Beta Fans") && lis.includes("Failed (500): Gamma Guild"), lis.join("|"));
  await page.screenshot({ path: path.join(OUT, "groups-leave-result.png") });

  check("no page errors from the extension", errs.length === 0, errs.join(" | "));
} catch (e) { console.log("FAIL  exception", e.message); results.push(false); }
await ctx.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
