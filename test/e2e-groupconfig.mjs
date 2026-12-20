// Community tools on the Configure page (content/groupConfig.ts + shared/revenueView.ts) on a stand-in page with every Roblox API
// mocked: no live page load, no live call. Checks: nothing loads before the section is opened; members (role filter, search, CSV);
// bulk role change / exile are off by default, need the option AND the on-page tick, confirm the exact count, never reach the owner,
// yourself or higher ranks, are spaced and can be stopped; roles + permission compare; audit log filter/CSV; revenue analytics;
// and no write request without a confirm.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-gc-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 }, acceptDownloads: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const ORIGIN = "https://www.roblox.com";
const cors = { "access-control-allow-origin": ORIGIN, "access-control-allow-credentials": "true", "access-control-expose-headers": "retry-after,x-csrf-token", "content-type": "application/json" };
const pre = { "access-control-allow-origin": ORIGIN, "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS" };
const json = (route, body, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, body: JSON.stringify(body) });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const readDownload = async (page, click) => { const [d] = await Promise.all([page.waitForEvent("download"), click()]); const t = fs.readFileSync(await d.path(), "utf8"); return d.suggestedFilename().endsWith(".csv") ? t.replace(/^\uFEFF/, "") : t; }; // JSON keeps any BOM: JSON.parse then fails on it

const GID = 4242;
// Stand-in Configure page: Roblox's Angular page has a title and a hash-routed section below it (markup not captured: see live-selectors.md).
const html = `<!doctype html><title>configure</title><meta name="user-data" data-userid="10"><body class="rbx-body dark-theme" style="margin:0;font:14px sans-serif;background:#121215;color:#eee">
<div id="header" style="height:40px;background:#222"></div><main><div id="content" style="max-width:1100px;margin:0 auto;padding:16px">
<a href="/communities/${GID}/test">Back to Community</a><h1>Configure Test Community</h1><div class="owner-line">By owner / Community Funds</div><div class="configure-layout" style="display:flex;gap:24px"><ul style="width:180px"><li><a href="#!/members">Members</a></li><li><a href="#!/revenue/summary">Revenue</a></li></ul>
<div ng-view style="flex:1"><h2 class="group-title-with-input">Members</h2><div class="hlist avatar-cards">cards</div></div></div></div></main></body>`;

const roles = { groupId: GID, roles: [{ id: 1, name: "Guest", rank: 0, memberCount: 0 }, { id: 2, name: "Member", rank: 1, memberCount: 5 }, { id: 3, name: "Mod", rank: 100, memberCount: 1 },
  { id: 4, name: "Admin", rank: 200, memberCount: 1 }, { id: 5, name: "Owner", rank: 255, memberCount: 1 }] };
const R = Object.fromEntries(roles.roles.map((r) => [r.id, r]));
const mem = (id, name, role) => ({ user: { userId: id, username: name.toLowerCase(), displayName: name }, role: { id: role, name: R[role].name, rank: R[role].rank } });
const page1 = [mem(10, "Me", 5), mem(11, "Ada", 4), mem(12, "Ben", 3), mem(13, "Cy", 2), mem(14, "Di", 2)];
const page2 = [mem(15, "Ed", 2), mem(16, "Flo", 2), mem(17, "Gus", 2)];
const D = 86400000, NOW = Date.now();
const sale = (i, daysAgo, amount, item, name, type = "GamePass", pending = false) => ({ id: i, idHash: "s" + i, transactionType: "Sale", created: new Date(NOW - daysAgo * D - 3600000).toISOString(), isPending: pending,
  agent: { id: 900 + i, type: "User", name: "Buyer" + i }, details: { id: item, name, type }, currency: { amount, type: "Robux" } });
