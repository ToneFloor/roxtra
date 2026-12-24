// The end of a profile: Limiteds, and the Game completion window behind the button beside Badges. See world.mjs for how to run it.
// Breaks if: anything is asked before the end is near, a private list leaves an empty box, Stop or closing the window goes on reading, the button moves the badges, a broken scan is saved, value and RAP stand on a profile twice, or the tiles differ from Roblox's or lose their moving preview.
import { html, run, shot, stored, until, usual } from "./world.mjs";

const badge = (id, place) => ({ id, name: `Badge ${id}`, enabled: true, statistics: { awardedCount: 100, winRatePercentage: 0.1 }, awarder: { id: place } }), list = (data, next = null) => ({ data, nextPageCursor: next });
const routes = (o = {}) => ({ ...o, "https://inventory.roblox.com/v1/users/21/can-view-inventory": { canView: true }, "https://inventory.roblox.com/v1/users/21/assets/collectibles*": list([{ userAssetId: 1, assetId: 1, name: "Item 1", recentAveragePrice: 1000 }]),
  "https://badges.roblox.com/v1/users/21/badges/awarded-dates*": { data: [{ badgeId: 1, awardedDate: "2026-01-02T00:00:00Z" }] }, "https://badges.roblox.com/v1/users/21/badges?*": list([badge(1, 11), badge(2, 11)]),
  "https://badges.roblox.com/v1/universes/*": list([badge(1, 11), badge(2, 11), badge(3, 11), badge(4, 11)]), "https://games.roblox.com/v1/games/multiget-place-details*": [{ placeId: 11, universeId: 111, name: "Obby" }], ...usual, ...o }); // `o` again: a key in both must keep the caller's answer
const badges = `<div class="profile-carousel"><div style="display:flex;flex-direction:column;gap:14px"><div><a href="/users/21/inventory/#!/badges" class="items-center inline-flex" style="display:inline-flex;height:28px;vertical-align:top"><h2 style="margin:0">Abzeichen</h2></a></div><div id="tiles" style="height:200px">Roblox</div></div></div>`;
const profile = html(`<div class="profile-content">${badges}<div style="height:3000px">Roblox</div></div>`);
/** Are there dollars in the totals, and in a tile? */
const dollars = async (end) => { await end.locator(".tile").first().waitFor(); const n = async (s) => (await end.locator(s).allTextContents()).some((t) => t.includes("$18.75")) ? 1 : 0; return `${await n(".sums")},${await n(".tile")}`; };
const look = async (page, name) => { await page.waitForTimeout(500); await page.locator("#rx-limiteds .credit").scrollIntoViewIfNeeded(); await shot(page, name); };
await run("profile end", {}, async (b, check) => {
  const asked = []; b.ctx.on("request", (r) => { if (/collectibles|badges\.roblox/.test(r.url())) asked.push(r.url()); });
  const page = await b.page("/users/21/profile", profile, routes()); await page.waitForTimeout(2500); check("nothing is asked before the end is near", asked.length === 0, asked);
  await page.evaluate(() => scrollTo(0, 9e9)); const end = page.locator("#rx-limiteds"); await end.getByRole("heading", { name: "Limiteds" }).waitFor(); check("Limiteds with the value", /Value\s*R\$ 1,500/.test((await end.innerText()).replace(/\n/g, " ")) || await end.getByText("R$ 1,500").count() > 0);
  check("dollars on the total and on the tile", await dollars(end) === "1,1", await dollars(end)); await look(page, "limiteds-dark");
  check("no badge is read before the press", !asked.some((u) => /badges\.roblox/.test(u)), asked);
  check("the end holds Limiteds alone", await end.getByText("Game completion").count() === 0);
  const open = (p) => p.getByRole("button", { name: "Game completion" }).click(), win = page.getByRole("dialog", { name: "Game completion" }), reads = () => asked.filter((u) => /badges\.roblox/.test(u)).length;
  const gap = () => page.evaluate(() => document.querySelector("#tiles").getBoundingClientRect().top - document.querySelector(".profile-carousel").getBoundingClientRect().top); check("the button moves nothing", await gap() === 42, await gap());
  await open(page); await win.getByText("2 of 4 badges").waitFor(); check("a complete scan is saved", (await until(page, "saved", () => stored(b, "roxtra.completion.21"))).badges === 2);
  await page.waitForTimeout(500); await shot(page, "completion-dark"); await page.keyboard.press("Escape"); await win.waitFor({ state: "detached" }); const before = reads();
  await open(page); await win.getByText("2 of 4 badges").waitFor(); check("opened again: the saved result, nothing read", reads() === before, [before, reads()]);
  await win.getByRole("button", { name: /Obby/ }).click(); const d = page.getByRole("dialog", { name: "Obby" }); await d.getByText(/^Earned /).first().waitFor(); check("the game's badges with their dates", await d.getByText("Not earned").count() === 2); await page.close();
  await b.worker.evaluate(() => chrome.storage.local.remove(["roxtra.completion.21", "roxtra.completion.index"]));

  // a read that never ends by itself: each page of badges points to another one
  let n = 0; const slow = await b.page("/users/21/profile", profile, routes({ "https://badges.roblox.com/v1/users/21/badges?*": async () => { n++; await new Promise((r) => setTimeout(r, 150)); return { json: list([badge(n, 11)], `c${n}`) }; } }));
  const w = slow.getByRole("dialog", { name: "Game completion" }), rests = async () => { await slow.waitForTimeout(400); const was = n; await slow.waitForTimeout(1200); return n === was; };
  await open(slow); await until(slow, "reading", () => n > 2); await w.getByRole("button", { name: "Stop" }).click(); await w.getByText("Stopped. Nothing was saved.").waitFor(); check("Stop ends the reading", await rests(), n);
  let had = n; await w.getByRole("button", { name: "Read again" }).click(); await until(slow, "reading again", () => n > had + 2); await w.getByRole("button", { name: "Close" }).click(); await w.waitFor({ state: "detached" }); check("closing the window ends the reading", await rests(), n);
  had = n; await open(slow); await until(slow, "reads at once", () => n > had + 1); await b.set({ "completion.enabled": false }); await w.waitFor({ state: "detached" });
  check("switched off: window, button and reading are gone", await rests() && await slow.getByRole("button", { name: "Game completion" }).count() === 0); check("nothing of it was saved", !await stored(b, "roxtra.completion.21")); await b.set({ "completion.enabled": true }); await slow.close();
  const none = await b.page("/users/21/profile", profile.replace(badges, ""), routes()); await none.waitForTimeout(1500); check("no Badges section: no button", await none.getByRole("button", { name: "Game completion" }).count() === 0); await none.close();

  const half = await b.page("/users/21/profile", profile, routes({ "https://badges.roblox.com/v1/users/21/badges?*": async (q) => (/cursor=b/.test(q.url()) ? { status: 400 } : { json: list([badge(1, 11)], "b") }) }));
  await open(half); await half.getByText(/this is incomplete and was not saved/).waitFor(); await half.waitForTimeout(500);
  check("half a scan is said and not saved", !await stored(b, "roxtra.completion.21")); await half.close();
  await b.set({ "limiteds.usd": "off" }); const plain = await b.page("/users/21/profile", profile.replace("dark-theme", "light-theme").replace("</head>", "<style>body{background:#fff!important}</style></head>"), routes()); await plain.evaluate(() => scrollTo(0, 9e9)); await plain.getByRole("heading", { name: "Limiteds" }).waitFor(); check("off: no dollars", await dollars(plain.locator("#rx-limiteds")) === "0,0", await dollars(plain.locator("#rx-limiteds")));
  await b.set({ "limiteds.usd": "buy" }); await plain.reload(); await plain.evaluate(() => scrollTo(0, 9e9)); await plain.getByRole("heading", { name: "Limiteds" }).waitFor(); await dollars(plain.locator("#rx-limiteds")); await look(plain, "limiteds-light"); await plain.close();
  const priv = await b.page("/users/21/profile", profile, routes({ "https://inventory.roblox.com/v1/users/21/can-view-inventory": { canView: false } })); await priv.evaluate(() => scrollTo(0, 9e9)); await priv.waitForTimeout(3500);
  check("a private inventory shows no card", await priv.getByRole("heading", { name: "Limiteds" }).count() === 0);
});

