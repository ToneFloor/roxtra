import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "rx-prof-")), { channel: "chromium", headless: true, viewport: { width: 1280, height: 1100 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
try {
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", e => { if (!/rbxcdn\.com/.test(e.stack || "")) errs.push(e.message); }); // ignore Roblox's own script errors
  let apiCalls = 0; page.on("request", r => /games\.roblox\.com\/v1\/games\/\d+\/servers\/Public/.test(r.url()) && apiCalls++);
  await page.goto("https://www.roblox.com/games/920587237/Adopt-Me", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#rx-servers", { state: "attached", timeout: 20000 });
  await page.waitForTimeout(2500);
  check("panel mounted but NOT fetching before tab is opened", apiCalls === 0, `calls=${apiCalls}`);
  await page.click('a[href="#game-instances"]');
  const got = await page.waitForSelector("#rx-servers .rx-row, #rx-servers .rx-msg:has-text('Try again')", { timeout: 30000 });
  await page.waitForTimeout(800);
  const rows = await page.locator("#rx-servers .rx-row").count();
  const limited = await page.locator("#rx-servers .rx-msg", { hasText: "Try again" }).count();
  console.log("    rows:", rows, "rateLimited:", limited, "apiCalls:", apiCalls);
  if (rows) {
    check("server rows render", rows > 0);
    const first = await page.evaluate(() => ({ count: document.querySelector("#rx-servers .rx-count").textContent, join: document.querySelector("#rx-servers a.rx-join")?.getAttribute("href") }));
    console.log("   ", JSON.stringify(first));
    check("join link uses games/start deep link", /games\/start\?placeId=920587237&gameInstanceId=[0-9a-f-]{36}/.test(first.join ?? ""));
    await page.selectOption("#rx-servers select", "ping"); // client-side: must not call the API
    await page.waitForTimeout(400);
    const pings = await page.$$eval("#rx-servers .rx-ping", els => els.map(e => parseInt(e.textContent)));
    check("sort by ping is ascending, no extra API call", pings.every((p, i) => i === 0 || pings[i - 1] <= p) && apiCalls === 1, `calls=${apiCalls}`);
    await page.check("#rx-servers input[type=checkbox]");
    const none = await page.$$eval("#rx-servers .rx-count", els => els.filter(e => { const [a, b] = e.textContent.split("/").map(Number); return a >= b; }).length);
    check("hide full removes full servers", none === 0);
  } else check("rate-limit message shown instead of silent failure", limited > 0);
  await page.locator("#rx-servers").scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, "servers.png") });
  check("no page errors", errs.length === 0, errs.join("|"));
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
