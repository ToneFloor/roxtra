// E2E: outfit gallery, outfit detail, cost, compare, search, hover-peek outfits row.
// The outfits live in the profile's Inventory section. Stand-in profile page (fixtures/profile.mjs); real: thumbnails.
// Recorded real responses (avatar.roblox.com, see test/fixtures/outfits/mock.mjs) because logged out that host allows ~1 request/min.
// MOCK: outfit-list page 2 ("Mock ..." outfits) and the synthetic details of outfits with no recording.
// Run: node next/build.mjs --test, then RX_OUT=dist-next-test node test/e2e-outfits.mjs   (SHOTS=<dir> for screenshots)
// The gallery and the hover card stand in open shadow roots of a --test build: locators see into them, document.querySelector does not.
import path from "node:path";
import fs from "node:fs";
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, shown, steps, until } from "../next/test/discover-chat/world.mjs";
import { installAvatarMocks } from "./fixtures/outfits/mock.mjs";
import { press, routeProfiles } from "./fixtures/profile.mjs";

const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots");
fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-outf-", {
  channel: "chromium", headless: true, viewport: { width: 1280, height: 1100 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--host-resolver-rules=MAP www.roblox.com 127.0.0.1:9" /* routes miss the tabs the extension opens: no live page loads */],
});
ctx.setDefaultTimeout(15_000); ctx.setDefaultNavigationTimeout(30_000);
const results = [];
const check = (name, ok, extra = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name} ${extra}`); };
const step = steps(check, () => ctx.pages().at(-1)); // a step that stops is one FAIL, and the next one starts
const stats = {};

try {
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent("serviceworker", { timeout: 15000 }).catch(() => null);
  check("extension loaded", !!sw);
  await installAvatarMocks(ctx, stats);
  await routeProfiles(ctx);
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://www.roblox.com" });

  await closeWelcome(ctx);
  const page = await ctx.newPage();
  const inv = page.locator("#rx-pinv"), cards = inv.locator("button.tile[data-id]"), names = () => cards.locator(".name").allTextContents();
  const btn = (name) => inv.getByRole("button", { name, exact: true }), search = inv.getByRole("searchbox", { name: "Search outfits" });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let outfitThumbReqs = 0, outfitThumbIds = 0;

  page.on("request", (r) => {
    const m = /thumbnails\.roblox\.com\/v1\/users\/outfits\?userOutfitIds=([\d,]+)/.exec(r.url());
    if (m) { outfitThumbReqs++; outfitThumbIds += m[1].split(",").length; }
  });

  await page.goto("https://www.roblox.com/users/156/profile", { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.waitForSelector("#rx-pinv", { timeout: 30000 });
  await page.click("#rx-pinv .rx-sec-head");
  await inv.locator(".rx-cats button").first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(800);
  check("no outfit request before the Outfits tab is opened", !stats.list && !stats.details && outfitThumbReqs === 0, JSON.stringify(stats));
  let dname, cost;

  // (1) gallery
  await step("(1) gallery", async () => {
  await press(inv.locator(".rx-cats button").last());
  await cards.first().waitFor({ timeout: 20000 });
  await page.waitForTimeout(3000);
  const g = {
    cards: await cards.count(),
    withImg: await cards.locator("img.on").count(), // "on": the picture has loaded
    names: await names(),
    tab: await inv.locator(".rx-cats button").last().textContent(),
    more: await btn("Load more").count() === 1,
  };
  console.log("   ", JSON.stringify(g));
  check("gallery shows 5 real outfit cards with names", g.cards === 5 && g.names.includes("2007") && g.names.includes("Early 2011"));
  check("every visible card has its rendered thumbnail", g.withImg === g.cards, `${g.withImg}/${g.cards}`);
  check("thumbnails fetched in one batched request", outfitThumbReqs === 1 && outfitThumbIds === 5, `reqs=${outfitThumbReqs} ids=${outfitThumbIds}`);
  check("tab label shows count with + when more pages", g.tab === "Outfits (5+)" && g.more, g.tab);
  check("no outfit detail fetched yet", !stats.details);
  await page.locator("#rx-pinv").scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, "outfits-gallery.png") });
  });

  // paging (page 2 is MOCK)
  await step("paging (page 2 is MOCK)", async () => {
  await press(btn("Load more"));
  await until("8 cards", async () => await cards.count() === 8, 15000);
  check("Load more appends page 2 (mock) and removes the button", await btn("Load more").count() === 0);
  });

  // search by name
  await step("search by name", async () => {
  await search.fill("2011");
  await page.waitForTimeout(400);
  const byName = await names();
  check("search by name", byName.length === 2 && byName.every((n) => n.includes("2011")), JSON.stringify(byName));
  });
  // search by item: nothing until indexed
  await step("search by item: nothing until indexed", async () => {
  await search.fill("Turbo");
  await page.waitForTimeout(400);
  check("item search finds nothing before indexing (and fetched no details)", (await cards.count()) === 0 && !stats.details);
  await press(btn("Search inside outfits"));
  await cards.first().waitFor({ timeout: 20000 });
  const byItem = await names();
  check("search inside outfits finds the (real) outfits wearing the Turbo hat, not the mock ones", byItem.includes("2015") && !byItem.some((n) => n.startsWith("Mock")), JSON.stringify(byItem));
  check("indexing loaded each outfit once, one at a time", stats.details === 8 && new Set(stats.detailIds).size === 8, `details=${stats.details}`);
  await page.screenshot({ path: path.join(OUT, "outfits-search.png"), clip: { x: 0, y: 0, width: 1280, height: 700 } });
  await search.fill("");
  await page.waitForTimeout(400);
  });

  // (2) detail
  await step("(2) detail", async () => {
  const before = stats.details;
  await press(cards.filter({ hasText: "2015" }));
  dname = inv.locator(".head h2"), cost = inv.locator(".cost");
  await dname.waitFor({ timeout: 15000 });
  check("opening an outfit adds no extra request (already indexed, cached)", stats.details === before);
  await cost.locator("b").filter({ hasText: /R\$/ }).waitFor({ timeout: 25000 });
  await page.waitForTimeout(2500);
  const all = (at) => inv.locator(at).allTextContents();
  const d = {
    name: await dname.textContent(),
    chips: (await inv.locator(".info > .row").first().innerText()).split("·").map((t) => t.trim()),
    scale: (await all(".info > .small")).join("|"),
    big: await cost.locator("b").textContent(),
    sub: (await all(".cost .small")).join(" || "),
    render: await inv.locator(".shot img.on").count() === 1,
    groups: await all("h3"),
    prices: await all(".group .tile .small"),
    swatches: await inv.locator(".info .dots i").count(),
  };
  console.log("   ", JSON.stringify(d));
  check("detail: name, R6 chip, 5 items (body parts excluded)", d.name === "2015" && d.chips.includes("R6") && d.chips.includes("5 items"), JSON.stringify(d.chips));
  check("detail: scale line + 6 body colours", /Height \d+%/.test(d.scale) && d.swatches === 6, d.scale);
  check("detail: larger render loaded", d.render);
  const total = Number(/R\$ ([\d,]+)/.exec(d.big)[1].replace(/,/g, ""));
  check("detail: total cost counts the Limited at resale (>= 900) and is a lower bound (+)", total >= 900 && d.big.endsWith("+"), d.big);
  check("detail: breakdown names Limited, off sale and not-found items", /Limited at lowest resale/.test(d.sub) && /off sale/.test(d.sub) && /not found in the catalog/.test(d.sub), d.sub);
  check("detail: off-sale items are never labelled Free", d.prices.length > 0 && !d.prices.includes("Free") && d.prices.includes("Off sale"), JSON.stringify(d.prices));
  await page.locator("#rx-pinv").scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, "outfits-detail.png") });
  });

  // (3) actions
  // Clipboard content is not read back (headless clipboard is not a real proof); the text builders are unit tested.
  await step("(3) actions", async () => {
  const clickCopy = async (label) => {
    await press(btn(label));
    await page.waitForTimeout(250);
    return inv.locator(".info button").allTextContents();
  };
  let texts = await clickCopy("Copy ids");
  check("copy asset IDs button confirms", texts.some((t) => t.trim() === "Copied"), JSON.stringify(texts));
  await btn("Copy ids").waitFor(); // label resets
  texts = await clickCopy("Copy list");
  check("copy item list button confirms", texts.some((t) => t.trim() === "Copied"), JSON.stringify(texts));
  await btn("Copy list").waitFor();

  await page.locator("#rx-pinv").scrollIntoViewIfNeeded();

  await press(btn("Compare with now"));
  const cmp = inv.locator("div", { has: page.locator("p", { hasText: /in common|The same as/ }) }).last();
  await cmp.waitFor({ timeout: 15000 });
  await page.waitForTimeout(2500);
  const cmpTxt = await cmp.innerText();
  console.log("   ", JSON.stringify(cmpTxt?.slice(0, 200)));
  check("compare: shows only-in-outfit / only-worn lists", /Only in this outfit \(\d+\)/.test(cmpTxt) && /Only worn now \(\d+\)/.test(cmpTxt), cmpTxt?.slice(0, 80));
  await cmp.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(OUT, "outfits-compare.png") });

  const pagesBefore = ctx.pages().length;
  await press(btn("Open 5 items"));
  await page.waitForTimeout(2500);
  console.log("    pages after open-all:", ctx.pages().map((p) => p.url()).join(" , "));
  const opened = (await sw.evaluate(() => chrome.tabs.query({}))).map((t) => t.pendingUrl || t.url).filter((u) => /roblox\.com\/catalog\//.test(u));
  check("open all items: 5 catalog tabs requested via the background worker", opened.length === 5 && opened.every((u) => /\/catalog\/\d+(\/|$)/.test(u)), JSON.stringify(opened));
  for (const p of ctx.pages()) if (p !== page) await p.close().catch(() => {});
  await page.bringToFront();
  });

  // back to list keeps state
  await step("back to list keeps state", async () => {
  await press(btn("All outfits"));
  await cards.first().waitFor({ timeout: 5000 });
  check("back returns to the gallery with item counts now known", /\d+ items/.test(await cards.locator(".meta").first().textContent()));
  });

  // deep link (used by the hover peek)
  await step("deep link (used by the hover peek)", async () => {
  await page.goto("about:blank");
  stats.details = 0; stats.detailIds = [];
  await page.goto("https://www.roblox.com/users/156/profile#rx-outfit-24477562", { waitUntil: "domcontentloaded", timeout: 45000 });
  await dname.waitFor({ timeout: 30000 });
  check("deep link #rx-outfit-ID opens that outfit", (await dname.textContent()) === "Mock outfit" || stats.detailIds.includes(24477562), JSON.stringify(stats.detailIds));
  });

  // (4) hover peek outfits row (user 261: list not loaded before click)
  await step("(4) hover peek outfits row (user 261: list not loaded before click)", async () => {
  await page.evaluate(() => {
    const a = document.createElement("a");
    a.href = "/users/261/profile"; a.textContent = "hover me"; a.id = "t-link";
    a.style.cssText = "position:fixed;top:120px;left:60px;z-index:99999;background:#fff;padding:6px";
    document.body.append(a);
  });
  stats.list = 0;
  await page.hover("#t-link");
  const peek = page.locator("#rx-peek:popover-open"), show = peek.getByRole("button", { name: "Show outfits", exact: true }), tiles = peek.locator('a.tile[href*="#rx-outfit-"]');
  await show.waitFor({ timeout: 20000 });
  await page.waitForTimeout(1500);
  check("peek: outfits row present, no outfit list requested until clicked", stats.list === 0);
  await shown(show); await show.click();
  await tiles.first().waitFor({ timeout: 15000 });
  await page.waitForTimeout(2500);
  const pk = {
    head: await peek.getByText(/^Outfits/).first().textContent(),
    tiles: await tiles.count(),
    imgs: await tiles.locator("img.on").count(),
    href: await tiles.first().getAttribute("href"),
  };
  console.log("   ", JSON.stringify(pk));
  check("peek: Outfits (N+) with first thumbnails after click, one list request", /^Outfits \(5\+\)$/.test(pk.head) && pk.tiles === 5 && pk.imgs === 5 && stats.list === 1, JSON.stringify(pk));
  check("peek: tile links deep-link to the outfit", /\/users\/261\/profile#rx-outfit-\d+$/.test(pk.href));
  await page.screenshot({ path: path.join(OUT, "outfits-peek.png"), clip: { x: 0, y: 80, width: 520, height: 560 } });

  check("no uncaught page errors", errors.length === 0, errors.join(" | "));
  });
} catch (e) {
  console.log("FAIL  exception:", e.message); results.push(false);
  await ctx.pages().at(-1)?.screenshot({ path: path.join(OUT, "outfits-failure.png") }).catch(() => {});
} finally {
  await ctx.close();
}
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED");
process.exit(results.every(Boolean) ? 0 : 1);
