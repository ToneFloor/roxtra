// Banned-user profile. Case 1 is REAL (public logged-out roblox.com + APIs, user xg7a 83410246, banned; what they wear is compared with Roblox's own answer).
// Cases 2-4 are mocked (page.route): banned via redirect chain, not-banned stays put, direct visit to a non-banned id.
// Case 5 is mocked: the logged-in 3D route (render POST polled Pending->Completed, CDN JSON/OBJ/MTL/PNG) + the WebGL viewer.
// Run: node build.mjs --test, then RX_OUT=dist-test node test/e2e-banned.mjs
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { launchTempContext } from "./temp-profile.mjs";
import { closeWelcome, press, steps, until } from "./communities/kit.mjs";
const ICON = readFileSync("src/core/public/icons/128.png");
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const ctx = await launchTempContext("rx-banned-", { channel: "chromium", headless: true, viewport: { width: 1100, height: 900 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`, "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); }; // details only for a failure: long ones pushed the FAIL line out of the report
// Not ours: Roblox's CDN scripts, and Roblox's live error page behind the faked 302 (a redirect can't be mocked, and its scripts are stopped here). An error with a frame of the extension always counts.
const noRbx = (errs) => errs.filter((e) => /chrome-extension:/.test(e) || !/rbxcdn\.com|www\.roblox\.com\/request-error/.test(e));
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS", "content-type": "application/json" };
const json = (route, body, status = 200) => route.fulfill({ status, headers: cors, body: JSON.stringify(body) });
// only for the mocked cases, which model a signed-in viewer: Roblox says who that is in the head of every page
const shell = "<!doctype html><title>Page Not found</title><meta name='user-data' data-userid='1' data-name='mockviewer'><body class='rbx-body light-theme' style='font:16px sans-serif;background:#e4e4e8'><div id='content' class='content'><h2>Something went wrong</h2><p>404 | Page Not found</p></div></body>";
const html = (r, s = 404) => r.fulfill({ status: s, contentType: "text/html", body: shell });
const settle = (what, run, ms = 10000) => until(what, run, ms).catch(() => {}); // the check that follows reads it once more
const WEAR = "#rx-banned [data-rx-section=wearing]";
/** What the page says. It is drawn in a shadow root, which the test build leaves open. */
const read = (page) => page.evaluate(() => {
  const root = document.querySelector("#rx-banned")?.shadowRoot, all = (s) => [...(root?.querySelectorAll(s) ?? [])].filter((e) => !e.closest("[data-rx-leaving]")), one = (s) => all(s)[0];
  const tiles = (id) => all(`[data-rx-section=${id}] a.tile`).map((a) => ({ href: a.getAttribute("href"), title: a.title, name: a.querySelector(".t").textContent, sub: a.querySelector("span.small").textContent, img: !!a.querySelector("img")?.src }));
  return { name: one("h1")?.textContent, badges: all(".tags > *").map((b) => b.textContent), about: one(".about")?.textContent,
    chips: all("[data-rx-section=wearing] .k-ch button").map((b) => `${b.querySelector(".k-tx").textContent} (${b.querySelector(".sr").textContent})`), // the digits are drawn apart for the eye: the plain number is read
    type: one("[data-rx-section=wearing] .bar.top .k-bg")?.textContent, swatches: all(".dots i").length, note: one("[data-rx-section=wearing] p[role=status]")?.textContent, view3d: !!one(".view")?.checkVisibility() && one(".view").offsetHeight > 1,
    worn: tiles("wearing"), friends: tiles("friends"), groups: tiles("groups"), games: tiles("games"), heads: all(".card h2").map((x) => x.textContent), tabs: all("[role=tab],[role=tablist]").length,
    moreHidden: all("[data-rx-section=friends] .more button,[data-rx-section=groups] .more button").map((x) => x.hidden), face: { text: one(".face")?.textContent, img: !!one(".face img") },
    text: all(".page").map((x) => x.innerText).join("\n"), link: one(".page a")?.getAttribute("href"), wearing: !!one("[data-rx-section=wearing]"), profileWear: !!document.querySelector("#rx-wear"), title: document.title };
});
/** The whole page: friends, groups and games are asked for when they are almost on screen, and only cards near the screen are drawn. So each part is
 *  read while it is in the middle of the screen, once `ready` likes its cards (or the time is up). */
const readAll = async (page, ready = {}, ms = 15000) => {
  const got = {};
  for (const id of ["wearing", "friends", "groups", "games"]) {
    const part = page.locator(`#rx-banned [data-rx-section=${id}]`), ok = ready[id] ?? ((l) => l.length > 0);
    await part.waitFor({ timeout: 10000 }).catch(() => {});
    await settle(id, async () => { await part.evaluate((e) => (e.querySelector(".more") ?? e).scrollIntoView({ block: "center", behavior: "instant" }), null, { timeout: 2000 }).catch(() => {}); await page.waitForTimeout(200); got[id] = (await read(page))[id === "wearing" ? "worn" : id]; return ok(got[id]); }, ms);
  }
  const d = await read(page);
  return { ...d, worn: got.wearing, friends: got.friends, groups: got.groups, games: got.games };
};

const stage = steps(check, () => ctx.pages().at(-1)); // a case that stops is a failure, and the cases after it still run
try {
  // the worker registers the webNavigation listener; make sure it is up before the first navigation
  if (!ctx.serviceWorkers().length) await ctx.waitForEvent("serviceworker", { timeout: 10000 }).catch(() => {});
  check("extension service worker is running", ctx.serviceWorkers().length > 0);
  await closeWelcome(ctx); // a covered tab draws no frames
  // harness quirk: a navigation fired within ~1s of worker start can beat the browser-side listener registration
  await new Promise((r) => setTimeout(r, 1500));
  // ── Case 1: REAL, full redirect chain /users/83410246/profile -> 302 -> request-error -> /banned-users/83410246/profile
  await stage("REAL", async () => {
    const page = await ctx.newPage(); const errs = []; let live = null; // Roblox's own list, as the page got it: a live avatar can change (21 items on 2026-12-15, 20 now)
    page.on("response", (r) => { if (r.ok() && r.request().method() === "GET" && /avatar\.roblox\.com\/v2\/avatar\/users\/83410246\/avatar$/.test(r.url())) r.json().then((x) => { live = x.assets; }, () => {}); });
    page.on("pageerror", (e) => errs.push(e.message + " " + (e.stack ?? "")));
    await page.goto("https://www.roblox.com/users/83410246/profile", { waitUntil: "domcontentloaded" }).catch(() => {});
    await page.waitForURL(/\/banned-users\/83410246\/profile/, { timeout: 15000 }).catch(() => {});
    check("REAL: redirected to /banned-users/83410246/profile", /\/banned-users\/83410246\/profile/.test(page.url()), page.url());
    await page.locator(`${WEAR} a.tile`).first().waitFor({ timeout: 20000 }).catch(() => {});
    // the prices come after the items
    const d = await readAll(page, { wearing: (l) => l.length >= 12 && l.some((x) => x.sub), friends: () => true, groups: () => true }), counts = d.chips.map((c) => Number(/\((\d+)\)/.exec(c)[1]));
    console.log("   ", JSON.stringify(d));
    const all = live?.length ?? 0, ids = (l) => [...l].map(Number).sort((a, b) => a - b).join();
    check("REAL: Roblox's own answer was read, with more than the first 12 items", all > 12, `${all} items, ${new Set(live?.map((a) => a.id)).size} different`);
    // "Show all" draws the rest: every worn item has its card
    const more = page.locator(`${WEAR} .more button`), worn = new Set();
    await press(more).catch(() => {});
    await settle("all cards", async () => { for (const l of [`${WEAR} h2`, `${WEAR} .more`]) { await page.locator(l).first().evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" })); await page.waitForTimeout(150); for (const x of (await read(page)).worn) worn.add(x.href); } return worn.size >= all; });
    const cards = ids([...worn].map((x) => /\/catalog\/(\d+)/.exec(x)?.[1])), want = ids((live ?? []).map((a) => a.id));
    check("REAL: a card for each worn item, and no other", all > 0 && cards === want, `\n    got  ${cards}\n    want ${want}`);
    check("REAL: name + @user", d.name === "KT R0BIN");
    check("REAL: Banned tag, joined date, id chips", d.badges[0] === "Banned" && d.badges.includes("Joined Apr 22, 2015") && d.badges.includes("ID 83410246"), d.badges.join(","));
    check("REAL: every worn item is counted (All pill)", all > 0 && /^All /.test(d.chips[0]) && counts[0] === all, `${counts[0]} of ${all}`);
    check("REAL: category pills (>=4, counts sum to all of them)", all > 0 && d.chips.length >= 5 && counts.slice(1).reduce((n, c) => n + c, 0) === all, d.chips.join(" / "));
    check("REAL: prices loaded", d.worn.some((x) => x.sub), d.worn.map((x) => x.sub).join());
    check("REAL: body colour swatches (6)", d.swatches === 6);
    check("REAL logged-out: 3D needs login -> one-line note, viewer removed, grid kept", /^Log in to Roblox to see this avatar in 3D/.test(d.note ?? "") && !d.view3d && d.worn.length === 12, d.note); // the first 12; "Show all" has the rest
    check("REAL: games grid has the public game", d.games.length === 1 && /roblox boombox test/.test(d.games[0].name) && /\/games\/7080954857(\/|$)/.test(d.games[0].href) && d.games[0].sub === "801 visits", JSON.stringify(d.games));
    check("REAL: the profile's Currently Wearing did not mount", !d.profileWear);
    check("REAL: no page errors", noRbx(errs).length === 0, noRbx(errs).join("|"));
    await page.screenshot({ path: path.join(OUT, "banned-real.png"), fullPage: true });
    await page.close();
  });

  // ── Mocked cases
  const mockApis = async (page, { banned, assets, games }) => {
    await page.route(/^https?:/, (r) => r.abort()); // the first route is asked last: what nobody answers below never reaches Roblox
    // the glob also matches /v1/users/authenticated (shared/session.ts viewer lookup on a page without <meta user-data>); the handler
    // crashed on its non-numeric id. The mocked cases model a SIGNED-IN viewer (portraits render only for one, shared/revealApi.ts)
    await page.route("https://users.roblox.com/v1/users/*", (r) => /\/v1\/users\/\d+$/.test(r.request().url()) ? json(r, { id: Number(/users\/(\d+)/.exec(r.request().url())[1]), name: "mockbanned", displayName: "Mock Banned", created: "2019-03-05T23:59:00Z", isBanned: banned, description: "hello from mock" }) : json(r, { id: 1, name: "mockviewer", displayName: "Mock Viewer" }));
    // the header portrait (shared/revealApi.ts) reads the v2 avatar before its 2D render: without this it went to the LIVE site
    // and the portrait gave up before rendering. Case 5 registers its own v2 route later (later routes win).
    await page.route("https://avatar.roblox.com/v2/avatar/users/*/avatar", (r) => json(r, { playerAvatarType: "R15", scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, bodyColor3s: { headColor3: "AF9483", torsoColor3: "AF9483", rightArmColor3: "AF9483", leftArmColor3: "AF9483", rightLegColor3: "AF9483", leftLegColor3: "AF9483" }, assets: assets.map((a) => ({ ...a, currentVersionId: 1 })) }));
    await page.route("https://avatar.roblox.com/v1/users/*/avatar", (r) => json(r, { playerAvatarType: "R15", bodyColors: { headColorId: 1, torsoColorId: 23, rightArmColorId: 1, leftArmColorId: 1, rightLegColorId: 194, leftLegColorId: 194 }, scales: {}, assets }));
    await page.route("https://catalog.roblox.com/v1/catalog/items/details", (r) => json(r, { data: [{ id: 1003, name: "Shirt of Doom" }, { id: 1001, name: "Hat", price: 75 }, { id: 1002, name: "Rare", itemRestrictions: ["Limited"], lowestResalePrice: 5000 }] }));
    await page.route("https://thumbnails.roblox.com/v1/**", (r) => {
      const u = new URL(r.request().url()); const ids = (u.searchParams.get("assetIds") ?? u.searchParams.get("universeIds") ?? u.searchParams.get("userIds") ?? u.searchParams.get("groupIds") ?? "").split(",").filter(Boolean);
      json(r, { data: ids.map((id) => ({ targetId: Number(id), state: "Completed", imageUrl: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" })) });
    });
    await page.route("https://games.roblox.com/v2/users/*/games**", (r) => json(r, { data: games }));
    // Friends + Groups sections: one id-only friend (name filled by id), one group without a role
    await page.route("https://friends.roblox.com/v1/users/*/friends", (r) => json(r, { data: [{ id: 31, name: "", displayName: "" }, { id: 32, name: "pal", displayName: "Pal" }] }));
    await page.route("https://users.roblox.com/v1/users", (r) => json(r, { data: [{ id: 31, name: "buddy", displayName: "Buddy" }] }));
    await page.route("https://groups.roblox.com/v1/users/*/groups/roles**", (r) => json(r, { data: [{ group: { id: 41, name: "Builders" }, role: { name: "Owner", rank: 255 } }, { group: { id: 42, name: "Fans" } }] }));
  };

  // Case 2: mocked banned user, redirect chain via a faked 302
  await stage("MOCK banned", async () => {
    const page = await ctx.newPage(); const errs = []; let batches = 0, removed = 0;
    page.on("pageerror", (e) => errs.push(e.message + " " + (e.stack ?? "")));
    page.on("request", (q) => { if (/\/outfits(\?|$)|can-view-inventory|inventory\.roblox\.com/.test(q.url())) removed++; }); // services the old tabs used
    await mockApis(page, { banned: true, assets: [
      { id: 1001, name: "Cool Hat", assetType: { id: 8, name: "Hat" } }, { id: 1002, name: "Rare Hair", assetType: { id: 41, name: "HairAccessory" } },
      { id: 1003, name: "Shirt of Doom", assetType: { id: 11, name: "Shirt" } }, { id: 1004, name: "Idle Anim", assetType: { id: 51, name: "IdleAnimation" } }],
      games: [{ id: 5, name: "Zero visits", rootPlace: { id: 55 }, placeVisits: 0 }, { id: 6, name: "Top game", rootPlace: { id: 66 }, placeVisits: 1_250_000 }] });
    let r2d777 = 0;
    await page.route("https://avatar.roblox.com/v1/avatar/render", (r) => {
      if (r.request().postDataJSON()?.thumbnailConfig?.thumbnailType !== "2d") return r.fallback();
      r2d777++; json(r, { errors: [{ code: 0, message: "mock" }] }, 500);
    });
    await page.route("https://www.roblox.com/users/777/profile", (r) => r.fulfill({ status: 302, headers: { location: "https://www.roblox.com/request-error?code=404" }, body: "" }));
    await page.route("https://www.roblox.com/request-error**", (r) => html(r));
    await page.route("https://www.roblox.com/banned-users/777/profile", (r) => html(r));
    // the real case can outlast the MV3 worker's 30 s idle timeout; a plain request-error visit (no record → no-op)
    // messages the worker and wakes it, so the webNavigation listener is live for the 302 below
    await page.goto("https://www.roblox.com/request-error?code=404", { waitUntil: "domcontentloaded" }).catch(() => {});
    await page.waitForTimeout(1500);
    await page.goto("https://www.roblox.com/users/777/profile", { waitUntil: "domcontentloaded" }).catch(() => {});
    await page.waitForURL(/\/banned-users\/777\/profile/, { timeout: 10000 }).catch(() => {});
    check("MOCK banned: redirected via request-error", /\/banned-users\/777\/profile/.test(page.url()), page.url());
    await page.locator(`${WEAR} a.tile`).first().waitFor({ timeout: 10000 }).catch(() => {});
    const d = await readAll(page, { wearing: (l) => l.length === 4 && l.filter((x) => x.sub).length >= 3, friends: (l) => l.length === 2 && l.every((f) => f.sub && !/^ID /.test(f.name)), groups: (l) => l.length === 2, games: (l) => l.length === 2 }), row = (l) => l.map((x) => `${x.href}|${x.name}|${x.sub}`).join(";"), prices = d.worn.map((x) => x.sub), errorText = await page.evaluate(() => document.body.innerText.includes("Something went wrong"));
    console.log("   ", JSON.stringify(d));
    check("MOCK banned: name, tag, description, joined (UTC-stable)", d.name === "Mock Banned" && d.badges[0] === "Banned" && d.about === "hello from mock" && d.badges.includes("Joined Mar 5, 2019"), d.badges.join(","));
    check("MOCK banned: pills All(4)/Accessories(2)/Clothing(1)/Animations(1)", d.chips.join("|") === "All (4)|Accessories (2)|Clothing (1)|Animations & emotes (1)", d.chips.join("|"));
    check("MOCK banned: price badges incl. Limited + Off sale", prices.includes("R$ 75") && prices.some((p) => /^Limited/.test(p)) && prices.includes("Off sale"), prices.join(","));
    check("MOCK banned: R15 chip", d.type === "R15");
    check("MOCK banned: games sorted by visits, K/M format", d.games.map((x) => x.name).join("|") === "Top game|Zero visits" && d.games.map((x) => x.sub).join("|") === "1.2M visits|0 visits", row(d.games));
    check("MOCK banned: Roblox error text replaced", !errorText);
    check("MOCK banned: no tabs; Currently Wearing, Friends, Communities, Games sections in order", d.tabs === 0 && d.heads.join("|") === "Currently Wearing|Friends (2)|Communities (2)|Games (2)", d.heads.join("|"));
    check("MOCK banned: friends by id get names, round-card links", row(d.friends) === "/users/31/profile|Buddy|@buddy;/users/32/profile|Pal|@pal", row(d.friends));
    check("MOCK banned: groups link to communities, role only when given", row(d.groups) === "/communities/41/|Builders|Owner;/communities/42/|Fans|", row(d.groups));
    check("MOCK banned: short Friends/Groups lists have no \"Show all\"", d.moreHidden.length === 2 && d.moreHidden.every(Boolean), String(d.moreHidden));
    check("MOCK banned: no Outfits/Inventory requests", removed === 0, String(removed));
    await settle("the portrait was tried", async () => r2d777 >= 1); await page.waitForTimeout(500);
    const ph = (await read(page)).face;
    check("MOCK banned: portrait render failed -> initial kept, no empty frame", r2d777 >= 1 && ph.text === "M" && !ph.img, JSON.stringify({ ...ph, r2d777 }));
    check("MOCK banned: no page errors", noRbx(errs).length === 0, noRbx(errs).join("|"));
    await page.screenshot({ path: path.join(OUT, "banned-mock.png"), fullPage: true });
    await page.close();
  });

  // Case 3: user is NOT banned: a request-error after a profile visit must stay put
  await stage("MOCK not banned", async () => {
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
    let r2d55 = 0; page.on("request", (q) => { if (/avatar\/render/.test(q.url()) && /"2d"/.test(q.postData() ?? "")) r2d55++; });
    await page.goto("https://www.roblox.com/banned-users/55/profile", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#rx-banned", { timeout: 8000 });
    await settle("the message", async () => /isn't banned/.test((await read(page)).text ?? ""), 5000);
    const t = await read(page);
    check("MOCK direct visit, not banned: message + link, no Banned tag/outfit", /isn't banned/.test(t.text) && !t.badges.includes("Banned") && !t.wearing && t.link === "/users/55/profile", JSON.stringify(t));
    check("MOCK direct visit, not banned: no portrait, no 2D render", !t.face.img && r2d55 === 0, `pic=${t.face.img} renders=${r2d55}`);
    await page.close();
  });

  // Case 5: MOCK logged-in 3D. Synthetic R6-shaped OBJ (7 boxes: head, torso, arms, legs, hat), torso textured.
  await stage("MOCK 3D", async () => {
    const box = (o, mat, cx, cy, cz, sx, sy, sz) => {
      const L = []; const base = o.v;
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) L.push(`v ${cx + x * sx / 2} ${cy + y * sy / 2} ${cz + z * sz / 2}`);
      const vi = (x, y, z) => base + ((x > 0) << 2 | (y > 0) << 1 | (z > 0)) + 1;
      const faces = [[[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1], 1], [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1], 2],
        [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1], 3], [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1], 4],
        [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1], 5], [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1], 6]];
      L.push(`usemtl ${mat}`);
      for (const [a, b, c, d, n] of faces) L.push(`f ${[a, b, c, d].map((p, i) => `${vi(...p)}/${i + 1}/${n}`).join(" ")}`);
      o.v += 8; o.lines.push(...L);
    };
    const o = { v: 0, lines: ["vt 0 0", "vt 1 0", "vt 1 1", "vt 0 1", "vn 1 0 0", "vn -1 0 0", "vn 0 1 0", "vn 0 -1 0", "vn 0 0 1", "vn 0 0 -1"] };
    box(o, "torso", 0, 3, 0, 2, 2, 1); box(o, "head", 0, 4.6, 0, 1.2, 1.2, 1.2);
    box(o, "skin", -1.5, 3, 0, 1, 2, 1); box(o, "skin", 1.5, 3, 0, 1, 2, 1);
    box(o, "pants", -0.5, 1, 0, 1, 2, 1); box(o, "pants", 0.5, 1, 0, 1, 2, 1); box(o, "hat", 0, 5.45, 0, 1.4, 0.5, 1.4);
    const obj = o.lines.join("\n");
    const mtl = "newmtl torso\nKd 1 1 1\nmap_Kd texhash\nnewmtl head\nKd 0.686 0.58 0.514\nnewmtl skin\nKd 0.686 0.58 0.514\nnewmtl pants\nKd 0.15 0.17 0.25\nnewmtl hat\nKd 0.1 0.1 0.1\nd 0.95\n";
    const manifest = { camera: { position: { x: 0, y: 3.5, z: 12 }, direction: { x: 0, y: 0, z: -1 }, fov: 30 }, aabb: { min: { x: -2, y: 0, z: -0.7 }, max: { x: 2, y: 5.7, z: 0.7 } }, obj: "objhash", mtl: "mtlhash", textures: ["texhash"] };
    const page = await ctx.newPage(); const errs = []; let renders = 0, portraitRenders = 0; let renderBody = null;
    page.on("pageerror", (e) => errs.push(e.message + " " + (e.stack ?? "")));
    await page.emulateMedia({ reducedMotion: "reduce" });
    await mockApis(page, { banned: true, assets: [{ id: 1001, name: "Cool Hat", assetType: { id: 8, name: "Hat" } }, { id: 1003, name: "Shirt of Doom", assetType: { id: 11, name: "Shirt" } }], games: [] });
    await page.route("https://avatar.roblox.com/v2/avatar/users/*/avatar", (r) => json(r, { playerAvatarType: "R6", scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, bodyColor3s: { headColor3: "AF9483", torsoColor3: "AF9483", rightArmColor3: "AF9483", leftArmColor3: "AF9483", rightLegColor3: "AF9483", leftLegColor3: "AF9483" }, assets: [{ id: 1001, assetType: { id: 8, name: "Hat" }, currentVersionId: 7 }, { id: 1003, assetType: { id: 11, name: "Shirt" }, currentVersionId: 8 }] }));
    await page.route("https://avatar.roblox.com/v1/avatar/render", (r) => {
      if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
      const body = r.request().postDataJSON();
      if (body?.thumbnailConfig?.thumbnailType === "2d") { portraitRenders++; return json(r, portraitRenders === 1 ? { targetId: 0, state: "Pending" } : { targetId: 0, state: "Completed", imageUrl: "https://t2.rbxcdn.com/portrait" }); }
      renders++; renderBody = body;
      json(r, renders === 1 ? { targetId: 0, state: "Pending" } : { targetId: 0, state: "Completed", imageUrl: "https://t1.rbxcdn.com/mockjson" });
    });
    const cdn = { mockjson: ["application/json", JSON.stringify(manifest)], objhash: ["text/plain", obj], mtlhash: ["text/plain", mtl], texhash: ["image/png", ICON], portrait: ["image/png", ICON] };
    let cdnHits = [];
    await page.route("https://*.rbxcdn.com/*", (r) => {
      const u = new URL(r.request().url()); const k = u.pathname.slice(1); cdnHits.push(u.host + "/" + k);
      const hit = cdn[k]; if (!hit) return r.fulfill({ status: 404, body: "" });
      r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "content-type": hit[0] }, body: hit[1] });
    });
    await page.route("https://www.roblox.com/banned-users/888/profile", (r) => html(r));
    await page.goto("https://www.roblox.com/banned-users/888/profile", { waitUntil: "domcontentloaded" });
    const view = page.locator(`${WEAR} .view`), cv = view.locator("canvas"), turn = view.locator("button[aria-pressed]:has-text('rotat')");
    await view.locator("canvas[data-frames]").waitFor({ timeout: 15000 }).catch(() => {});
    await settle("the note", async () => /items/.test((await read(page)).note ?? "") && !/Building/.test((await read(page)).note));
    const has = (await cv.count()) === 1;
    if (has) await cv.scrollIntoViewIfNeeded(); await page.waitForTimeout(800);
    const c0 = has ? await cv.evaluate((c) => ({ ...c.dataset })) : {}, s5 = await read(page);
    const s0 = { ok: has, tris: c0.tris, frames: Number(c0.frames), yaw: c0.yaw, dist: c0.dist, pressed: await turn.getAttribute("aria-pressed", { timeout: 3000 }).catch(() => null), note: s5.note, tiles: s5.worn.length,
      above: has && await view.evaluate((v) => { const first = v.getRootNode().querySelector("[data-rx-section=wearing] a.tile"); return !!first && !!(v.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING) && v.getBoundingClientRect().bottom <= first.getBoundingClientRect().top; }) };
    console.log("   ", JSON.stringify(s0), "cdn:", cdnHits.join(","));
    check("MOCK 3D: render polled Pending->Completed (2 POSTs), 3d config, hex colours, asset ids", renders === 2 && renderBody?.thumbnailConfig?.thumbnailType === "3d" && renderBody?.avatarDefinition?.bodyColors?.headColor === "#AF9483" && renderBody?.avatarDefinition?.assets?.map((a) => a.id).join() === "1001,1003", `renders=${renders}`);
    check("MOCK 3D: CDN manifest/obj/mtl/texture fetched (hash -> tN host)", ["t1.rbxcdn.com/mockjson", "objhash", "mtlhash", "texhash"].every((k) => cdnHits.some((h) => h.endsWith(k))), cdnHits.join(","));
    check("MOCK 3D: canvas drew 84 triangles", s0.ok && s0.tris === "84" && s0.frames > 0, JSON.stringify(s0));
    check("MOCK 3D: viewer above the item grid, grid kept, success note", s0.above && s0.tiles === 2 && /^Rebuilt by Roblox/.test(s0.note ?? ""), JSON.stringify(s0));
    check("MOCK 3D: reduced motion -> auto-rotate off, no frames while idle", has && s0.pressed === "false" && Number(await cv.getAttribute("data-frames")) === s0.frames);
    check("MOCK 3D: there is a model to look at, turn and zoom", has);
    if (has) { // without one the portrait below is still checked
    // pixels: the model covers a real part of the view (not blank / not a sliver)
    const cover = async () => { const png = await view.screenshot();
      return page.evaluate(async (b64) => { const img = new Image(); img.src = "data:image/png;base64," + b64; await img.decode();
        const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const x = c.getContext("2d"); x.drawImage(img, 0, 0);
        const d = x.getImageData(0, 0, c.width, c.height).data; const o = (14 * c.width + 14) * 4; const bg = [d[o], d[o + 1], d[o + 2]]; let n = 0;
        for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 40) n++;
        return n / (d.length / 4); }, png.toString("base64")); };
    const cov = await cover();
    check("MOCK 3D: model visible (5%-60% of the view differs from background)", cov > 0.05 && cov < 0.6, cov.toFixed(3));
    await view.screenshot({ path: path.join(OUT, "banned-3d-front.png") });
    const bb = await cv.boundingBox();
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.mouse.down(); await page.mouse.move(bb.x + bb.width / 2 - 120, bb.y + bb.height / 2 + 10, { steps: 4 }); await page.mouse.up();
    await page.mouse.wheel(0, 300); await page.waitForTimeout(300);
    const s1 = await cv.evaluate((c) => ({ yaw: c.dataset.yaw, dist: c.dataset.dist }));
    check("MOCK 3D: drag rotates, wheel zooms out", Number(s1.yaw) > Number(s0.yaw) + 0.5 && Number(s1.dist) > Number(s0.dist), `${s0.yaw}->${s1.yaw} ${s0.dist}->${s1.dist}`);
    await cv.evaluate((c) => c.scrollIntoView({ block: "center" }));
    await view.screenshot({ path: path.join(OUT, "banned-3d-turned.png") });
    const f0 = Number(await cv.getAttribute("data-frames"));
    await press(turn); await page.waitForTimeout(600);
    const f1 = Number(await cv.getAttribute("data-frames"));
    check("MOCK 3D: auto-rotate toggle starts the loop", (await cv.getAttribute("data-frames")) && f1 > f0 + 5 && (await turn.getAttribute("aria-pressed")) === "true", `${f0}->${f1}`);
    }
    const face = page.locator("#rx-banned .face");
    await face.locator("img").waitFor({ timeout: 8000 }).catch(() => {});
    await settle("it has faded in", () => face.evaluate((e) => { const i = e.querySelector("img"); return !!i && getComputedStyle(i.parentElement).opacity === "1"; }), 3000);
    const pp = await face.evaluate((e) => { const i = e.querySelector("img"), r = i?.getBoundingClientRect(), box = e.getBoundingClientRect(); let o = 1; for (let x = i; x; x = x.parentElement) o *= Number(getComputedStyle(x).opacity);
      return { src: i?.getAttribute("src"), ok: !!i && i.complete && i.naturalWidth > 0, crop: !!i && getComputedStyle(i).objectViewBox !== "none", opacity: String(o), w: Math.round(box.width), h: Math.round(box.height), fills: !!r && Math.round(r.width) === 96 && Math.round(r.height) === 96 }; });
    check("MOCK 3D: header portrait rebuilt (2D render polled), loaded, cropped, full opacity, 96px slot", pp.src === "https://t2.rbxcdn.com/portrait" && pp.ok && pp.crop && pp.opacity === "1" && pp.w === 96 && pp.h === 96 && pp.fills && portraitRenders === 2, JSON.stringify({ ...pp, portraitRenders }));
    check("MOCK 3D: no page errors", noRbx(errs).length === 0, noRbx(errs).join("|"));
    await page.screenshot({ path: path.join(OUT, "banned-3d-page.png") });
    await page.close();
  });
} catch (e) { console.log("FAIL exception:", e.stack); results.push(false); }
finally { await ctx.close(); }
console.log(results.every(Boolean) ? "\nALL PASS" : "\nSOME FAILED"); process.exit(results.every(Boolean) ? 0 : 1);
