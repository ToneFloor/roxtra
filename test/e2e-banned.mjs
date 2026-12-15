// Banned-user profile. Case 1 is REAL (public logged-out roblox.com + APIs, user xg7a 83410246, banned, 21 avatar assets).
// Cases 2-4 are mocked (page.route): banned via redirect chain, not-banned stays put, direct visit to a non-banned id.
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await chromium.launchPersistentContext(fs.mkdtempSync(path.join(os.tmpdir(), "rx-banned-")), { channel: "chromium", headless: true, viewport: { width: 1100, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${x}`); };
const noRbx = (errs) => errs.filter((e) => !/rbxcdn\.com/.test(e));
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "content-type": "application/json" };
const json = (route, body, status = 200) => route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
const shell = "<!doctype html><title>Page Not found</title><body class='rbx-body light-theme' style='font:16px sans-serif;background:#e4e4e8'><div id='content' class='content'><h2>Something went wrong</h2><p>404 | Page Not found</p></div></body>";
const html = (r, s = 404) => r.fulfill({ status: s, contentType: "text/html", body: shell });

try {
  // the worker registers the webNavigation listener; make sure it is up before the first navigation
  if (!ctx.serviceWorkers().length) await ctx.waitForEvent("serviceworker", { timeout: 10000 }).catch(() => {});
  check("extension service worker is running", ctx.serviceWorkers().length > 0);
  // harness quirk: a navigation fired within ~1s of worker start can beat the browser-side listener registration
  await new Promise((r) => setTimeout(r, 1500));
  // ── Case 1: REAL, full redirect chain /users/83410246/profile -> 302 -> request-error -> /banned-users/83410246/profile
  {
    const page = await ctx.newPage(); const errs = [];
    page.on("pageerror", (e) => errs.push(e.message + " " + (e.stack ?? "")));
    await page.goto("https://www.roblox.com/users/83410246/profile", { waitUntil: "domcontentloaded" }).catch(() => {});
    await page.waitForURL(/\/banned-users\/83410246\/profile/, { timeout: 15000 }).catch(() => {});
    check("REAL: redirected to /banned-users/83410246/profile", /\/banned-users\/83410246\/profile/.test(page.url()), page.url());
    await page.waitForSelector("#rx-banned-outfit .rx-tile", { timeout: 20000 }).catch(() => {});
    // wait for the price badges (second render after the catalog lookup) and thumbnails
    await page.waitForFunction(() => document.querySelectorAll("#rx-banned-outfit .rx-price").length > 0, null, { timeout: 15000 }).catch(() => {});
    await page.waitForFunction(() => document.querySelectorAll("#rx-banned .rx-games .rx-game").length > 0, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(2500);
    const d = await page.evaluate(() => ({
      name: document.querySelector("#rx-banned h1")?.textContent,
      tag: document.querySelector(".rx-banned-tag")?.textContent,
      chips: [...document.querySelectorAll("#rx-banned .rx-head .rx-chip")].map((c) => c.textContent),
      tiles: document.querySelectorAll("#rx-banned-outfit .rx-tile").length,
      groups: [...document.querySelectorAll("#rx-banned-outfit h3")].map((x) => x.textContent),
      prices: document.querySelectorAll("#rx-banned-outfit .rx-price").length,
      imgs: [...document.querySelectorAll("#rx-banned-outfit .rx-tile img")].filter((i) => i.src).length,
      swatches: document.querySelectorAll("#rx-banned-outfit .rx-swatch").length,
      note: document.querySelector("#rx-banned-outfit .rx-note")?.textContent,
      games: [...document.querySelectorAll("#rx-banned .rx-game")].map((g) => g.title + "|" + g.getAttribute("href") + "|" + g.querySelector(".rx-visits")?.textContent + "|img:" + !!g.querySelector("img")?.src),
      inspector: !!document.querySelector("#rx-inspector"),
      title: document.title,
    }));
    console.log("   ", JSON.stringify(d));
    check("REAL: name + @user", d.name === "KT R0BIN");
    check("REAL: Banned tag, joined date, id chips", d.tag === "Banned" && d.chips.includes("Joined Apr 22, 2015") && d.chips.includes("ID 83410246"), d.chips.join(","));
    check("REAL: 21 asset tiles", d.tiles === 21, String(d.tiles));
    check("REAL: items grouped (>=4 groups, counts sum to 21)", d.groups.length >= 4 && d.groups.reduce((n, g) => n + Number(/\((\d+)\)/.exec(g)[1]), 0) === 21, d.groups.join(" / "));
    check("REAL: price badges loaded", d.prices > 0, String(d.prices));
    check("REAL: body colour swatches (6)", d.swatches === 6);
    check("REAL: one-line blocked-render note", /Roblox blocks avatar renders/.test(d.note ?? ""));
    check("REAL: games grid has the public game", d.games.length === 1 && /roblox boombox test/.test(d.games[0]) && /\/games\/7080954857\|801 visits/.test(d.games[0]), d.games.join(";"));
    check("REAL: profile inspector did not mount", !d.inspector);
    check("REAL: no page errors", noRbx(errs).length === 0, noRbx(errs).join("|"));
    await page.screenshot({ path: path.join(OUT, "banned-real.png"), fullPage: true });
    await page.close();
  }

  // ── Mocked cases
  const mockApis = async (page, { banned, assets, games }) => {
    await page.route("https://users.roblox.com/v1/users/*", (r) => json(r, { id: Number(/users\/(\d+)/.exec(r.request().url())[1]), name: "mockbanned", displayName: "Mock Banned", created: "2019-03-05T23:59:00Z", isBanned: banned, description: "hello from mock" }));
    await page.route("https://avatar.roblox.com/v1/users/*/avatar", (r) => json(r, { playerAvatarType: "R15", bodyColors: { headColorId: 1, torsoColorId: 23, rightArmColorId: 1, leftArmColorId: 1, rightLegColorId: 194, leftLegColorId: 194 }, scales: {}, assets }));
    await page.route("https://catalog.roblox.com/v1/catalog/items/details", (r) => json(r, { data: [{ id: 1003, name: "Shirt of Doom" }, { id: 1001, name: "Hat", price: 75 }, { id: 1002, name: "Rare", itemRestrictions: ["Limited"], lowestResalePrice: 5000 }] }));
    await page.route("https://thumbnails.roblox.com/v1/**", (r) => {
      const u = new URL(r.request().url()); const ids = (u.searchParams.get("assetIds") ?? u.searchParams.get("universeIds") ?? "").split(",").filter(Boolean);
      json(r, { data: ids.map((id) => ({ targetId: Number(id), state: "Completed", imageUrl: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" })) });
    });
    await page.route("https://games.roblox.com/v2/users/*/games**", (r) => json(r, { data: games }));
  };

  // Case 2: mocked banned user, redirect chain via a faked 302
  {
    const page = await ctx.newPage(); const errs = []; let batches = 0;
    page.on("pageerror", (e) => errs.push(e.message + " " + (e.stack ?? "")));
    await mockApis(page, { banned: true, assets: [
      { id: 1001, name: "Cool Hat", assetType: { id: 8, name: "Hat" } }, { id: 1002, name: "Rare Hair", assetType: { id: 41, name: "HairAccessory" } },
      { id: 1003, name: "Shirt of Doom", assetType: { id: 11, name: "Shirt" } }, { id: 1004, name: "Idle Anim", assetType: { id: 51, name: "IdleAnimation" } }],
      games: [{ id: 5, name: "Zero visits", rootPlace: { id: 55 }, placeVisits: 0 }, { id: 6, name: "Top game", rootPlace: { id: 66 }, placeVisits: 1_250_000 }] });
    await page.route("https://www.roblox.com/users/777/profile", (r) => r.fulfill({ status: 302, headers: { location: "https://www.roblox.com/request-error?code=404" }, body: "" }));
    await page.route("https://www.roblox.com/request-error**", (r) => html(r));
    await page.route("https://www.roblox.com/banned-users/777/profile", (r) => html(r));
    await page.goto("https://www.roblox.com/users/777/profile", { waitUntil: "domcontentloaded" }).catch(() => {});
    await page.waitForURL(/\/banned-users\/777\/profile/, { timeout: 10000 }).catch(() => {});
    check("MOCK banned: redirected via request-error", /\/banned-users\/777\/profile/.test(page.url()), page.url());
    await page.waitForFunction(() => document.querySelectorAll("#rx-banned .rx-game").length === 2 && document.querySelectorAll("#rx-banned-outfit .rx-price").length > 0, null, { timeout: 10000 }).catch(() => {});
    const d = await page.evaluate(() => ({
      name: document.querySelector("#rx-banned h1")?.textContent, tag: document.querySelector(".rx-banned-tag")?.textContent,
      desc: document.querySelector(".rx-desc")?.textContent, joined: [...document.querySelectorAll(".rx-head .rx-chip")].map((c) => c.textContent),
      groups: [...document.querySelectorAll("#rx-banned-outfit h3")].map((x) => x.textContent),
      prices: [...document.querySelectorAll("#rx-banned-outfit .rx-price")].map((x) => x.textContent),
      type: document.querySelector("#rx-banned-outfit .rx-top .rx-chip")?.textContent,
      games: [...document.querySelectorAll("#rx-banned .rx-game .rx-name")].map((x) => x.textContent), visits: [...document.querySelectorAll(".rx-visits")].map((x) => x.textContent),
      errorText: document.body.innerText.includes("Something went wrong"),
    }));
    console.log("   ", JSON.stringify(d));
    check("MOCK banned: name, tag, description, joined (UTC-stable)", d.name === "Mock Banned" && d.tag === "Banned" && d.desc === "hello from mock" && d.joined.includes("Joined Mar 5, 2019"), d.joined.join(","));
    check("MOCK banned: groups Accessories(2)/Clothing(1)/Animations(1)", d.groups.join("|") === "Accessories (2)|Clothing (1)|Animations & emotes (1)", d.groups.join("|"));
    check("MOCK banned: price badges incl. Limited + Off sale", d.prices.includes("R$ 75") && d.prices.some((p) => /^Limited/.test(p)) && d.prices.includes("Off sale"), d.prices.join(","));
    check("MOCK banned: R15 chip", d.type === "R15");
    check("MOCK banned: games sorted by visits, K/M format", d.games.join("|") === "Top game|Zero visits" && d.visits.join("|") === "1.2M visits|0 visits", d.visits.join("|"));
    check("MOCK banned: Roblox error text replaced", !d.errorText);
    check("MOCK banned: no page errors", noRbx(errs).length === 0, noRbx(errs).join("|"));
    await page.screenshot({ path: path.join(OUT, "banned-mock.png"), fullPage: true });
    await page.close();
  }

  // Case 3: user is NOT banned: a request-error after a profile visit must stay put
  {
    const page = await ctx.newPage(); let userCalls = 0;
    await mockApis(page, { banned: false, assets: [], games: [] });
    await page.route("https://users.roblox.com/v1/users/55", (r) => { userCalls++; json(r, { id: 55, name: "gooduser", displayName: "Good", created: "2020-01-01T00:00:00Z", isBanned: false }); });
    await page.route("https://www.roblox.com/users/55/profile", (r) => r.fulfill({ status: 302, headers: { location: "https://www.roblox.com/request-error?code=404" }, body: "" }));
    await page.route("https://www.roblox.com/request-error**", (r) => html(r));
    await page.route("https://www.roblox.com/banned-users/55/profile", (r) => html(r));
    await page.goto("https://www.roblox.com/users/55/profile", { waitUntil: "domcontentloaded" }).catch(() => {});
    await page.waitForFunction(() => true); await page.waitForTimeout(2500);
    check("MOCK not banned: stays on request-error, one users call", /request-error/.test(page.url()) && userCalls === 1, `${page.url()} calls=${userCalls}`);
    // direct reload of request-error: record was one-shot, so no users call and no redirect
    await page.reload({ waitUntil: "domcontentloaded" }); await page.waitForTimeout(1500);
    check("MOCK: one-shot record, reload does nothing", /request-error/.test(page.url()) && userCalls === 1, `calls=${userCalls}`);
    // direct visit of the own route for a non-banned id
    await page.goto("https://www.roblox.com/banned-users/55/profile", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#rx-banned", { timeout: 8000 });
    await page.waitForFunction(() => /isn't banned/.test(document.querySelector("#rx-banned")?.innerText ?? ""), null, { timeout: 5000 }).catch(() => {});
    const t = await page.evaluate(() => ({ text: document.querySelector("#rx-banned")?.innerText, tag: !!document.querySelector(".rx-banned-tag"), link: document.querySelector("#rx-banned a")?.getAttribute("href"), outfit: !!document.querySelector("#rx-banned-outfit") }));
    check("MOCK direct visit, not banned: message + link, no Banned tag/outfit", /isn't banned/.test(t.text) && !t.tag && !t.outfit && t.link === "/users/55/profile", JSON.stringify(t));
    await page.close();
  }
} catch (e) { console.log("FAIL exception:", e.stack); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
