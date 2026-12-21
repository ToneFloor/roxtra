// Private server overview (next/src/features/servers/private) on a stand-in /private-server/configure page with every Roblox API mocked: no live
// page load, no live call. Checks: mounts at the top of #content (page flow, clear of the chat bar), light + dark, read-only by default
// (one GET), with servers.privateManage on every PATCH waits for a confirm that states the change, Cancel sends nothing, bodies match.
// Run: node next/build.mjs --test && RX_OUT=dist-next-test node test/e2e-privateserver.mjs
import { launchTempContext } from "./temp-profile.mjs";
import { press, soon } from "../next/test/servers/mock.mjs";
import path from "node:path"; import fs from "node:fs";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-ps-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const ORIGIN = "https://www.roblox.com";
const cors = { "access-control-allow-origin": ORIGIN, "access-control-allow-credentials": "true", "access-control-expose-headers": "retry-after,x-csrf-token", "content-type": "application/json" };
const pre = { "access-control-allow-origin": ORIGIN, "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS" };
const json = (route, body, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, body: JSON.stringify(body) });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);

// Roblox's own theme tokens (the stand-in has none of Roblox's CSS): the values Roblox ships for light and dark
const TOKENS = `<style>body.light-theme{--color-surface-0:#fff;--color-surface-100:#f7f7f8;--color-surface-200:#f2f2f3;--color-content-default:#393b3d;--color-content-emphasis:#121215;--color-content-muted:#606162;--color-stroke-default:rgba(0,0,0,.12);--color-stroke-emphasis:rgba(0,0,0,.3);background:#fff}
body.dark-theme{--color-surface-0:#121215;--color-surface-100:#191a1f;--color-surface-200:#202227;--color-content-default:#d5d7dd;--color-content-emphasis:#f7f7f8;--color-content-muted:#9a9ca3;--color-stroke-default:rgba(255,255,255,.12);--color-stroke-emphasis:rgba(255,255,255,.3);background:#121215}</style>`;
const html = (theme) => `<!doctype html><title>Configure Private Server</title><meta name="user-data" data-userid="10">${TOKENS}<body class="rbx-body ${theme}-theme" style="margin:0;font:14px sans-serif">
<div id="header" style="height:40px;background:#444"></div><main><div id="content" style="max-width:1100px;margin:0 auto;padding:16px"><h1>Configure Private Server</h1><form id="roblox-ps-form">Roblox's own form</form></div></main>
<div id="chat-container" style="position:fixed;right:0;bottom:0;width:260px;height:40px;background:#888;z-index:1060"></div></body>`;
const PSID = 777;
const server = () => ({ id: PSID, name: "Hangout", active: true, link: "https://www.roblox.com/share?code=abc&type=Server", joinCode: "abc", voiceSettings: { enabled: false },
  game: { id: 100, name: "Obby World", rootPlace: { id: 200, name: "Obby World" } },
  subscription: { active: true, expired: false, expirationDate: "2027-01-15T12:00:00Z", price: 100, canRenew: true, hasInsufficientFunds: false, hasRecurringProfile: true, hasPriceChanged: false },
  permissions: { clanAllowed: false, enemyClanId: 0, friendsAllowed: false, users: [{ id: 5, name: "ann", displayName: "Ann" }, { id: 6, name: "bo", displayName: "Bo" }] } });