const salesA = [sale(1, 0, 100, 7, "VIP", "GamePass", true), sale(2, 1, 40, 8, "Coins", "DeveloperProduct"), sale(3, 2, 40, 8, "Coins", "DeveloperProduct"), sale(4, 5, 100, 7, "VIP")];
const salesB = [sale(5, 9, 60, 7, "VIP"), sale(6, 20, 20, 8, "Coins", "DeveloperProduct"), sale(7, 45, 500, 7, "VIP")];
const audit = { previousPageCursor: null, nextPageCursor: null, data: [
  { actor: { user: { userId: 10, username: "me" }, role: { name: "Owner" } }, actionType: "ChangeRank", description: { TargetName: "ben", NewRoleSetName: "Mod" }, created: new Date(NOW - D).toISOString() },
  { actor: { user: { userId: 11, username: "ada" }, role: { name: "Admin" } }, actionType: "RemoveMember", description: { TargetName: "spammer" }, created: new Date(NOW - 2 * D).toISOString() },
  { actor: { user: { userId: 11, username: "ada" }, role: { name: "Admin" } }, actionType: "ChangeRank", description: { TargetName: "cy" }, created: new Date(NOW - 3 * D).toISOString() }] };
const perms = (o) => ({ groupId: GID, role: {}, permissions: { groupMembershipPermissions: { changeRank: o.rank, removeMembers: o.kick, banMembers: false }, groupEconomyPermissions: { spendGroupFunds: o.spend } } });
const PERMS = { 2: perms({ rank: false, kick: false, spend: false }), 3: perms({ rank: true, kick: true, spend: false }), 4: perms({ rank: true, kick: true, spend: true }), 5: perms({ rank: true, kick: true, spend: true }) };