// value and RAP once: the line under the counts, or the section at the end
await run("one value", {}, async (b, check) => {
  await b.ctx.route("https://api.rolimons.com/players/**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ success: true, value: 1500, rap: 1000 }) }));
  const withCounts = html(`<div class="profile-platform-container"><div class="user-profile-header"><h1>x</h1><div><a class="radius-circle" href="#">1 Friends</a></div></div><div class="profile-content"><div style="height:3000px">Roblox</div></div></div>`), line = (p) => p.locator("[data-rx=rolimons]");
  // every line that ever stood there, also for one frame
  await b.ctx.addInitScript(() => { window.lines = 0; new MutationObserver((l) => { for (const r of l) for (const n of r.addedNodes) if (n.dataset?.rx === "rolimons") window.lines++; }).observe(document, { childList: true, subtree: true }); });
  const open = (o) => b.page("/users/21/profile", withCounts, routes(o)), INV = "https://inventory.roblox.com/v1/users/21/", down = (p) => p.evaluate(() => scrollTo(0, 9e9));
  const both = await open(); await both.waitForTimeout(1500); await down(both); await both.locator("#rx-limiteds").getByRole("heading", { name: "Limiteds" }).waitFor(); await both.waitForTimeout(600);
  check("the section is there: no line, not even for a moment", await both.evaluate(() => window.lines) === 0);
  await b.set({ "profile.limiteds": false }); await line(both).waitFor(); check("section switched off: the line takes over", /value R\$ 1,500 · RAP R\$ 1,000/.test(await line(both).innerText()));
  await b.set({ "profile.limiteds": true }); await line(both).waitFor({ state: "detached" }); check("on again: the line goes", true); await both.close();
  const priv = await open({ [`${INV}can-view-inventory`]: { canView: false } }); await line(priv).waitFor(); check("private: no section will come, so the line is there without scrolling", await priv.evaluate(() => scrollY) === 0); await priv.close();
  const none = await open({ [`${INV}assets/collectibles*`]: list([]) }); await none.waitForTimeout(1500); check("not known yet: no line", await line(none).count() === 0); await down(none); await line(none).waitFor(); check("the section had nothing to show: the line comes", await none.getByRole("heading", { name: "Limiteds" }).count() === 0); await none.close();
});

const CUBE = `${[..."01"].flatMap((x) => [..."01"].flatMap((y) => [..."01"].map((z) => `v ${x} ${y} ${z}`))).join("\n")}\ng Player1\n${["1 2 4", "1 4 3", "5 7 8", "5 8 6", "1 5 6", "1 6 2", "3 4 8", "3 8 7", "1 3 7", "1 7 5", "2 6 8", "2 8 4"].map((f) => `f ${f}`).join("\n")}\n`;
await run("tiles", {}, async (b, check) => {
  const models = [], own = [1, 2, 4].map((id) => ({ userAssetId: id, assetId: id, name: `Item ${id} with a name that needs two whole lines`, recentAveragePrice: 1000 }));
  const page = await b.page("/users/21/profile", profile.replace("</style>", "body{--color-common-shimmer:rgba(208,217,251,.12)}</style>"), routes({ "https://inventory.roblox.com/v1/users/21/assets/collectibles*": list(own),
    "https://catalog.roblox.com/v1/catalog/items/*/details*": { assetType: 8 }, "https://thumbnails.roblox.com/v1/assets-thumbnail-3d*": (q) => { models.push(q.url()); return { json: { state: "Completed", imageUrl: "https://t1.rbxcdn.com/model" } }; }, "https://t1.rbxcdn.com/model": { obj: "https://t1.rbxcdn.com/cube" }, "https://t1.rbxcdn.com/cube": () => ({ body: CUBE }),
    "https://thumbnails.roblox.com/v1/assets?*": async (q) => ({ json: { data: new URL(q.url()).searchParams.get("assetIds").split(",").map((id) => ({ targetId: Number(id), state: "Completed", imageUrl: "https://tr.rbxcdn.com/still" })) } }), "https://tr.rbxcdn.com/still": () => ({ headers: { "content-type": "image/svg+xml" }, body: `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150"><circle cx="75" cy="75" r="50" fill="#d9a441"/></svg>` }) }));
  await page.evaluate(() => scrollTo(0, 9e9)); const tiles = page.locator("#rx-limiteds .tile"); await tiles.nth(2).waitFor(); await tiles.first().scrollIntoViewIfNeeded(); await page.waitForTimeout(600);
  // the numbers of Roblox's own item tiles on a profile, read from the real page on 2026-12-22
  const look = await tiles.evaluateAll(([a, c]) => { const css = (s) => getComputedStyle(a.querySelector(s)), p = css(".pic"), n = css(".nm"), i = css(".is"); return [a.offsetWidth, c.getBoundingClientRect().left - a.getBoundingClientRect().right, a.querySelector(".pic").offsetHeight, p.borderRadius, p.backgroundColor, p.backgroundImage, n.fontSize, n.lineHeight, a.querySelector(".nm").offsetHeight, i.fontSize, i.lineHeight].join(); });
  check("size, gap, corner, background and text of Roblox's item tiles", look === "152,12,152,8px,rgba(208, 217, 251, 0.12),linear-gradient(rgba(208, 217, 251, 0.12), rgba(208, 217, 251, 0.12)),16px,20px,40,16px,20px", look);
  const spots = () => tiles.evaluateAll((l) => l.map((t) => { const r = t.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }).join()), before = await spots(), playing = (n) => tiles.nth(n).locator(".rx-card-preview canvas");
  await page.mouse.move(5, 5); check("no model before a hover", !models.length, models);
  await tiles.nth(0).hover(); await playing(0).waitFor(); await until(page, "the picture makes room", async () => await tiles.nth(0).locator(".pic img").evaluate((i) => i.style.opacity) === "0");
  const over = await tiles.nth(0).evaluate((t) => { const a = t.querySelector(".rx-card-preview").getBoundingClientRect(), p = t.querySelector(".pic").getBoundingClientRect(); return [a.x - p.x, a.y - p.y, a.width - p.width, a.height - p.height]; });
  check("the moving preview lies over the picture, and nothing on the page moves", over.every((x) => Math.abs(x) < 1) && await spots() === before, over); await shot(page, "limiteds-hover");
  await page.mouse.move(5, 5); await playing(0).waitFor({ state: "detached" }); check("away: the picture is back", await tiles.nth(0).locator(".pic img").evaluate((i) => i.style.opacity) !== "0");
  await tiles.nth(1).locator("a").first().focus(); await playing(1).waitFor(); check("focus plays it too", true);
  await b.set({ "items.hover": false }); await page.evaluate(() => document.activeElement.blur()); await playing(1).waitFor({ state: "detached" }); const n = models.length; await tiles.nth(2).hover(); await page.waitForTimeout(900); check("switched off: stays still", models.length === n && await playing(2).count() === 0);
});
