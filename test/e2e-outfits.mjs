// E2E: outfit gallery, outfit detail, cost, compare, search, hover-peek outfits row.
// Real: roblox.com profile page of public user 156 (logged out), thumbnails, catalog prices.
// Recorded real responses (avatar.roblox.com, see test/fixtures/outfits/mock.mjs) because logged out that host allows ~1 request/min.
// MOCK: outfit-list page 2 ("Mock ..." outfits) and the synthetic details of outfits with no recording.
import { chromium } from "playwright";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { installAvatarMocks } from "./fixtures/outfits/mock.mjs";

const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots");
fs.mkdirSync(OUT, { recursive: true });
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), "rx-outf-"));
const ctx = await chromium.launchPersistentContext(userDir, {
  channel: "chromium", headless: true, viewport: { width: 1280, height: 1100 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
});
const results = [];
const check = (name, ok, extra = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name} ${extra}`); };
const stats = {};
const opened = [];

try {
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent("serviceworker", { timeout: 15000 }).catch(() => null);
  check("extension loaded", !!sw);
  await installAvatarMocks(ctx, stats);
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://www.roblox.com" });
  // "Open all items" opens catalog pages in new tabs: record them and never load them
  ctx.on("page", (p) => p.once("framenavigated", () => { const u = p.url(); if (/^https:\/\/www\.roblox\.com\/catalog\/\d+/.test(u)) { opened.push(u); p.close().catch(() => {}); } }));

  const page = await ctx.newPage();
  // Bundles share one API cache per tab (shared/shared.ts), so outfit3d would reuse the details the indexer already
  // fetched. To check WHICH outfit the 3D view asks for, empty that tab-wide cache in the extension's world first.
  const dropSharedCache = async () => {
    const c = await ctx.newCDPSession(page); const iso = [];
    c.on("Runtime.executionContextCreated", (e) => { if (e.context.auxData?.type === "isolated" && e.context.name === "Roxtra") iso.push(e.context.id); });
    await c.send("Runtime.enable");
    for (const id of iso) await c.send("Runtime.evaluate", { contextId: id, expression: "globalThis.__roxtraShared?.cache.clear()" }).catch(() => {});
    await c.detach();
  };
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let outfitThumbReqs = 0, outfitThumbIds = 0;

  page.on("request", (r) => {
    const m = /thumbnails\.roblox\.com\/v1\/users\/outfits\?userOutfitIds=([\d,]+)/.exec(r.url());
    if (m) { outfitThumbReqs++; outfitThumbIds += m[1].split(",").length; }
  });

  await page.goto("https://www.roblox.com/users/156/profile", { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForSelector("#rx-inspector .rx-tile", { timeout: 30000 });
  // (5) worn-avatar cost chip in the header
  const chip = await page.waitForSelector("#rx-inspector .rx-costchip", { timeout: 20000 }).catch(() => null);
  const chipText = chip ? await chip.textContent() : "";
  check("worn cost chip in header", /Worn cost (R\$ [\d,]+\+?|No price found)/.test(chipText), JSON.stringify(chipText));
  check("no outfit request before the Outfits tab is opened", !stats.list && !stats.details && outfitThumbReqs === 0, JSON.stringify(stats));

  // (1) gallery
  await page.click("#rx-inspector .rx-tab:nth-child(2)");
  await page.waitForSelector("#rx-inspector .rx-ocard", { timeout: 20000 });
  await page.waitForTimeout(3000);
  const g = await page.evaluate(() => ({
    cards: document.querySelectorAll("#rx-inspector .rx-ocard").length,
    withImg: [...document.querySelectorAll("#rx-inspector .rx-ocard img")].filter((i) => i.src).length,
    names: [...document.querySelectorAll("#rx-inspector .rx-ocard .rx-name")].map((e) => e.textContent),
    tab: document.querySelector("#rx-inspector .rx-tab:nth-child(2)")?.textContent,
    more: !!([...document.querySelectorAll("#rx-inspector button")].find((b) => /Load more/.test(b.textContent))),
  }));
  console.log("   ", JSON.stringify(g));
  check("gallery shows 5 real outfit cards with names", g.cards === 5 && g.names.includes("2007") && g.names.includes("Early 2011"));
  check("every visible card has its rendered thumbnail", g.withImg === g.cards, `${g.withImg}/${g.cards}`);
  check("thumbnails fetched in one batched request", outfitThumbReqs === 1 && outfitThumbIds === 5, `reqs=${outfitThumbReqs} ids=${outfitThumbIds}`);
  check("tab label shows count with + when more pages", g.tab === "Outfits (5+)" && g.more, g.tab);
  check("no outfit detail fetched yet", !stats.details);
  await page.locator("#rx-inspector").scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, "outfits-gallery.png") });

  // paging (page 2 is MOCK)
  await page.click("text=Load more outfits");
  await page.waitForFunction(() => document.querySelectorAll("#rx-inspector .rx-ocard").length === 8, null, { timeout: 15000 });
  check("Load more appends page 2 (mock) and removes the button", await page.evaluate(() => !([...document.querySelectorAll("#rx-inspector button")].find((b) => /Load more/.test(b.textContent)))));

  // search by name
  await page.fill("#rx-inspector .rx-search", "2011");
  await page.waitForTimeout(400);
  const byName = await page.evaluate(() => [...document.querySelectorAll("#rx-inspector .rx-ocard .rx-name")].map((e) => e.textContent));
  check("search by name", byName.length === 2 && byName.every((n) => n.includes("2011")), JSON.stringify(byName));
  // search by item: nothing until indexed
  await page.fill("#rx-inspector .rx-search", "Turbo");
  await page.waitForTimeout(400);
  check("item search finds nothing before indexing (and fetched no details)", (await page.locator("#rx-inspector .rx-ocard").count()) === 0 && !stats.details);
  await page.click("text=Search inside outfits");
  await page.waitForFunction(() => document.querySelectorAll("#rx-inspector .rx-ocard").length >= 1, null, { timeout: 20000 });
  const byItem = await page.evaluate(() => [...document.querySelectorAll("#rx-inspector .rx-ocard .rx-name")].map((e) => e.textContent));
  check("search inside outfits finds the (real) outfits wearing the Turbo hat, not the mock ones", byItem.includes("2015") && !byItem.some((n) => n.startsWith("Mock")), JSON.stringify(byItem));
  check("indexing loaded each outfit once, one at a time", stats.details === 8 && new Set(stats.detailIds).size === 8, `details=${stats.details}`);
  await page.screenshot({ path: path.join(OUT, "outfits-search.png"), clip: { x: 0, y: 0, width: 1280, height: 700 } });
  await page.fill("#rx-inspector .rx-search", "");
  await page.waitForTimeout(400);

  // (2) detail
  const before = stats.details;
  await page.locator("#rx-inspector .rx-ocard", { hasText: "2015" }).click();
  await page.waitForSelector("#rx-inspector .rx-dname", { timeout: 15000 });
  check("opening an outfit adds no extra request (already indexed, cached)", stats.details === before);
  await page.waitForFunction(() => /R\$/.test(document.querySelector("#rx-inspector .rx-costbox .rx-big")?.textContent ?? ""), null, { timeout: 25000 });
  await page.waitForTimeout(2500);
  const d = await page.evaluate(() => ({
    name: document.querySelector("#rx-inspector .rx-dname")?.textContent,
    chips: [...document.querySelectorAll("#rx-inspector .rx-dinfo .rx-chip")].map((e) => e.textContent),
    scale: [...document.querySelectorAll("#rx-inspector .rx-dinfo .rx-hint")].map((e) => e.textContent).join("|"),
    big: document.querySelector("#rx-inspector .rx-costbox .rx-big")?.textContent,
    sub: [...document.querySelectorAll("#rx-inspector .rx-costbox .rx-sub")].map((e) => e.textContent).join(" || "),
    render: !!document.querySelector("#rx-inspector .rx-render img")?.src,
    groups: [...document.querySelectorAll("#rx-inspector h3")].map((e) => e.textContent),
    prices: [...document.querySelectorAll("#rx-inspector .rx-tile .rx-price")].map((e) => e.textContent),
    swatches: document.querySelectorAll("#rx-inspector .rx-dinfo .rx-swatch").length,
  }));
  console.log("   ", JSON.stringify(d));
  check("detail: name, R6 chip, 5 items (body parts excluded)", d.name === "2015" && d.chips.includes("R6") && d.chips.includes("5 items"), JSON.stringify(d.chips));
  check("detail: scale line + 6 body colours", /Height \d+%/.test(d.scale) && d.swatches === 6, d.scale);
  check("detail: larger render loaded", d.render);
  const total = Number(/R\$ ([\d,]+)/.exec(d.big)[1].replace(/,/g, ""));
  check("detail: total cost counts the Limited at resale (>= 900) and is a lower bound (+)", total >= 900 && d.big.endsWith("+"), d.big);
  check("detail: breakdown names Limited, off sale and not-found items", /Limited at lowest resale/.test(d.sub) && /off sale/.test(d.sub) && /not found in the catalog/.test(d.sub), d.sub);
  check("detail: off-sale items are never labelled Free", d.prices.length > 0 && !d.prices.includes("Free") && d.prices.includes("Off sale"), JSON.stringify(d.prices));
  await page.locator("#rx-inspector").scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, "outfits-detail.png") });

  // (3) actions
  // Clipboard content is not read back (headless clipboard is not a real proof); the text builders are unit tested.
  const clickCopy = async (label) => {
    await page.locator("#rx-inspector .rx-dhead button", { hasText: label }).click();
    await page.waitForTimeout(250);
    return page.evaluate(() => [...document.querySelectorAll("#rx-inspector .rx-dhead button")].map((b) => b.textContent));
  };
  let texts = await clickCopy("Copy asset IDs");
  check("copy asset IDs button confirms", texts.includes("Copied!"), JSON.stringify(texts));
  await page.waitForTimeout(1800); // label resets
  texts = await clickCopy("Copy item list");
  check("copy item list button confirms", texts.includes("Copied!"), JSON.stringify(texts));
  await page.waitForTimeout(1800);

  // "View in 3D": fires roxtra:view-outfit-3d; the separate outfit3d content script answers by fetching that outfit's v3 details
  await page.evaluate(() => { window.__o3d = 0; document.addEventListener("roxtra:view-outfit-3d", () => window.__o3d++); });
  await dropSharedCache();
  const detailsBefore = stats.details;
  await page.locator("#rx-inspector .rx-dhead button", { hasText: "View in 3D" }).click();
  await page.waitForFunction(() => window.__o3d === 1, null, { timeout: 5000 }).catch(() => {});
  check("detail: View in 3D fires the event once", (await page.evaluate(() => window.__o3d)) === 1);
  await page.waitForSelector("#rx-o3d", { timeout: 10000 }).catch(() => {});
  for (let i = 0; i < 40 && stats.details === detailsBefore; i++) await page.waitForTimeout(250);
  check("3D section requested exactly this outfit (id 24477597) via v3 details", stats.details === detailsBefore + 1 && stats.detailIds.at(-1) === 24477597, JSON.stringify(stats.detailIds.slice(-2)));
  await page.screenshot({ path: path.join(OUT, "outfits-3d-request.png"), clip: { x: 0, y: 0, width: 1280, height: 600 } });
  await page.locator("#rx-inspector").scrollIntoViewIfNeeded();

  await page.click("text=Compare with what they wear now");
  await page.waitForSelector("#rx-inspector .rx-cmp h4, #rx-inspector .rx-cmp strong", { timeout: 15000 });
  await page.waitForTimeout(2500);
  const cmpTxt = await page.evaluate(() => document.querySelector("#rx-inspector .rx-cmp")?.innerText);
  console.log("   ", JSON.stringify(cmpTxt?.slice(0, 200)));
  check("compare: shows only-in-outfit / only-worn lists", /Only in this outfit \(\d+\)/.test(cmpTxt) && /Only worn now \(\d+\)/.test(cmpTxt), cmpTxt?.slice(0, 80));
  await page.locator("#rx-inspector .rx-cmp").scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, "outfits-compare.png") });

  const pagesBefore = ctx.pages().length;
  await page.locator("#rx-inspector .rx-dhead button", { hasText: "Open all items (5)" }).click();
  await page.waitForTimeout(2500);
  console.log("    pages after open-all:", ctx.pages().map((p) => p.url()).join(" , "));
  check("open all items: 5 catalog tabs requested via the background worker", opened.length === 5 && opened.every((u) => /\/catalog\/\d+(\/|$)/.test(u)), JSON.stringify(opened));
  for (const p of ctx.pages()) if (p !== page) await p.close().catch(() => {});

  // back to list keeps state
  await page.getByRole("button", { name: "All outfits", exact: true }).click();
  await page.waitForSelector("#rx-inspector .rx-ocard", { timeout: 5000 });
  check("back returns to the gallery with item counts now known", await page.evaluate(() => /\d+ items/.test(document.querySelector("#rx-inspector .rx-ometa")?.textContent ?? "")));

  await dropSharedCache();
  const d2 = stats.details;
  await page.locator("#rx-inspector .rx-cwrap").nth(4).hover(); // card 5 = "2011" (id 24477562)
  await page.locator("#rx-inspector .rx-cwrap .rx-c3d").nth(4).click();
  for (let i = 0; i < 40 && stats.details === d2; i++) await page.waitForTimeout(250);
  check("gallery card 3D button asks for that outfit (id 24477562)", stats.detailIds.at(-1) === 24477562, JSON.stringify(stats.detailIds.slice(-2)));

  // deep link (used by the hover peek)
  await page.goto("about:blank");
  stats.details = 0; stats.detailIds = [];
  await page.goto("https://www.roblox.com/users/156/profile#rx-outfit-24477562", { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForSelector("#rx-inspector .rx-dname", { timeout: 30000 });
  check("deep link #rx-outfit-ID opens that outfit", (await page.textContent("#rx-inspector .rx-dname")) === "Mock outfit" || stats.detailIds.includes(24477562), JSON.stringify(stats.detailIds));

  // (4) hover peek outfits row (user 261: list not loaded before click)
  await page.evaluate(() => {
    const a = document.createElement("a");
    a.href = "/users/261/profile"; a.textContent = "hover me"; a.id = "t-link";
    a.style.cssText = "position:fixed;top:120px;left:60px;z-index:99999;background:#fff;padding:6px";
    document.body.append(a);
  });
  stats.list = 0;
  await page.hover("#t-link");
  await page.waitForSelector("#rx-peek.rx-show .rx-obtn", { timeout: 20000 });
  await page.waitForTimeout(1500);
  check("peek: outfits row present, no outfit list requested until clicked", stats.list === 0);
  await page.click("#rx-peek .rx-obtn");
  await page.waitForSelector("#rx-peek .rx-orow .rx-tile", { timeout: 15000 });
  await page.waitForTimeout(2500);
  const pk = await page.evaluate(() => ({
    head: document.querySelector("#rx-peek .rx-orow div")?.textContent,
    tiles: document.querySelectorAll("#rx-peek .rx-orow .rx-tile").length,
    imgs: [...document.querySelectorAll("#rx-peek .rx-orow .rx-tile img")].filter((i) => i.src).length,
    href: document.querySelector("#rx-peek .rx-orow .rx-tile")?.getAttribute("href"),
  }));
  console.log("   ", JSON.stringify(pk));
  check("peek: Outfits (N+) with first thumbnails after click, one list request", /^Outfits \(5\+\)$/.test(pk.head) && pk.tiles === 5 && pk.imgs === 5 && stats.list === 1, JSON.stringify(pk));
  check("peek: tile links deep-link to the outfit", /\/users\/261\/profile#rx-outfit-\d+$/.test(pk.href));
  await page.screenshot({ path: path.join(OUT, "outfits-peek.png"), clip: { x: 0, y: 80, width: 520, height: 560 } });

  check("no uncaught page errors", errors.length === 0, errors.join(" | "));
} catch (e) {
  console.log("FAIL  exception:", e.message); results.push(false);
  await ctx.pages().at(-1)?.screenshot({ path: path.join(OUT, "outfits-failure.png") }).catch(() => {});
} finally {
  await ctx.close();
  fs.rmSync(userDir, { recursive: true, force: true });
}
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED");
process.exit(results.every(Boolean) ? 0 : 1);
