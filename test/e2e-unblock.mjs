// Mocked-API test for bulk unblock on /my/account#!/privacy. Every Roblox call is stubbed: nothing real is touched.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-unb-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-expose-headers": "retry-after", "content-type": "application/json" };
const pre = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };
const U = [[901, "zed", "Zed Z"], [902, "amy", "Amy"], [903, "bo", "Bo"], [904, "cy", "Cy"], [905, "dee", "Dee"], [906, "eve", "Eve"], [907, "fox", "Fox"]];
let blocked = U.map((u) => u[0]);
let listCalls = 0; const posts = []; const postTimes = []; let tried902 = 0;
const FAIL_ID = 904;   // always 500: must stay blocked and be reported as failed
try {
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", e => errs.push(e.message));
  const roblox = []; page.on("request", r => { if (/apis\.roblox\.com\/user-blocking-api/.test(r.url())) roblox.push(r.method() + " " + r.url().replace(/^.*user-blocking-api/, "")); });
  const json = (route, body, status = 200, h = {}) => route.fulfill({ status, headers: { ...cors, ...h }, body: JSON.stringify(body) });
  let viewer = 101;
  let verify = true, identityReads = 0;
  await page.route("https://users.roblox.com/v1/users/authenticated", r => { identityReads++; return json(r, { id: viewer }); });
  await page.route("https://www.roblox.com/my/account**", r => r.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><title>s</title><body style='font:16px sans-serif'><h1>Settings (stub)</h1><div id='settings-container'><div class='settings-left-navigation'><ul class='menu-vertical' role='tablist'></ul><div class='tab-content rbx-tab-content'><p>native privacy tab content</p></div></div></div></body>" }));
  await page.route(/apis\.roblox\.com\/user-blocking-api\/v1\/users\/get-blocked-users/, r => {
    listCalls++;
    const c = new URL(r.request().url()).searchParams.get("cursor");
    if (!verify) return json(r, {}, 503);
    const ids = blocked.slice(); const first = ids.slice(0, 4), rest = ids.slice(4);
    if (!c) return json(r, rest.length ? { blockedUserIds: first, cursor: "p2" } : { blockedUserIds: first });
    return json(r, { blockedUserIds: rest, cursor: "" });
  });
  await page.route(/apis\.roblox\.com\/user-blocking-api\/v1\/users\/(\d+)\/unblock-user/, r => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    const id = Number(/users\/(\d+)\/unblock-user/.exec(r.request().url())[1]); posts.push(id); postTimes.push(Date.now());
    if (id === 902 && tried902++ === 0) return json(r, {}, 429, { "retry-after": "1" });
    if (id === FAIL_ID) return json(r, {}, 500);
    blocked = blocked.filter((x) => x !== id); json(r, {});
  });
  await page.route("https://users.roblox.com/v1/users", r => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    const ids = JSON.parse(r.request().postData() ?? "{}").userIds ?? [];
    json(r, { data: U.filter((u) => ids.includes(u[0])).map((u) => ({ id: u[0], name: u[1], displayName: u[2] })) });
  });

  // 1. default OFF: nothing appears, nothing is requested
  await page.goto("https://www.roblox.com/my/account#!/privacy", { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1200);
  check("default OFF: no panel, no requests", (await page.locator("#rx-unblock").count()) === 0 && roblox.length === 0);

  // 2. opt in, reload
  await setSettings({ "account.bulkUnblock": true });
  await page.goto("https://www.roblox.com/my/account#!/privacy", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-unblock .rx-pill", { timeout: 8000 });
  await page.waitForTimeout(500);
  check("ON: pill visible on the privacy tab, nothing fetched yet", (await page.isVisible("#rx-unblock .rx-pill")) && roblox.length === 0 && listCalls === 0);

  // 3. open: list loads (2 pages), names resolved
  await page.click("#rx-unblock .rx-pill");
  await page.waitForSelector("#rx-unblock .rx-sel", { timeout: 8000 });
  check("list read through both pages", listCalls === 2 && (await page.locator("#rx-unblock .rx-sel").count()) === 7, `calls=${listCalls}`);
  const txt0 = await page.textContent("#rx-unblock");
  check("display names shown", /Zed Z \(@zed\)/.test(txt0) && /Fox \(@fox\)/.test(txt0) && /7 blocked/.test(txt0), txt0.slice(0, 160));
  check("read-only so far (only GETs)", roblox.every((x) => x.startsWith("GET")) && posts.length === 0);
  check("unblock button disabled with nothing selected", await page.isDisabled("#rx-unblock .rx-bulk"));
  await page.screenshot({ path: path.join(OUT, "unblock-1-list.png") });

  // 4. search + select 3 (one gets a 429 first, one always fails)
  // typed key by key, not filled: guards against the search box losing focus or the caret after each letter
  await page.click("#rx-unblock input[type=text]"); await page.keyboard.type("ay"); await page.keyboard.press("ArrowLeft"); await page.keyboard.type("m");
  const typed = await page.$eval("#rx-unblock input[type=text]", (e) => ({ v: e.value, caret: e.selectionStart, focus: document.activeElement === e }));
  check("search keeps focus and caret while typing", typed.v === "amy" && typed.caret === 2 && typed.focus, JSON.stringify(typed));
  check("search narrows", (await page.locator("#rx-unblock .rx-sel").count()) === 1);
  await page.fill("#rx-unblock input[type=text]", "");
  for (const id of [901, 902, FAIL_ID]) await page.check(`#rx-unblock .rx-r[data-id="${id}"] .rx-sel`);
  check("button shows the count", /Unblock selected \(3\)/.test(await page.textContent("#rx-unblock .rx-bulk")));
  await page.click("#rx-unblock .rx-bulk");
  const conf = await page.textContent("#rx-unblock .rx-confirm");
  check("confirm lists exactly the three people", /Unblock 3 people/.test(conf) && /Zed Z \(@zed\)/.test(conf) && /@amy/.test(conf) && /@cy/.test(conf) && !/@bo\b/.test(conf), conf);
  check("nothing sent before confirm", posts.length === 0);
  check("keyboard focus starts on Cancel", await page.locator(".rx-confirm-no").evaluate(b => b === document.activeElement));
  await page.screenshot({ path: path.join(OUT, "unblock-2-confirm.png") });
  await page.click("#rx-unblock .rx-confirm-no");
  check("cancel returns to the list with the selection kept", (await page.locator("#rx-unblock .rx-sel:checked").count()) === 3 && posts.length === 0);
  check("Cancel returns keyboard focus to selection", await page.locator(".rx-bulk").evaluate(b => b === document.activeElement));
  await page.click("#rx-unblock .rx-bulk"); await page.click("#rx-unblock .rx-confirm-yes");

  // 5. live status while running, then the result from the re-read
  await page.waitForSelector("#rx-unblock .rx-result", { timeout: 25000 });
  console.log("initial confirmed run", { identityReads, listCalls, posts: posts.length });
  const sum = await page.textContent("#rx-unblock .rx-result");
  check("summary from the re-read: 2 unblocked, 1 still blocked", /Unblocked 2\./.test(sum) && /1 could not be unblocked/.test(sum), sum);
  check("posts one at a time, in order, 429 retried", JSON.stringify(posts) === JSON.stringify([901, 902, 902, FAIL_ID]), JSON.stringify(posts));
  check("pause between people (>= 400 ms)", postTimes.every((t, i) => i === 0 || t - postTimes[i - 1] >= 380), postTimes.map((t, i) => i ? t - postTimes[i - 1] : 0).join(","));
  const st = await page.$$eval("#rx-unblock .rx-r .rx-st", (els) => els.map((e) => e.dataset.status + ":" + e.textContent));
  check("per-person status", st[0].startsWith("done:Unblocked") && st[1].startsWith("done:") && st[2].startsWith("failed:") && /still blocked/.test(st[2]), st.join(" | "));
  check("only unblock-user POSTs for the chosen ids", roblox.filter((x) => x.startsWith("POST")).every((x) => /^POST \/v1\/users\/(901|902|904)\/unblock-user$/.test(x)));
  await page.screenshot({ path: path.join(OUT, "unblock-3-result.png") });

  // 6. back to the list: 5 left (903, 904, 905, 906, 907)
  await page.click("#rx-unblock .rx-back");
  await page.waitForSelector("#rx-unblock .rx-sel");
  const left = await page.$$eval("#rx-unblock .rx-r", (els) => els.map((e) => e.dataset.id));
  check("list no longer has the two unblocked", JSON.stringify(left) === JSON.stringify(["903", "904", "905", "906", "907"]), left.join(","));
  await page.screenshot({ path: path.join(OUT, "unblock-4-after.png") });

  // 7. hidden off the privacy tab
  await page.evaluate(() => { location.hash = "#!/info"; });
  await page.waitForTimeout(300);
  check("hidden on other settings tabs", !(await page.isVisible("#rx-unblock")));
  await page.evaluate(() => { location.hash = "#!/privacy"; });
  await page.waitForTimeout(300);
  check("visible again on privacy", await page.isVisible("#rx-unblock"));
  const choose = async () => {
    // The extension opens its options page on install (background.ts onInstalled), and that tab takes the foreground. Headless
    // Chromium then gives this background tab 1 animation frame per second, so Playwright's "stable" check held the Close click
    // for about 2 s, and every queued unblock went out before the click was even dispatched (the product stops at once on Close).
    await page.bringToFront();
    await page.mouse.move(1, 1); await page.evaluate(() => dispatchEvent(new Event("scroll"))); await page.waitForTimeout(250);
    if (await page.isVisible("#rx-unblock .rx-pill")) await page.click("#rx-unblock .rx-pill");
    await page.check("#rx-unblock .rx-all");
    await page.click("#rx-unblock .rx-bulk");
  };
  // the panel sits in the page now: a pointer left on a profile link keeps ROXTRA's hover card over the pill (it closes on scroll)
  await page.mouse.move(1, 1); await page.evaluate(() => dispatchEvent(new Event("scroll"))); await page.waitForTimeout(250);
  if (await page.isVisible("#rx-unblock .rx-pill")) await page.click("#rx-unblock .rx-pill");
  await page.check('#rx-unblock .rx-r[data-id="903"] .rx-sel');
  await page.click("#rx-unblock .rx-bulk");
  verify = false;
  await page.click("#rx-unblock .rx-confirm-yes");
  await page.waitForSelector("#rx-unblock .rx-result");
  check("incomplete verification never labels someone unblocked", !/Unblocked/.test(await page.innerText("#rx-unblock .rx-st")));
  await page.screenshot({ path: path.join(OUT, "unblock-unverified.png") });
  verify = true;
  await page.reload();
  await choose();
  viewer = 102;
  const count = posts.length;
  await page.click("#rx-unblock .rx-confirm-yes");
  await page.waitForSelector("#rx-unblock .rx-result");
  check("changed login stops all writes", posts.length === count);
  await page.screenshot({ path: path.join(OUT, "unblock-changed-login.png") });
  viewer = 101;
  blocked = U.map((u) => u[0]);
  await page.reload();
  await choose();
  const start = posts.length;
  await Promise.all([page.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith("/unblock-user")), page.click("#rx-unblock .rx-confirm-yes")]);
  await page.evaluate(() => { location.hash = "#!/info"; });
  await page.waitForTimeout(900);
  check("leaving Privacy stops queued writes", posts.length === start + 1);
  blocked = U.map((u) => u[0]);
  await page.goto("https://www.roblox.com/my/account#!/privacy");
  await page.reload();
  await choose();
  const onClose = posts.length;
  await Promise.all([page.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith("/unblock-user")), page.click("#rx-unblock .rx-confirm-yes")]);
  await page.click("#rx-unblock .rx-x");
  await page.waitForTimeout(900);
  check("Close stops queued writes", posts.length === onClose + 1 && await page.isVisible("#rx-unblock .rx-pill"));
  await page.reload();
  await choose();
  const atPrompt = posts.length;
  await page.dispatchEvent("#rx-unblock .rx-confirm-yes", "click");
  await page.waitForTimeout(500);
  check("only user input confirms unblocking", posts.length === atPrompt && await page.isVisible("#rx-unblock .rx-confirm"));
  await page.reload();
  await choose();
  const onDisable = posts.length;
  await Promise.all([page.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith("/unblock-user")), page.click("#rx-unblock .rx-confirm-yes")]);
  await setSettings({ "account.bulkUnblock": false });
  await page.waitForTimeout(800);
  check("disabled means no further writes", posts.length === onDisable + 1);
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
