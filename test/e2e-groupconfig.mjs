// Community tools on the Configure page (src/features/communities/config*.ts, and the revenue view of trades-money) on a stand-in page with every Roblox API
// mocked: no live page load, no live call. Checks: nothing loads before the section is opened; members (role filter, search, CSV);
// bulk role change / exile are off by default, need the option AND the on-page tick, confirm the exact count, never reach the owner,
// yourself or higher ranks, are spaced and can be stopped; roles + permission compare; audit log filter/CSV; revenue analytics;
// and no write request without a confirm.
// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-groupconfig.mjs
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { choices, closeWelcome, flip, pick, picked, press, steps, table, until, words as says } from "./communities/kit.mjs";
import { barCount } from "./trades-money/steps.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-gc-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 }, acceptDownloads: true,
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); }; // details only for a failure: long ones pushed the FAIL line out of the report
const ORIGIN = "https://www.roblox.com";
const cors = { "access-control-allow-origin": ORIGIN, "access-control-allow-credentials": "true", "access-control-expose-headers": "retry-after,x-csrf-token", "content-type": "application/json" };
const pre = { "access-control-allow-origin": ORIGIN, "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS" };
const json = (route, body, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, body: JSON.stringify(body) });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
await closeWelcome(ctx); // a covered tab draws no frames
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

  const gc = page.locator("#rx-gc"), head = gc.getByRole("button", { name: "Community tools", exact: true }), isOpen = async () => (await head.getAttribute("aria-expanded")) === "true";
  const tab = (name) => gc.getByRole("tab", { name, exact: true }), part = (key) => gc.locator(`[data-tab=${key}]`);
  const people = table(part("members"), "Members"), ids = async () => (await people.rows()).map((r) => r.at(-1)), holds = (n) => until(`${n} members`, async () => (await people.count()) === n, 8000);
  const memberRow = async (id) => (await people.rows()).find((r) => r.at(-1) === String(id));

  /** The tools are open, also after a part that stopped. */
  const ready = async () => { if (!(await isOpen())) await press(head); await tab("Members").waitFor(); };
  const stage = steps(check, () => page); // a part that stops is a failure, and the parts after it still run
  // ── 1. closed by default, nothing loads ──
  await stage("closed by default", async () => {
    await page.goto(`${ORIGIN}/communities/configure?id=${GID}#!/members`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#rx-gc", { timeout: 15000 });
    await page.waitForTimeout(800);
    check("Roblox's header is untouched: owner line still right under the title", await page.$eval("#content h1", e => e.nextElementSibling?.classList.contains("owner-line")));
    check("section sits below Roblox's Configure content (left menu + section)", await page.$eval("#rx-gc", e => e.previousElementSibling?.classList.contains("configure-layout") && e.getBoundingClientRect().top >= document.querySelector(".configure-layout").getBoundingClientRect().bottom));
    check("'Community tools' button right after Back to Community", await page.$eval("#content a[href*='/communities/']", a => a.nextElementSibling?.classList.contains("rx-gc-jump")));
    check("closed by default: no tab, no table", !(await isOpen()) && (await gc.locator("[role=tab],[role=table]").count()) === 0);
    check("nothing but the membership check is requested before opening", calls.every(c => /\/membership$|users\/authenticated/.test(c)) && !calls.some(c => c.includes(String(GID))), calls.join(" ")); // stricter now: not even the membership
    const box = await page.$eval("#rx-gc", e => { const r = e.getBoundingClientRect(); return [r.left, r.right]; });
    check("section stays inside the content column", box[0] >= 16 && box[1] <= 1280 - 16, box.join(","));

    await press(page.locator(".rx-gc-jump button"));
    await until("the section opens", isOpen);
    check("the 'Community tools' button opens the section", await isOpen());
    await tab("Members").waitFor();
    check("the four tabs, in order", (await gc.getByRole("tab").allTextContents()).join("|") === "Members|Roles|Audit log|Revenue analytics");
    check("tab strip has no scrollbar (no vertical overflow)", await gc.getByRole("tablist").evaluate(e => e.scrollHeight <= e.clientHeight && getComputedStyle(e).overflowY === "hidden"));
  });

  // ── 2. members ──
  await stage("members", async () => {
    await ready();
    await press(tab("Members"));
    await holds(5);
    const firstIds = await ids();
    check("members: first page of 5 drawn, newest first", firstIds.join() === "10,11,12,13,14", firstIds.join());
    check("no bulk controls by default (option off)", (await gc.locator(".bulk").count()) === 0 && (await people.at.getByRole("checkbox").count()) === 0);
    await press(part("members").getByRole("button", { name: "Load more" }));
    await holds(8);
    check("Load more fetches page 2", calls.some(c => /users\?limit=100&sortOrder=Desc&cursor=p2/.test(c)));
    const search = part("members").getByRole("searchbox", { name: "Search members" });
    await search.fill("flo"); await holds(1);
    check("search filters loaded members", (await ids()).join() === "16");
    await search.fill(""); await holds(8);
    await pick(page, part("members"), "Role", "Mod");
    await until("only Ben", async () => (await ids()).join() === "12", 8000);
    check("role filter asks Roblox for that role's members", calls.some(c => /roles\/3\/users\?limit=100/.test(c)));
    await pick(page, part("members"), "Role", "All roles (newest first)");
    await holds(5);
    await press(part("members").getByRole("button", { name: "Last online" }));
    const day = await page.evaluate(() => new Date("2026-12-01T10:00:00Z").toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })); // as every date in ROXTRA
    await until("Cy's last visit", async () => ((await memberRow(13))?.join(" ") ?? "").includes(day), 8000);
    check("last online fills in where Roblox shares it", (await people.rows()).filter((r) => /2026/.test(r.join(" "))).length === 1);
    const csv = await readDownload(page, () => press(part("members").getByRole("button", { name: "Download CSV" })));
    check("members CSV: header + one line per shown member", csv.trim().split("\r\n").length === 6 && ["13", "cy", "Cy", "Member", "2026-12-01T10:00:00.000Z"].every((v) => csv.split("\r\n").some((l) => l.split(",").includes("cy") && l.split(",").includes(v))), csv.split("\r\n")[1]);
    await page.screenshot({ path: path.join(OUT, "groupconfig-members.png") });
  });

  // ── 3. bulk: option on, tick, confirm exact count, guard, spacing, stop ──
  await stage("bulk", async () => {
    await setSettings({ "groups.configBulk": true });
    await page.reload({ waitUntil: "domcontentloaded" });
    const bulk = gc.locator(".bulk"), said = bulk.locator("p[role=status]"), sel = (name, on = true) => flip(people.at, `Select ${name}`, on, "checkbox");
    await bulk.waitFor({ timeout: 15000 });
    await holds(5); await people.rows();
    check("section remembers it was open", await isOpen());
    const boxes = people.at.getByRole("checkbox");
    check("bulk controls disabled until 'Enable bulk actions' is on", (await boxes.count()) === 5 && (await boxes.evaluateAll(e => e.every(x => x.disabled)))
      && await bulk.locator("button").evaluateAll(e => { const on = e.filter(x => x.getAttribute("role") !== "switch" && !x.hidden); return on.length >= 5 && on.every(x => x.disabled); })); // Stop is hidden while nothing runs
    await flip(bulk, "Enable bulk actions", true);
    await until("the rows wake up", async () => people.at.getByRole("checkbox", { name: "Select ada" }).isEnabled());
    check("own row and higher ranks cannot be ticked", (await people.at.getByRole("checkbox", { name: "Select me" }).isDisabled()) && (await people.at.getByRole("checkbox", { name: "Select ada" }).isEnabled()));
    const roleOpts = await choices(page, bulk, "New role");
    check("target roles are below your rank, never Owner or Guest", JSON.stringify(roleOpts) === JSON.stringify(["Admin (rank 200)", "Mod (rank 100)", "Member (rank 1)"]), roleOpts.join("|"));
    for (const name of ["ben", "cy", "di"]) await sel(name);
    await pick(page, bulk, "New role", "Mod (rank 100)");
    const ask = page.locator("dialog[open][role=alertdialog]"), change = bulk.getByRole("button", { name: "Change role" });
    await press(change);
    await ask.waitFor();
    const conf = await ask.textContent();
    check("confirm names the exact count (Mod already in Mod is skipped)", /Change the role of 2 members\?/.test(conf) && /Skipped 1 member: /.test(conf) && /Change 2 roles/.test(conf), conf.slice(0, 160));
    await press(ask.getByRole("button", { name: "Cancel" }));
    await page.waitForTimeout(400);
    check("Cancel sends nothing", (await ask.count()) === 0 && sent.length === 0 && writes.filter(w => !/presence/.test(w)).length === 0, writes.join(" "));
    await press(change);
    await press(ask.getByRole("button", { name: "Change 2 roles" })); // asleep for its first half second: the click waits for it
    await until("the run ends", async () => /Changed 2 of 2/.test((await said.textContent()) ?? ""), 15000);
    check("PATCH only the 2 confirmed members with the new role id", JSON.stringify(sent.map(s => [s.id, s.method, s.body])) === JSON.stringify([[13, "PATCH", '{"roleId":3}'], [14, "PATCH", '{"roleId":3}']]), JSON.stringify(sent));
    check("writes spaced at least 1 s apart", sent.length === 2 && sent[1].t - sent[0].t >= 1000, String(sent[1]?.t - sent[0]?.t));
    check("rows show the new role", (await memberRow(13)).includes("Mod"));
    // exile with Stop after the first
    sent.length = 0;
    const clear = bulk.getByRole("button", { name: "Clear" });
    if (await clear.isEnabled()) await press(clear); // the members that were changed are unticked by themselves now; Ben, who was skipped, is not
    await press(part("members").getByRole("button", { name: "Load more" }));
    await holds(8); await people.rows();
    for (const name of ["ed", "flo", "gus"]) await sel(name);
    await press(bulk.getByRole("button", { name: "Exile" }));
    const exile = ask.getByRole("button", { name: "Exile 3 members" });
    await exile.waitFor();
    check("exile confirm is the danger style with the exact count", /Exile 3 members\?/.test(await ask.textContent()) && await exile.evaluate(b => b.classList.contains("k-danger")));
    await press(exile);
    await until("the first one is out", async () => /1 of 3/.test((await said.textContent()) ?? ""), 8000);
    await press(bulk.getByRole("button", { name: "Stop" })); // a real press: a script's click does nothing here
    await until("the run ends", async () => /Exiled/.test((await said.textContent()) ?? ""), 8000);
    const progTxt = await said.textContent();
    check("Stop ends the run: 1 DELETE, 2 not done", sent.length === 1 && sent[0].method === "DELETE" && sent[0].id === 15 && /2 not done/.test(progTxt), progTxt + " " + JSON.stringify(sent.map(s => s.id)));
    await holds(7);
    check("the exiled member leaves the table", !(await ids()).includes("15"));
    await page.screenshot({ path: path.join(OUT, "groupconfig-bulk.png") });
  });

  // ── 4. roles ──
  await stage("roles", async () => {
    await ready();
    await press(tab("Roles"));
    const rolesTab = part("roles"), matrix = table(rolesTab, "Permissions"), load = rolesTab.getByRole("button", { name: /^Load permissions/ }), button = (name) => rolesTab.getByRole("button", { name, exact: true });
    await load.waitFor({ timeout: 8000 });
    const rolesRows = (await table(rolesTab, "Roles").rows()).map((r) => r[1] + ":" + r[2]);
    check("roles with member counts, highest rank first", rolesRows.join("|") === "Owner:1|Admin:1|Mod:1|Member:5|Guest:0", rolesRows.join("|"));
    await press(load);
    await rolesTab.getByRole("button", { name: /^Compare: / }).waitFor({ timeout: 8000 });
    check("one permissions request per role above Guest", calls.filter(c => /roles\/\d+\/permissions/.test(c)).length === 4);
    await pick(page, rolesTab, "Compare", "Member (1)");
    await flip(rolesTab, "Only differences", true, "checkbox");
    const asks = rolesTab.getByRole("heading", { name: "Choose a second role", exact: true });
    await asks.waitFor().catch(() => {});
    check("one role + Only differences asks for a second role", (await asks.count()) === 1);
    await flip(rolesTab, "Only differences", false, "checkbox");
    await pick(page, rolesTab, "With", "Mod (100)");
    await until("both columns", async () => (await matrix.count()) > 0 && (await matrix.heads()).length === 4);
    const heads = (await matrix.heads()).slice(2);
    const pcsv = await readDownload(page, () => press(button("Download permissions CSV")));
    check("columns follow Compare then With (Member before higher-ranked Mod)", heads.join() === "Member,Mod" && /^Area,Permission,Member \(.*1\),Mod \(.*100\)$/.test(pcsv.split("\r\n")[0]), heads.join() + " / " + pcsv.split("\r\n")[0]);
    await flip(rolesTab, "Only differences", true, "checkbox");
    await until("only what differs", async () => (await matrix.count()) === 2).catch(() => {});
    const diff = (await matrix.rows()).map((x) => x[1]);
    check("compare Member vs Mod: only the differing permissions", JSON.stringify(diff) === JSON.stringify(["Change roles", "Exile members"]), diff.join("|"));
    const agentJson = JSON.parse(await readDownload(page, () => press(button("Agent JSON"))));
    check("Agent JSON: only the picked Member -> Mod, viewer 10, no member data", agentJson.from === 2 && agentJson.to === 3 && agentJson.viewerId === 10 && agentJson.groupId === GID
      && agentJson.roles.map((r) => r.id).join() === "2,3" && !/memberCount|members/.test(JSON.stringify(agentJson)), JSON.stringify(agentJson).slice(0, 160));
    await press(button("Share with MCP"));
    await rolesTab.locator("[role=status]").filter({ hasText: "Connect MCP" }).waitFor({ timeout: 8000 });
    check("Share with MCP without Connect: refused by the worker, says how to connect", true);
    await page.screenshot({ path: path.join(OUT, "groupconfig-mcp.png") });
    await pick(page, rolesTab, "Compare", "Admin (200)");
    await until("the report leaves", async () => (await button("Agent JSON").count()) === 0).catch(() => {});
    check("changing Compare clears With and hides Agent JSON", (await picked(rolesTab, "With")) === "Choose a role" && (await button("Agent JSON").count()) === 0);
    const partners = await choices(page, rolesTab, "With");
    check("With never offers the Compare role itself", partners.length === 4 && !partners.includes("Admin (200)"), partners.join("|"));
    await pick(page, rolesTab, "With", "Member (1)");
    await page.route("https://users.roblox.com/v1/users/authenticated", r => json(r, { id: 11, name: "other" }));
    let switchedDl = false; const onDl = () => { switchedDl = true; }; page.on("download", onDl);
    await press(button("Agent JSON"));
    await rolesTab.locator("[role=status]").filter({ hasText: "Reload the page" }).waitFor({ timeout: 8000 });
    await page.waitForTimeout(500); page.off("download", onDl);
    check("account switched: Agent JSON saves nothing and says reload", !switchedDl);
    await page.route("https://users.roblox.com/v1/users/authenticated", r => json(r, { id: 10, name: "me" }));
    await page.screenshot({ path: path.join(OUT, "groupconfig-roles.png") });
  });

  // ── 5. audit log ──
  await stage("audit log", async () => {
    await ready();
    await press(tab("Audit log"));
    const auditTab = part("audit"), log = table(auditTab, "Audit log"), entries = (n) => until(`${n} entries`, async () => (await log.count()) === n, 8000);
    await entries(3);
    const words = auditTab.getByRole("searchbox", { name: "Search the audit log" });
    await words.fill("spammer"); await entries(1);
    check("audit search", (await log.rows()).length === 1 && /spammer/.test((await log.rows())[0].join(" ")));
    await words.fill(""); await entries(3);
    await pick(page, auditTab, "Action", "Change rank");
    await entries(2);
    check("action filter asks Roblox (actionType=ChangeRank)", calls.some(c => /audit-log\?limit=100&sortOrder=Desc&actionType=ChangeRank/.test(c)));
    const acsv = await readDownload(page, () => press(auditTab.getByRole("button", { name: "Download CSV" })));
    check("audit CSV has the 2 filtered entries", acsv.trim().split("\r\n").length === 3 && /\(UTC\)/.test(acsv.split("\r\n")[0]), acsv.split("\r\n")[1]);
  });

  // ── 6. revenue analytics; the hash picks the tab ──
  await stage("revenue", async () => {
    await ready();
    await page.evaluate(() => { location.hash = "#!/revenue/summary"; });
    // The view is trades-money's (`revenueView`): the names used here are the ones their own e2e-revenueload.mjs and e2e-transactions.mjs use.
    const rev = gc.locator("[data-rx-revenue]"), revText = () => says(rev.locator(":scope > div")) /* the view draws in a box inside */, drawn = rev.locator(".t-ch"), chart = rev.getByRole("slider");
    await drawn.locator("svg").first().waitFor({ state: "attached", timeout: 10000 });
    await until("all records are read", async () => { const t = await revText(); return /back to/.test(t) && !/Reading more|Going on in/i.test(t); }, 10000);
    check("the Revenue hash selects the Revenue analytics tab", (await tab("Revenue analytics").getAttribute("aria-selected")) === "true");
    check("records loaded for 2x the range (page 2 needed for the compare)", calls.some(c => /transactions\?transactionType=Sale&limit=100&sortOrder=Desc&cursor=t2/.test(c)));
    // one number with its change under it, then a line of facts: they were tiles
    const sums = async () => ({ total: await rev.locator(".big .sr").textContent(), change: await rev.locator(".big + span").innerText(), facts: await rev.locator(".facts").innerText() });
    await until("the comparison and the funds", async () => { const x = await sums(); return /before/.test(x.change) && /Funds/.test(x.facts); }, 10000).catch(() => {});
    const all = await sums();
    check("last 30 days revenue = 360, -28% vs the 500 before", all.total === "R$ 360" && /^[-\u2212]28(\.0)?% against R\$ 500 in the 30 days before/.test(all.change), JSON.stringify(all));
    check("pending in range 100, funds 12,345", /(^|[^\d,.])R\$ 100 still pending/.test(all.facts) && /Funds: R\$ 12,345/.test(all.facts), all.facts);
    check("DevEx value", /\$[\d.,]+ at the DevEx rate/.test(all.facts), all.facts);
    const steps = async () => !(await chart.count()) ? NaN : Number(await chart.getAttribute("aria-valuemax")) - Number(await chart.getAttribute("aria-valuemin")) + 1;
    check("30 daily bars area drawn", (await steps()) >= 30 && (await barCount(rev)) >= 4, `${await steps()} days, ${await barCount(rev)} bars`);
    const openPart = async (name) => press(rev.getByRole("tab", { name }));
    await openPart(/best sellers/i);
    await until("the best sellers", async () => /VIP[\s\S]*Coins/.test(await revText())).catch(() => {});
    const best = await revText();
    check("best sellers: VIP then Coins", best.includes("VIP") && best.indexOf("VIP") < best.indexOf("Coins"), best.slice(-400));
    await openPart(/categor/i);
    await until("the categories", async () => /Sales of goods/.test(await revText())).catch(() => {});
    const cats = await revText();
    check("by category from Roblox's summary, pending listed apart", /Sales of goods/.test(cats) && /Community payouts[\s\S]{0,40}-R\$ 50/.test(cats) && /Pending/.test(cats), cats.slice(-500));
    // the tip is the kit's, or text of the chart itself: either way it must be new, and only because the mouse is there
    const tip = async () => [...await page.locator(".k-tip:not([inert])").allInnerTexts(), await drawn.first().innerText(), (await chart.count()) ? (await chart.getAttribute("aria-valuetext")) ?? "" : ""].join(" | ");
    await drawn.first().scrollIntoViewIfNeeded(); await page.mouse.move(2, 2); await page.waitForTimeout(500);
    const noTip = await tip();
    await drawn.first().hover();
    const tipped = await until("the tip", async () => { const t = await tip(); return t !== noTip && /R\$/.test(t) && t; }, 4000).catch(() => "");
    check("hovering a bar shows its tooltip", !!tipped, noTip);
    const rcsv = await readDownload(page, () => press(rev.getByRole("button", { name: "Download CSV" }).first()));
    check("chart CSV: header + 30 days", rcsv.startsWith("Day,Robux,Pending Robux,Transactions") && rcsv.trim().split("\r\n").length >= 31);
    await page.screenshot({ path: path.join(OUT, "groupconfig-revenue.png"), fullPage: true });
    const weekly = rev.getByRole("radio", { name: /week/i });
    if (await weekly.count()) await press(weekly.first()); else await pick(page, rev, "Bars", (await choices(page, rev, "Bars")).find((x) => /week/i.test(x)));
    await until("weekly bars", async () => (await steps()) <= 6).catch(() => {});
    check("weekly bars", (await steps()) <= 6, String(await steps()));
  });

  // ── 6b. what was sent in all of the above ──
  await stage("what was sent", async () => {
    check("only confirmed writes left the page (plus the read-only presence POST)", writes.filter(w => !/presence\.roblox\.com/.test(w)).every(w => /^(PATCH|DELETE) https:\/\/groups\.roblox\.com\/v1\/groups\/4242\/users\/\d+$/.test(w)) && writes.filter(w => /^(PATCH|DELETE)/.test(w)).length === 3 + 1, writes.join(" "));
  });

  // ── 7. option off: nothing at all ──
  await stage("option off", async () => {
    await setSettings({ "groups.configTools": false });
    const n0 = calls.length;
    await page.reload({ waitUntil: "domcontentloaded" }); await page.waitForTimeout(1500);
    check("option off: no section, no request", !(await page.$("#rx-gc")) && calls.slice(n0).every(c => /users\/authenticated/.test(c)), calls.slice(n0).join(" "));
  });

  check("no page errors from the extension", errs.length === 0, errs.join(" | "));
} catch (e) { console.log("FAIL  exception", e.message); results.push(false); }
await ctx.close();
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
process.exit(results.every(Boolean) ? 0 : 1);