const calls = []; const writes = []; const patched = []; let haveToken = false;
const ignorable = (m) => /rbxcdn\.com|Maximum call stack/.test(m);
try {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", e => { if (!ignorable(e.stack ?? e.message)) errs.push(e.message); });
  page.on("request", r => { const u = r.url(); if (/roblox\.com/.test(u) && !/www\.roblox\.com\/private-server/.test(u)) calls.push(r.method() + " " + u); if (/roblox\.com/.test(u) && !["GET", "OPTIONS"].includes(r.method())) writes.push(r.method() + " " + u); });
  await ctx.route(u => u.protocol !== "chrome-extension:", r => r.abort());
  let theme = "dark";
  await page.route(/^https:\/\/www\.roblox\.com\/private-server\//, r => r.fulfill({ contentType: "text/html", body: html(theme) }));
  await page.route("https://users.roblox.com/v1/users/authenticated", r => json(r, { id: 10, name: "me" }));
  await page.route("https://thumbnails.roblox.com/**", r => json(r, { data: [] }));
  await page.route(new RegExp(`games\\.roblox\\.com/v1/vip-servers/${PSID}(/permissions|/subscription)?$`), r => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    if (req.method() === "GET") return json(r, server());
    if (!haveToken) { haveToken = true; return json(r, { errors: [] }, 403, { "x-csrf-token": "tok" }); }
    const body = JSON.parse(req.postData() ?? "{}"); patched.push({ url: req.url(), body });
    if (/permissions$/.test(req.url())) return json(r, { clanAllowed: false, enemyClanId: 0, friendsAllowed: body.friendsAllowed ?? false, users: server().permissions.users.filter(u => !(body.usersToRemove ?? []).includes(u.id)) });
    if (/subscription$/.test(req.url())) return json(r, { ...server().subscription, active: body.active });
    json(r, { ...server(), ...body });
  });

  // the confirm window, its buttons, and the change buttons a user can see
  const dialog = page.getByRole("alertdialog"), answer = (name) => press(dialog.getByRole("button", { name, exact: true }));
  const actions = () => page.locator("#rx-ps [data-do]").evaluateAll((e) => e.filter((x) => x.checkVisibility()).map((x) => x.dataset.do));
  const act = (what) => press(page.locator(`#rx-ps [data-do=${what}]`)), nameField = page.locator("#rx-ps input[type=text]");
  const note = (want) => soon(() => page.locator("#rx-ps .rx-note").textContent(), (x) => x === want);
  for (const t of ["dark", "light"]) {
    theme = t;
    await page.goto(`${ORIGIN}/private-server/configure?privateServerId=${PSID}&t=${t}`, { waitUntil: "domcontentloaded" });
    await soon(() => page.locator("#rx-ps li[data-uid]").count(), (n) => n === 2, 15000);
    await page.locator("#rx-ps h2").waitFor();
    check(`${t}: overview is the first child of #content, Roblox's form still below`, await page.$eval("#content", c => c.firstElementChild?.id === "rx-ps" && !!c.querySelector("#roblox-ps-form")));
    const txt = await page.$eval("#rx-ps .ps", e => e.textContent);
    check(`${t}: name, game, status, renewal, price, friends, link`, ["Hangout", "Obby World", "Active", "Renews on", "R$ 100 a month", "Only the players below", "On: anyone with the link"].every(x => txt.includes(x)), txt.slice(0, 200));
    const fg = await page.$eval("#rx-ps h2", e => [getComputedStyle(e).color, getComputedStyle(e.closest(".ps")).backgroundColor]);
    check(`${t}: text and surface follow the theme`, t === "dark" ? fg[0] === "rgb(247, 247, 248)" && fg[1] === "rgb(25, 26, 31)" : fg[0] === "rgb(18, 18, 21)" && fg[1] === "rgb(247, 247, 248)", fg.join(" / "));
    check(`${t}: status pill is green, not blue`, await page.$eval("#rx-ps .k-bg", e => { const [r, g, b] = getComputedStyle(e).color.match(/\d+(\.\d+)?/g).map(Number); return e.textContent === "Active" && g > r + 30 && g > b + 30; }));
    await page.screenshot({ path: path.join(OUT, `privateserver-${t}.png`) });
  }
  check("only the one GET (plus login check and thumbnails)", calls.every(c => /^GET /.test(c) && /vip-servers\/777$|users\/authenticated|thumbnails/.test(c)), calls.join(" "));
  check("in the page flow: nothing fixed or sticky", await page.$$eval("#rx-ps, #rx-ps *", e => e.every(x => !["fixed", "sticky"].includes(getComputedStyle(x).position))));
  check("overview does not sit under the chat bar", await page.evaluate(() => { const a = document.querySelector("#rx-ps").getBoundingClientRect(), b = document.querySelector("#chat-container").getBoundingClientRect(); return a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom; }));
  check("read-only by default: no change buttons, only Copy link", (await actions()).join() === "copy" && !(await nameField.isVisible()));

  await setSettings({ "servers.privateManage": true });
  await page.locator("#rx-ps [data-do=rename]").waitFor({ timeout: 5000 });
  check("with the option on, change buttons appear", (await actions()).sort().join() === "active,copy,friends,remove,remove,rename,renew");
  await act("active");
  await dialog.waitFor();
  const cf = await dialog.textContent();
  check("Turn off confirm states the change and the request", /Turn this private server off\?/.test(cf) && cf.includes('{"active":false}'), cf);
  await answer("Cancel");
  await dialog.waitFor({ state: "detached" });
  await page.waitForTimeout(400);
  check("Cancel sends nothing", writes.length === 0, writes.join(" "));
  await nameField.fill("  ");
  await act("rename");
  await page.waitForTimeout(200);
  check("an empty name is refused before any confirm", await dialog.count() === 0 && await note("Type a name first.") === "Type a name first." && writes.length === 0);
  await nameField.fill("Chill zone");
  await act("rename");
  await answer("Rename");
  check("confirmed rename sends one PATCH {name}", await soon(() => page.locator("#rx-ps h2").first().textContent(), (x) => x === "Chill zone", 8000) === "Chill zone" && patched.length === 1 && /vip-servers\/777$/.test(patched[0].url) && JSON.stringify(patched[0].body) === '{"name":"Chill zone"}', JSON.stringify(patched));
  await dialog.waitFor({ state: "detached" });
  await press(page.locator("#rx-ps li[data-uid='5'] [data-do=remove]"));
  await dialog.waitFor();
  check("remove confirm names the player", (await dialog.textContent()).includes("Remove Ann?"));
  await answer("Remove");
  await page.locator("#rx-ps li[data-uid='5']").waitFor({ state: "detached", timeout: 8000 });
  await dialog.waitFor({ state: "detached" });
  check("remove sends usersToRemove [5] to /permissions", patched.length === 2 && /permissions$/.test(patched[1].url) && JSON.stringify(patched[1].body) === '{"usersToRemove":[5]}');
  await act("renew");
  await dialog.waitFor();
  check("Stop renewal confirm says it stays usable until the date", /Stop renewing this server\?/.test(await dialog.textContent()));
  await answer("Stop renewal");
  check("Stop renewal sends {active:false, price:100} to /subscription", /Ends on/.test(await soon(() => page.locator("#rx-ps .ps").textContent(), (x) => /Ends on/.test(x), 8000)) && patched.length === 3 && /subscription$/.test(patched[2].url) && JSON.stringify(patched[2].body) === '{"active":false,"price":100}');
  check("every write followed a confirm (3 confirmed + 1 csrf handshake)", writes.length === 4, writes.join(" "));
  await dialog.waitFor({ state: "detached" });
  await page.evaluate(() => document.getElementById("rx-ps").shadowRoot.querySelector("[data-do=friends]").click());
  await page.waitForTimeout(300);
  check("a page script click() does nothing", await dialog.count() === 0 && patched.length === 3);
  await setSettings({ "servers.privatePage": false });
  check("turning the option off removes the overview", await page.locator("#rx-ps").waitFor({ state: "detached", timeout: 5000 }).then(() => true, () => false));
  check("no page errors", errs.length === 0, errs.join(" | "));
} catch (e) { check("run", false, e.stack); }
await ctx.close();
const failed = results.filter(r => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