const calls = []; const writes = []; let haveToken = false;
const ignorable = (m) => /rbxcdn\.com|Maximum call stack/.test(m);
try {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", e => { if (!ignorable(e.stack ?? e.message)) errs.push(e.message); });
  page.on("request", r => { const u = r.url(); if (/roblox\.com/.test(u) && !/www\.roblox\.com\/communities\/configure/.test(u)) calls.push(r.method() + " " + u); if (/roblox\.com/.test(u) && !["GET", "OPTIONS"].includes(r.method())) writes.push(r.method() + " " + u); });
  await ctx.route(u => u.protocol !== "chrome-extension:", r => r.abort());
  await page.route(/^https:\/\/www\.roblox\.com\/communities\/configure/, r => r.fulfill({ contentType: "text/html", body: html }));
  await page.route("https://users.roblox.com/v1/users/authenticated", r => json(r, { id: 10, name: "me" }));
  await page.route(`https://groups.roblox.com/v1/groups/${GID}/membership`, r => json(r, { groupId: GID, isOwner: true, userRole: { role: { id: 5, name: "Owner", rank: 255 } }, permissions: {} }));
  await page.route(`https://groups.roblox.com/v1/groups/${GID}/roles`, r => json(r, roles));
  await page.route(new RegExp(`groups\\.roblox\\.com/v1/groups/${GID}/roles/(\\d+)/permissions`), r => json(r, PERMS[Number(/roles\/(\d+)\//.exec(r.request().url())[1])]));
  await page.route(new RegExp(`groups\\.roblox\\.com/v1/groups/${GID}/roles/(\\d+)/users`), r => { const id = Number(/roles\/(\d+)\//.exec(r.request().url())[1]); json(r, { data: [...page1, ...page2].filter(m => m.role.id === id).map(m => m.user), nextPageCursor: null }); });
  await page.route(new RegExp(`groups\\.roblox\\.com/v1/groups/${GID}/users\\?`), r => json(r, new URL(r.request().url()).searchParams.get("cursor") === "p2" ? { data: page2, nextPageCursor: null } : { data: page1, nextPageCursor: "p2" }));
  await page.route(new RegExp(`groups\\.roblox\\.com/v1/groups/${GID}/audit-log`), r => { const t = new URL(r.request().url()).searchParams.get("actionType"); json(r, t ? { ...audit, data: audit.data.filter(a => a.actionType === t) } : audit); });
  await page.route(new RegExp(`economy\\.roblox\\.com/v1/groups/${GID}/revenue/summary/`), r => json(r, { itemSaleRobux: 300, pendingRobux: 100, groupPayoutRobux: -50, affiliatePayouts: 0 }));
  await page.route(`https://economy.roblox.com/v1/groups/${GID}/currency`, r => json(r, { robux: 12345 }));
  await page.route("https://economy.roblox.com/v1/developer-exchange/info", r => json(r, { usdPerRobux: 0.0038 }));
  await page.route(new RegExp(`apis\\.roblox\\.com/transaction-records/v1/groups/${GID}/transactions`), r => { const q = new URL(r.request().url()).searchParams; if (q.get("transactionType") !== "Sale") return json(r, { data: [], nextPageCursor: null }); json(r, q.get("cursor") === "t2" ? { data: salesB, nextPageCursor: null } : { data: salesA, nextPageCursor: "t2" }); });
  await page.route("https://thumbnails.roblox.com/**", r => json(r, { data: [] }));
  await page.route("https://presence.roblox.com/v1/presence/users", r => { if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre }); json(r, { userPresences: [{ userId: 13, lastOnline: "2026-12-01T10:00:00Z" }] }, 200, { "x-csrf-token": "tok" }); });
  const sent = [];
  await page.route(new RegExp(`groups\\.roblox\\.com/v1/groups/${GID}/users/(\\d+)$`), r => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    if (!haveToken) { haveToken = true; return json(r, { errors: [] }, 403, { "x-csrf-token": "tok" }); }
    sent.push({ id: Number(/users\/(\d+)$/.exec(req.url())[1]), method: req.method(), body: req.postData(), t: Date.now() });
    json(r, {});
  });

  // ── 1. closed by default, nothing loads ──
  await page.goto(`${ORIGIN}/communities/configure?id=${GID}#!/members`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-gc", { timeout: 15000 });
  await page.waitForTimeout(800);
  check("Roblox's header is untouched: owner line still right under the title", await page.$eval("#content h1", e => e.nextElementSibling?.classList.contains("owner-line")));
  check("section sits below Roblox's Configure content (left menu + section)", await page.$eval("#rx-gc", e => e.previousElementSibling?.classList.contains("configure-layout") && e.getBoundingClientRect().top >= document.querySelector(".configure-layout").getBoundingClientRect().bottom));
  check("'Community tools' button right after Back to Community", await page.$eval("#content a[href*='/communities/']", a => a.nextElementSibling?.classList.contains("rx-gc-jump")));
  check("tab strip has no scrollbar (no vertical overflow)", await page.$eval("#rx-gc [role=tablist]", e => e.scrollHeight <= e.clientHeight && getComputedStyle(e).overflowY === "hidden"));
  check("closed by default: tabs only", await page.$eval("#rx-gc .rx-gc-body", e => e.hidden) && (await page.$$eval("#rx-gc [role=tab]", e => e.map(x => x.textContent))).join("|") === "Members|Roles|Audit log|Revenue analytics");
  check("nothing but the membership check is requested before opening", calls.every(c => /\/membership$|users\/authenticated/.test(c)), calls.join(" "));
  const box = await page.$eval("#rx-gc", e => { const r = e.getBoundingClientRect(); return [r.left, r.right]; });
  check("section stays inside the content column", box[0] >= 16 && box[1] <= 1280 - 16, box.join(","));

  await page.click(".rx-gc-jump");
  check("the 'Community tools' button opens the section", await page.$eval("#rx-gc .rx-gc-body", e => !e.hidden));
  // ── 2. members ──
  await page.click("#rx-gc [data-key=members]");
  await page.waitForFunction(() => document.querySelectorAll("#rx-gc tbody tr[data-uid]").length === 5, null, { timeout: 8000 });
  check("members: first page of 5 drawn, newest first", true);
  check("no bulk controls by default (option off)", !(await page.$("#rx-gc .rx-gc-bulk")) && !(await page.$("#rx-gc tbody input[type=checkbox]")));
  await page.click("#rx-gc button:has-text('Load more')");
  await page.waitForFunction(() => document.querySelectorAll("#rx-gc tbody tr[data-uid]").length === 8, null, { timeout: 8000 });
  check("Load more fetches page 2", calls.some(c => /users\?limit=100&sortOrder=Desc&cursor=p2/.test(c)));
  await page.fill("#rx-gc input[type=search]", "flo");
  check("search filters loaded members", (await page.$$eval("#rx-gc tbody tr[data-uid]", e => e.map(x => x.dataset.uid))).join() === "16");
  await page.fill("#rx-gc input[type=search]", "");
  await page.selectOption("#rx-gc select[aria-label=Role]", "3");
  await page.waitForFunction(() => [...document.querySelectorAll("#rx-gc tbody tr[data-uid]")].map(x => x.dataset.uid).join() === "12", null, { timeout: 8000 });
  check("role filter asks Roblox for that role's members", calls.some(c => /roles\/3\/users\?limit=100/.test(c)));
  await page.selectOption("#rx-gc select[aria-label=Role]", "0");
  await page.waitForFunction(() => document.querySelectorAll("#rx-gc tbody tr[data-uid]").length === 5, null, { timeout: 8000 });
  await page.click("#rx-gc button:has-text('Last online')");
  await page.waitForFunction(() => /2026-12-01/.test(document.querySelector("#rx-gc tr[data-uid='13']")?.textContent ?? ""), null, { timeout: 8000 });
  check("last online fills in where Roblox shares it", true);
  const csv = await readDownload(page, () => page.click("#rx-gc button:has-text('Download CSV')"));
  check("members CSV: header + one line per shown member", csv.split("\r\n")[0].startsWith("User ID,Username") && csv.trim().split("\r\n").length === 6 && /13,cy,Cy,Member,1,2,false,2026-12-01T10:00:00.000Z/.test(csv), csv.split("\r\n")[1]);
  await page.screenshot({ path: path.join(OUT, "groupconfig-members.png") });

  // ── 3. bulk: option on, tick, confirm exact count, guard, spacing, stop ──
  await setSettings({ "groups.configBulk": true });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-gc .rx-gc-bulk", { timeout: 15000 });
  await page.waitForFunction(() => document.querySelectorAll("#rx-gc tbody tr[data-uid]").length === 5, null, { timeout: 8000 });
  check("section remembers it was open", await page.$eval("#rx-gc .rx-gc-body", e => !e.hidden));
  check("bulk controls disabled until 'Enable bulk actions' is ticked", await page.$$eval("#rx-gc .rx-gc-bulk button, #rx-gc tbody input[type=checkbox]", e => e.every(x => x.disabled)));
  await page.check("#rx-gc .rx-gc-tick");
  check("own row and higher ranks cannot be ticked", await page.$eval("#rx-gc tr[data-uid='10'] input", e => e.disabled) && !(await page.$eval("#rx-gc tr[data-uid='11'] input", e => e.disabled)));
  const roleOpts = await page.$$eval("#rx-gc .rx-gc-bulk select option", e => e.map(x => x.textContent));
  check("target roles are below your rank, never Owner or Guest", JSON.stringify(roleOpts) === JSON.stringify(["Admin (rank 200)", "Mod (rank 100)", "Member (rank 1)"]), roleOpts.join("|"));
  for (const id of [12, 13, 14]) await page.check(`#rx-gc tr[data-uid='${id}'] input`);
  await page.selectOption("#rx-gc .rx-gc-bulk select", "3");
  await page.click("#rx-gc .rx-gc-bulk button:has-text('Change role')");
  await page.waitForSelector("#rx-confirm");
  const conf = await page.textContent("#rx-confirm");
  check("confirm names the exact count (Mod already in Mod is skipped)", /Change the role of 2 members\?/.test(conf) && /Skipped 1 member: already in that role/.test(conf) && /Change 2 roles/.test(conf), conf.slice(0, 160));
  await page.click("#rx-confirm .rx-cf-no");
  await page.waitForTimeout(400);
  check("Cancel sends nothing", sent.length === 0 && writes.filter(w => !/presence/.test(w)).length === 0, writes.join(" "));
  await page.click("#rx-gc .rx-gc-bulk button:has-text('Change role')");
  await page.waitForSelector("#rx-confirm .rx-cf-yes"); await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForFunction(() => /Changed 2 of 2/.test(document.querySelector("#rx-gc .rx-gc-prog")?.textContent ?? ""), null, { timeout: 15000 });
  check("PATCH only the 2 confirmed members with the new role id", JSON.stringify(sent.map(s => [s.id, s.method, s.body])) === JSON.stringify([[13, "PATCH", '{"roleId":3}'], [14, "PATCH", '{"roleId":3}']]), JSON.stringify(sent));
  check("writes spaced at least 1 s apart", sent.length === 2 && sent[1].t - sent[0].t >= 1000, String(sent[1]?.t - sent[0]?.t));
  check("rows show the new role", (await page.textContent("#rx-gc tr[data-uid='13']")).includes("Mod"));
  // exile with Stop after the first
  sent.length = 0;
  await page.click("#rx-gc .rx-gc-bulk button:has-text('Clear')");
  await page.click("#rx-gc button:has-text('Load more')");
  await page.waitForFunction(() => document.querySelectorAll("#rx-gc tbody tr[data-uid]").length === 8, null, { timeout: 8000 });
  for (const id of [15, 16, 17]) await page.check(`#rx-gc tr[data-uid='${id}'] input`);
  await page.click("#rx-gc .rx-gc-bulk button:has-text('Exile')");
  await page.waitForSelector("#rx-confirm .rx-cf-yes.rx-cf-danger");
  check("exile confirm is the danger style with the exact count", /Exile 3 members\?/.test(await page.textContent("#rx-confirm")));
  await page.click("#rx-confirm .rx-cf-yes");
  await page.waitForFunction(() => /1 of 3/.test(document.querySelector("#rx-gc .rx-gc-prog")?.textContent ?? ""), null, { timeout: 8000 });
  await page.$eval("#rx-gc .rx-gc-prog button", b => b.click());
  await page.waitForFunction(() => /Exiled/.test(document.querySelector("#rx-gc .rx-gc-prog")?.textContent ?? ""), null, { timeout: 8000 });
  const progTxt = await page.textContent("#rx-gc .rx-gc-prog");
  check("Stop ends the run: 1 DELETE, 2 not done", sent.length === 1 && sent[0].method === "DELETE" && sent[0].id === 15 && /2 not done/.test(progTxt), progTxt + " " + JSON.stringify(sent.map(s => s.id)));
  check("the exiled member leaves the table", !(await page.$("#rx-gc tr[data-uid='15']")));
  await page.screenshot({ path: path.join(OUT, "groupconfig-bulk.png") });

  // ── 4. roles ──
  await page.click("#rx-gc [data-key=roles]");
  await page.waitForSelector("#rx-gc [role=tabpanel]:not([hidden]) button:has-text('Load permissions')", { timeout: 8000 });
  const rolesRows = await page.$$eval("#rx-gc [role=tabpanel]:not([hidden]) table tbody tr", e => e.map(x => x.children[1].textContent + ":" + x.children[2].textContent));
  check("roles with member counts, highest rank first", rolesRows.join("|") === "Owner:1|Admin:1|Mod:1|Member:5|Guest:0", rolesRows.join("|"));
  await page.click("#rx-gc button:has-text('Load permissions')");
  await page.waitForSelector("#rx-gc select[aria-label=Compare]", { timeout: 8000 });
  check("one permissions request per role above Guest", calls.filter(c => /roles\/\d+\/permissions/.test(c)).length === 4);
  await page.selectOption("#rx-gc select[aria-label=Compare]", "2");
  await page.check("#rx-gc label:has-text('Only differences') input");
  check("one role + Only differences asks for a second role", (await page.textContent("#rx-gc [role=tabpanel]:not([hidden]) .rx-gc-msg")) === "Choose a second role.");
  await page.uncheck("#rx-gc label:has-text('Only differences') input");
  await page.selectOption("#rx-gc select[aria-label=With]", "3");
  const heads = await page.$$eval("#rx-gc [role=tabpanel]:not([hidden]) table", (t) => [...t.at(-1).querySelectorAll("thead th")].map((x) => x.textContent).slice(2));
  const pcsv = await readDownload(page, () => page.click("#rx-gc [role=tabpanel]:not([hidden]) button:has-text('Download CSV')"));
  check("columns follow Compare then With (Member before higher-ranked Mod)", heads.join() === "Member,Mod" && pcsv.split("\r\n")[0] === "Area,Permission,Member (1),Mod (100)", heads.join() + " / " + pcsv.split("\r\n")[0]);
  await page.check("#rx-gc label:has-text('Only differences') input");
  const diff = await page.$$eval("#rx-gc .rx-gc-diff", e => e.map(x => x.children[1].textContent));
  check("compare Member vs Mod: only the differing permissions", JSON.stringify(diff) === JSON.stringify(["Change ranks", "Kick members"]), diff.join("|"));
  const agentJson = JSON.parse(await readDownload(page, () => page.click("#rx-gc button:has-text('Agent JSON')")));
  check("Agent JSON: only the picked Member -> Mod, viewer 10, no member data", agentJson.from === 2 && agentJson.to === 3 && agentJson.viewerId === 10 && agentJson.groupId === GID
    && agentJson.roles.map((r) => r.id).join() === "2,3" && !/memberCount|members/.test(JSON.stringify(agentJson)), JSON.stringify(agentJson).slice(0, 160));
  await page.click("#rx-gc button:has-text('Share with MCP')");
  await page.waitForSelector("#rx-gc .rx-gc-note [role=status]:has-text('Connect MCP')", { timeout: 8000 });
  check("Share with MCP without Connect: refused by the worker, says how to connect", true);
  await page.screenshot({ path: path.join(OUT, "groupconfig-mcp.png") });
  await page.selectOption("#rx-gc select[aria-label=Compare]", "4");
  check("changing Compare clears With and hides Agent JSON", await page.$eval("#rx-gc select[aria-label=With]", (s) => s.value) === "" && !(await page.$("#rx-gc button:has-text('Agent JSON')")));
  check("With never offers the Compare role itself", !(await page.$$eval("#rx-gc select[aria-label=With] option", (o) => o.map((x) => x.value))).includes("4"));
  await page.selectOption("#rx-gc select[aria-label=With]", "2");
  await page.route("https://users.roblox.com/v1/users/authenticated", r => json(r, { id: 11, name: "other" }));
  let switchedDl = false; const onDl = () => { switchedDl = true; }; page.on("download", onDl);
  await page.click("#rx-gc button:has-text('Agent JSON')");
  await page.waitForSelector("#rx-gc .rx-gc-note:has-text('Reload the page')", { timeout: 8000 });
  await page.waitForTimeout(500); page.off("download", onDl);
  check("account switched: Agent JSON saves nothing and says reload", !switchedDl);
  await page.route("https://users.roblox.com/v1/users/authenticated", r => json(r, { id: 10, name: "me" }));
  await page.screenshot({ path: path.join(OUT, "groupconfig-roles.png") });

  // ── 5. audit log ──
  await page.click("#rx-gc [data-key=audit]");
  await page.waitForFunction(() => document.querySelectorAll("#rx-gc [role=tabpanel]:not([hidden]) tbody tr").length === 3, null, { timeout: 8000 });
  await page.fill("#rx-gc input[aria-label='Search the audit log']", "spammer");
  check("audit search", (await page.$$eval("#rx-gc [role=tabpanel]:not([hidden]) tbody tr", e => e.length)) === 1);
  await page.fill("#rx-gc input[aria-label='Search the audit log']", "");
  await page.selectOption("#rx-gc select[aria-label=Action]", "ChangeRank");
  await page.waitForFunction(() => document.querySelectorAll("#rx-gc [role=tabpanel]:not([hidden]) tbody tr").length === 2, null, { timeout: 8000 });
  check("action filter asks Roblox (actionType=ChangeRank)", calls.some(c => /audit-log\?limit=100&sortOrder=Desc&actionType=ChangeRank/.test(c)));
  const acsv = await readDownload(page, () => page.click("#rx-gc [role=tabpanel]:not([hidden]) button:has-text('Download CSV')"));
  check("audit CSV has the 2 filtered entries", acsv.trim().split("\r\n").length === 3 && acsv.startsWith("Date (UTC),Actor ID"), acsv.split("\r\n")[1]);

  // ── 6. revenue analytics; the hash picks the tab ──
  await page.evaluate(() => { location.hash = "#!/revenue/summary"; });
  await page.waitForSelector("#rx-gc .rx-an-chart svg", { timeout: 10000 });
  await page.waitForFunction(() => /back to/.test(document.querySelector("#rx-gc .rx-an-note")?.textContent ?? "") && !/still loading|retrying/i.test(document.querySelector("#rx-gc .rx-an-note")?.textContent ?? ""), null, { timeout: 10000 });
  check("the Revenue hash selects the Revenue analytics tab", await page.$eval("#rx-gc [data-key=revenue]", e => e.getAttribute("aria-selected") === "true"));
  check("records loaded for 2x the range (page 2 needed for the compare)", calls.some(c => /transactions\?transactionType=Sale&limit=100&sortOrder=Desc&cursor=t2/.test(c)));
  const tiles = await page.$$eval("#rx-gc .rx-an-tile", e => e.map(x => x.textContent));
  check("last 30 days revenue = 360, -28% vs the 500 before", /R\$ 360/.test(tiles[0]) && /-28%/.test(tiles[0]), tiles[0]);
  check("pending and funds tiles", tiles.some(t => /Pending in range/.test(t) && /R\$ 100/.test(t)) && tiles.some(t => /R\$ 12,345/.test(t) && /Funds available/.test(t)), tiles.join(" | "));
  check("DevEx value tile", tiles.some(t => /DevEx/.test(t) && /\$/.test(t)));
  check("30 daily bars area drawn", (await page.$$eval("#rx-gc .rx-an-chart g[data-key]", e => e.length)) >= 30 && (await page.$$eval("#rx-gc .rx-an-chart rect.rx-an-b, #rx-gc .rx-an-chart rect.rx-an-p", e => e.length)) >= 4);
  const top = await page.$$eval("#rx-gc .rx-an-cols section:nth-child(2) tr td:first-child .rx-an-name", e => e.map(x => x.textContent));
  check("best sellers: VIP then Coins", top.join("|") === "VIP|Coins", top.join("|"));
  const cats = await page.$$eval("#rx-gc .rx-an-cols section:nth-child(1) tr", e => e.map(x => x.textContent));
  check("by category from Roblox's summary, pending listed apart", cats.some(t => /Sales of goods/.test(t)) && cats.some(t => /Community payouts/.test(t) && /-R\$ 50/.test(t)) && cats.some(t => /Pending/.test(t)), cats.join(" | "));
  await page.hover("#rx-gc .rx-an-chart g[data-key]:last-of-type");
  check("hovering a bar shows its tooltip", await page.$eval("#rx-gc .rx-an-tip", e => !e.hidden && /R\$/.test(e.textContent)));
  const rcsv = await readDownload(page, () => page.click("#rx-gc button:has-text('Chart CSV')"));
  check("chart CSV: header + 30 days", rcsv.startsWith("Day,Robux,Pending Robux,Transactions") && rcsv.trim().split("\r\n").length >= 31);
  await page.screenshot({ path: path.join(OUT, "groupconfig-revenue.png"), fullPage: true });
  await page.selectOption("#rx-gc select[aria-label=Bars]", "week");
  check("weekly bars", (await page.$$eval("#rx-gc .rx-an-chart g[data-key]", e => e.length)) <= 6);

  check("only confirmed writes left the page (plus the read-only presence POST)", writes.filter(w => !/presence\.roblox\.com/.test(w)).every(w => /^(PATCH|DELETE) https:\/\/groups\.roblox\.com\/v1\/groups\/4242\/users\/\d+$/.test(w)) && writes.filter(w => /^(PATCH|DELETE)/.test(w)).length === 3 + 1, writes.join(" "));

  // ── 7. option off: nothing at all ──
  await setSettings({ "groups.configTools": false });
  const n0 = calls.length;
  await page.reload({ waitUntil: "domcontentloaded" }); await page.waitForTimeout(1500);
  check("option off: no section, no request", !(await page.$("#rx-gc")) && calls.slice(n0).every(c => /users\/authenticated/.test(c)), calls.slice(n0).join(" "));
  check("no page errors from the extension", errs.length === 0, errs.join(" | "));
} catch (e) { console.log("FAIL  exception", e.message); results.push(false); }
await ctx.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
