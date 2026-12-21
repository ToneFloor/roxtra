// User tag chips on profiles, against REAL public Roblox data, logged out (read-only GETs / public POST lookups only).
// Run: node next/build.mjs --test, then RX_OUT=dist-next-test node test/e2e-usertags.mjs   (needs the internet)
// Real accounts (verified live 2026-12-15, see docs/port/specs/usertags.md):
//   26542 Guru        member of "Official Group of Roblox" (Team Member)          -> Roblox Staff only
//   3991272 Pokediger1 verified + member of "Roblox Video Stars" (Video Star)       -> Video Star only
//   1 Roblox          verified, not staff, not star                                 -> no chip
// Profiles show only Staff, Video Star, Banned and your own categories. Verified, Friend, New account, Veteran and mutual chips are gone from profiles (R2a, B5).
// Also: category creation through the chip menu and persistence, and a settings toggle. Keep runs few: Roblox rate-limits.
// Own categories are per Roblox account (roxtra.tags.cats@<viewer id>): logged out there is no "+ Category" button and nothing is saved.
// For the logged-in half a stand-in <meta name="user-data" data-userid="10"> is added to the page (only while sessionStorage.rxTestUser is set);
// that is the only thing that makes the extension see "account 10": the page itself stays a logged-out public page, and account 77 has its own data.
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, shown as whole, until } from "../next/test/discover-chat/world.mjs";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-tag-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };
const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent("serviceworker");
const setSettings = (patch) => sw.evaluate(async (p) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...p } }); }, patch);
await ctx.addInitScript(() => {
  let id = null; try { id = sessionStorage.getItem("rxTestUser"); } catch { /* blocked */ }
  if (id) document.addEventListener("DOMContentLoaded", () => { const m = document.createElement("meta"); m.setAttribute("name", "user-data"); m.dataset.userid = id; document.head.append(m); });
});
const getStore = (k) => sw.evaluate(async (key) => (await chrome.storage.local.get(key))[key] ?? null, k);
const cacheOf = () => sw.evaluate(async () => (await chrome.storage.local.get("roxtra.tags.cache"))["roxtra.tags.cache"] ?? {});
try {
  await closeWelcome(ctx);
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => { if (!/rbxcdn\.com/.test(e.stack ?? "")) errs.push(e.message); });
  const chips = () => page.$$eval("#rx-tags .tag[data-tag]", (els) => els.map((e) => e.dataset.tag));
  const settle = async (want) => { // wait until chips stop changing (lookups are async), max 12 s
    let last = "", stable = 0;
    for (let i = 0; i < 48 && stable < 6; i++) { await page.waitForTimeout(250); const c = (await chips()).join(); stable = c === last && c.length >= want ? stable + 1 : 0; last = c; }
    return chips();
  };
  // a row with nothing to say is taken away again, so the header is what every visit waits for
  const visit = async (id) => { // roblox.com occasionally times out from this machine: retry the navigation, never the assertions
    for (let a = 0; ; a++) { try { await page.goto(`https://www.roblox.com/users/${id}/profile`, { waitUntil: "domcontentloaded", timeout: 45000 }); await page.waitForSelector(".user-profile-header .stylistic-alts-username", { state: "attached", timeout: 25000 }); return; } catch (e) { if (a >= 2) throw e; await page.waitForTimeout(3000); } }
  };

  // users.roblox.com (account age) times out now and then from this machine; chips that depend on it are retried by revisiting
  // (the cache keeps what already succeeded), so a network blip is not reported as a feature failure.
  const visitUntil = async (id, want, pred) => { for (let a = 0; a < 4; a++) { await visit(id); const c = await settle(want); if (await pred(c)) return c; await page.waitForTimeout(4000); } return chips(); };

  /** One run shows everything: when a wait throws, that step is counted as failed and the next one still runs. After the first failure nothing waits long. */
  const step = async (what, run) => {
    try { await run(); } catch (e) {
      check(`step "${what}" ran to its end`, false, e.message);
      ctx.setDefaultTimeout(8000); ctx.setDefaultNavigationTimeout(30_000);
      for (const p of ctx.pages()) await p.keyboard.press("Escape").catch(() => {});
    }
  };
  await step("staff account", async () => {
    // 1. staff account
    const guru = await visitUntil(26542, 1, (c) => c.includes("staff"));
    check("Guru (Official Group of Roblox, Team Member) gets the Roblox Staff chip", guru.includes("staff"), guru.join());
    check("Guru has no Video Star chip", !guru.includes("star"), guru.join());
    check("Guru (account made 2007) has no Veteran / New / Friend / mutual / Verified chip on a profile", guru.join() === "staff", guru.join());
    // Tags are neutral with a dot in their own colour: check ROXTRA's colour is the one applied
    // (Roblox's own CSS must not override it) and that the text stays readable on the real page background.
    const tagInfo = await page.$eval('#rx-tags [data-tag="staff"]', (e) => {
      const page = getComputedStyle(document.body).backgroundColor;
      const px = (c) => { const g = document.createElement("canvas").getContext("2d"); g.fillStyle = page; g.fillRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data].slice(0, 3); };
      const lum = (v) => { const l = v.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
      const cs = getComputedStyle(e), a = lum(px(cs.color)), b = lum(px(cs.backgroundColor)), dot = e.querySelector("i"), want = document.createElement("i");
      want.style.color = dot.style.getPropertyValue("--c");
      return { varSet: /^--c:\s*#[0-9a-f]{3,8};?$/i.test(dot.getAttribute("style") ?? ""), dot: !!want.style.color && getComputedStyle(dot).backgroundColor === want.style.color && dot.offsetWidth >= 6, contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
    });
    check("chip colour is ROXTRA's (the tag's own colour on its dot, not overridden by Roblox CSS) and readable (>= 4.5:1)", tagInfo.varSet && tagInfo.dot && tagInfo.contrast >= 4.5, JSON.stringify(tagInfo));
    const staffTip = await page.getAttribute('#rx-tags [data-tag="staff"]', "title");
    check("staff tooltip names the role and does not claim employment", /Team Member/.test(staffTip ?? "") && /not proof/i.test(staffTip ?? ""), staffTip);
    const mountOk = await page.evaluate(() => { const r = document.querySelector("#rx-tags"); const u = document.querySelector(".user-profile-header .stylistic-alts-username"); return !!r && r.previousElementSibling === u?.parentElement && !!r.closest(".user-profile-header-info"); });
    check("chip row sits right under the @username line inside .user-profile-header-info", mountOk);
    await page.screenshot({ path: path.join(OUT, "tags-profile-staff.png"), clip: { x: 40, y: 380, width: 800, height: 110 } });
  });

  await step("video star + verified", async () => {
    // 2. video star + verified
    const star = await visitUntil(3991272, 1, (c) => c.includes("star"));
    check("Pokediger1 gets Video Star", star.includes("star"), star.join());
    check("Pokediger1 is verified but gets no Verified chip (Roblox shows its own badge)", !star.includes("verified") && star.join() === "star", star.join());
    check("Pokediger1 is not marked staff", !star.includes("staff"), star.join());
    const starTip = await page.getAttribute('#rx-tags [data-tag="star"]', "title");
    check("star tooltip names the Video Stars group role", /Video Star/.test(starTip ?? ""), starTip);
    await page.screenshot({ path: path.join(OUT, "tags-profile-star.png"), clip: { x: 40, y: 380, width: 800, height: 110 } });
  });

  await step("chips survive React re-rendering of the header", async () => {
    // 4. chips survive React re-rendering of the header
    await page.waitForTimeout(3000);
    check("chips still present 3 s later", (await chips()).includes("star"));
  });

  await step("verified, neither staff nor star", async () => {
    // 3. verified, neither staff nor star (guards against 'everything is tagged')
    for (let a = 0; a < 4 && !(await cacheOf())[1]?.g; a++) { await visit(1); await until("the lookup landed", async () => (await cacheOf())[1]?.g, 8000).catch(() => {}); } // no chip must mean "asked, and there is none"
    await page.waitForTimeout(1000);
    const rb = await chips();
    check("Roblox account: no chip at all (verified is not a profile chip; not staff, not star)", rb.length === 0, rb.join());
  });

  await step("cache stored for a day, not stored for nobody", async () => {
    // 5. cache stored for a day, not stored for nobody: entries exist for the 3 ids with stamps
    const cache = await cacheOf();
    check("cache holds the 3 users with a group-lookup stamp, and no profile (verified) lookup was made", [26542, 3991272, 1].every((i) => cache[i]?.g && !cache[i]?.a), JSON.stringify(Object.keys(cache)));
    check("cache entry for Guru records staff role", cache[26542]?.s === "Team Member", JSON.stringify(cache[26542]));
    check("cache entry for Pokediger1 records star role", cache[3991272]?.t === "Video Star", JSON.stringify(cache[3991272]));
  });

  await step("second visit of a cached user makes no tag lookups of ours", async () => {
    // 6. second visit of a cached user makes no tag lookups of ours. users.roblox.com/v1/users/{id} is ALSO called by Roblox's own page,
    //    so the baseline (our tags switched off) is measured first and our extra calls must be zero beyond it.
    const mine = /groups\.roblox\.com\/v[12]\/users\/\d+\/groups\/roles|users\.roblox\.com\/v1\/users\/\d+$/;
    const countCalls = async () => { const calls = []; const f = (r) => { if (mine.test(r.url())) calls.push(r.url().replace(/https:\/\/[^/]+/, "")); }; page.on("request", f); await page.goto("https://www.roblox.com/users/3991272/profile", { waitUntil: "domcontentloaded" }); await page.waitForSelector(".user-profile-header .stylistic-alts-username", { timeout: 20000 }); await page.waitForTimeout(3500); page.off("request", f); return calls; };
    await setSettings({ "tags.profile": false });
    const base = await countCalls();
    await setSettings({ "tags.profile": true });
    const withTags = await countCalls();
    check("cached player: no tag requests beyond Roblox's own page calls", withTags.length === base.length, `base=${base.join(",")} with=${withTags.join(",")}`);
    const probe = await page.$("#rx-tags"); check("...and the chips still render from the cache", !!probe && (await chips()).includes("star"));
  });

  await step("logged out", async () => {
    // 7a. logged out: categories belong to an account, so there is no button and nothing is stored
    check("logged out: no '+ Category' button", (await page.locator("#rx-tags").getByRole("button").count()) === 0);
    check("logged out: no categories key at all", (await sw.evaluate(async () => Object.keys(await chrome.storage.local.get(null)).filter((k) => k.startsWith("roxtra.tags.cats")))).length === 0);
  });

  await step("as account 10", async () => {
    // 7. as account 10 (stand-in meta tag): own category via the chip menu, persists across reload; account 77's category is never shown
    await sw.evaluate(async () => { await chrome.storage.local.set({ "roxtra.tags.cats@77": { defs: [{ id: "c77", name: "Secret77", color: "#ff0000" }], assign: { 3991272: ["c77"] } } }); });
    await page.evaluate(() => sessionStorage.setItem("rxTestUser", "10"));
    await visit(3991272); await settle(3);
    check("account 10 does not see account 77's category on the same player", !(await chips()).some((c) => c.startsWith("cat:")) && !/Secret77/.test(await page.locator("#rx-tags .row").innerText()), (await chips()).join());
    // the same box as on the Friends page: make the category under "Manage categories", then tick it
    const add = page.locator("#rx-tags").getByRole("button", { name: "Category", exact: true }), pop = page.locator('[role=dialog][aria-label^="Organize "]');
    await whole(add); await add.click(); await whole(pop);
    const manage = pop.getByRole("button", { name: "Manage categories" }); await whole(manage); await manage.click();
    const name = pop.getByLabel("New category", { exact: true }); await name.waitFor(); await whole(name);
    await name.fill("Favourite creator"); await pop.getByRole("button", { name: "Add", exact: true }).click();
    await pop.getByLabel("Name of Favourite creator", { exact: true }).waitFor();
    const back = pop.getByRole("button", { name: "Back" }); await whole(back); await back.click();
    const tick = pop.getByRole("checkbox", { name: "Favourite creator", exact: true }); await tick.waitFor(); await whole(tick); await tick.click();
    await page.waitForSelector('#rx-tags [data-tag^="cat:"]');
    check("new category appears as a chip", (await page.textContent('#rx-tags [data-tag^="cat:"]')) === "Favourite creator");
    await page.screenshot({ path: path.join(OUT, "tags-profile-category.png"), clip: { x: 40, y: 380, width: 800, height: 110 } });
    await visit(3991272); await settle(3);
    check("category chip persists after reload", (await chips()).some((c) => c.startsWith("cat:")));
    await visit(26542); await settle(3);
    check("category is not on other players", !(await chips()).some((c) => c.startsWith("cat:")));
    const mineCats = await getStore("roxtra.tags.cats@10"), theirCats = await getStore("roxtra.tags.cats@77"), stray = await getStore("roxtra.tags.cats");
    check("saved under account 10's key; account 77's untouched; no unscoped key", mineCats?.defs?.length === 1 && mineCats.defs[0].name === "Favourite creator" && theirCats?.defs?.length === 1 && theirCats.defs[0].name === "Secret77" && stray === null, JSON.stringify([mineCats, theirCats, stray]));
    await page.evaluate(() => sessionStorage.removeItem("rxTestUser"));
  });

  await step("per-kind toggle", async () => {
    // 8. per-kind toggle
    await setSettings({ "tags.staff": false });
    await visit(26542); await page.waitForTimeout(3000);
    const off = await chips();
    check("tags.staff off hides the staff chip", !off.includes("staff"), off.join());
    await setSettings({ "tags.staff": true, "tags.veteran": true, "tags.verified": true, "tags.mutual": true, "tags.new": true });
    await visit(3991272); await page.waitForTimeout(3000);
    check("tags.verified / veteran / new / mutual on: still no such chip on a profile", (await chips()).join() === "star", (await chips()).join());
    await setSettings({ "tags.staff": true, "tags.profile": false });
    for (let a = 0; ; a++) { try { await page.goto("https://www.roblox.com/users/26542/profile", { waitUntil: "domcontentloaded", timeout: 45000 }); await page.waitForSelector(".user-profile-header", { timeout: 25000 }); break; } catch (e) { if (a >= 2) throw e; await page.waitForTimeout(3000); } }
    await page.waitForTimeout(1500);
    check("tags.profile off: no chip row at all", (await page.$("#rx-tags")) === null);
    check("no page errors", errs.length === 0, errs.join("|"));
  });
} catch (e) { console.log("FAIL exception:", e.message); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
