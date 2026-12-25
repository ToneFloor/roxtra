// Somebody's profile with the new parts and all neighbours at their defaults: status message, pills (Friends for, Trade, Explore), the four windows, communities, About.
//   node build.mjs --test && RX_OUT=dist-test node test/profile/plus.browser.mjs      (SHOTS=folder: pictures, dark and light)
// Breaks if: something is asked before a press, a stranger's status is read as HTML, the pills or the lines under the bio stand in another order, a second age row shows,
// a public experience is called hidden, or sorting moves Roblox's own tiles in the page.
import { profilePage, profileRoutes, PIXEL, press, run, THEM, until } from "./mocks.mjs";
import { shot } from "./shots.mjs";

const PNG = { contentType: "image/png" }, about = (q) => q.url().endsWith(`/users/${THEM}`);
const communities = [["Bravo", 1], ["Charlie", 2], ["Alpha", 3]].map(([n, id]) => `<div id="collection-carousel-item" style="flex:none;width:152px"><div class="base-tile"><a href="https://www.roblox.com/communities/${id}/x"><span style="display:block;width:152px;height:152px;border-radius:8px;background:#7a869a"></span><div class="base-tile-metadata"><div><span>${n}</span></div></div></a></div></div>`).join("");
const page_ = (light) => profilePage().replace(/(<div class="profile-communities"[^>]*><h2[^>]*>Communities<\/h2>)[\s\S]*?(<\/div><\/div>)\n<script>/, `$1<div style="display:flex;gap:12px;overflow:hidden">${communities}</div>$2\n<script>`)
  .replace(/<h2[^>]*>Communities<\/h2>/, (h2) => `<a href="/communities/elsewhere" style="display:block;position:relative;margin-top:20px">${h2}</a>`) // as Roblox has it on other rows: a press on Sort must not open it
  .replace("</head>", light ? "<style>body{background:#fff!important;color:#202227!important}.radius-circle{background:#e3e5e8!important}</style></head>" : "</head>").replace("dark-theme", light ? "light-theme" : "dark-theme");
const insight = (list) => ({ userInsights: [{ targetUser: String(THEM), profileInsights: list }] });
const routes = (log, over = {}) => { const say = (w, json) => (q) => { log.push(w); return { json: typeof json === "function" ? json(q) : json }; }; return profileRoutes(log, {
  [`https://users.roblox.com/v1/users/${THEM}`]: say("account", { id: THEM, name: "target", description: "I like cats\ns:building <b>stuff</b>", created: "2020-03-01T00:00:00Z" }),
  [`https://trades.roblox.com/v1/users/${THEM}/can-trade-with`]: say("trade", { canTrade: true, status: "CanTrade" }),
  "https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights": say("insights", insight([{ insightCase: 2, friendRequestOriginInsight: { friendRequestOriginSource: 2 } }, { insightCase: 4, friendshipAgeInsight: { friendsSinceDateTime: { seconds: Math.floor(Date.now() / 1000) - 400 * 86_400 } } }])),
  "https://inventory.roblox.com/v1/users/42/items/0/119934643965525/is-owned": say("age", false), "https://inventory.roblox.com/v1/users/42/items/0/121199209890990/is-owned": say("age", true),
  "https://thumbnails.roblox.com/v1/users/avatar-3d*": say("3d", { targetId: THEM, state: "Completed", imageUrl: "https://t1.rbxcdn.com/model" }), "https://t1.rbxcdn.com/model": { obj: "https://t1.rbxcdn.com/cube" }, "https://t1.rbxcdn.com/cube": () => ({ body: CUBE }),
  "https://thumbnails.roblox.com/v1/users/*format=Png*": say("picture", { data: [{ targetId: THEM, state: "Completed", imageUrl: PIXEL }] }),
  [`https://games.roblox.com/v2/users/${THEM}/games*`]: say("games", { data: [{ id: 9001, name: "Tower Climb" }, { id: 9002, name: "Obby" }], nextPageCursor: null }),
  "https://apis.roblox.com/game-passes/v1/universes/9001/*": say("passes", { gamePasses: [{ id: 5, displayName: "VIP <i>x</i>", price: 1200, isForSale: true, displayIconImageAssetId: 77 }, { id: 6, name: "Tip", price: 5, isForSale: true }, { id: 7, name: "Gone", price: 9, isForSale: false }] }),
  "https://apis.roblox.com/game-passes/v1/universes/9002/*": { gamePasses: [] },
  [`https://inventory.roblox.com/v1/users/${THEM}/places/inventory*`]: say("places", { data: [{ universeId: 9001, placeId: 1, name: "Tower Climb" }, { universeId: 200, placeId: 2000, name: "Secret Place" }], nextPageCursor: null }),
  "https://catalog.roblox.com/v1/favorites/users/*": { data: Array.from({ length: 30 }, (_, i) => ({ id: 700 + i, name: `Liked thing ${i}`, price: 50 + i, creatorName: "Maker", itemCreatedUtc: "2024-05-01T00:00:00Z" })), nextPageCursor: null },
  ...over }); };
const CUBE = `${[..."01"].flatMap((x) => [..."01"].flatMap((y) => [..."01"].map((z) => `v ${x} ${y} ${z}`))).join("\n")}\ng Player1\n${["1 2 4 3", "5 7 8 6", "1 5 6 2", "3 4 8 7", "1 3 7 5", "2 6 8 4"].map((f) => { const [a, b, c, d] = f.split(" "); return `f ${a} ${b} ${c}\nf ${a} ${c} ${d}`; }).join("\n")}\n`;
const LAZY = ["3d", "picture", "passes", "places", "age"];

await run("plus", { "profile.usernameColor": true }, async (b, check, part) => {
  for (const light of [false, true]) await part(light ? "light" : "dark", async () => {
    const log = [], page = await b.page(`/users/${THEM}/profile`, page_(light), routes(log)), name = light ? "light" : "dark";
    const header = page.locator(".user-profile-header"), pills = header.locator(".rx-stat:not(.rx-sl)");
    await page.locator("[data-rx=bubble] p").waitFor(); await page.locator("[data-rx=trade]").waitFor(); await page.locator("[data-rx=explore]").waitFor(); await page.locator(".rx-social a").first().waitFor();
    await until(page, "three pills", async () => await pills.count() === 3);
    const left = await pills.evaluateAll((es) => es.map((e) => [e.getBoundingClientRect().left, e.dataset.rx]).sort((x, y) => x[0] - y[0]).map((x) => x[1]));
    check(`${name}: pills in one order, whichever came first`, left.join() === "friends,trade,explore", left);
    check(`${name}: the status is plain text and no button`, await page.locator("[data-rx=bubble] p").innerText() === "building <b>stuff</b>" && await page.locator("[data-rx=bubble] :is(b,button)").count() === 0);
    const y = await page.evaluate(() => [".more-btn", "[data-rx=bubble]", ".rx-social"].map((s) => document.querySelector(s).getBoundingClientRect().top));
    check(`${name}: bio, status, social links, from top to bottom`, y[0] < y[1] && y[1] < y[2], y);
    check(`${name}: nothing asked before a press`, !log.some((l) => LAZY.includes(l)), log);
    check(`${name}: Trade is a plain link to Roblox`, await page.locator("[data-rx=trade]").getAttribute("href") === `/users/${THEM}/trade`);
    check(`${name}: ring and chat colour`, await page.evaluate(() => getComputedStyle(document.querySelector(".avatar-card-fullbody")).outlineStyle === "solid" && !!document.querySelector(".stylistic-alts-username").style.color));
    await page.waitForTimeout(500); await shot(page, `profile-${name}`);
    await b.set({ "streamer.preset": "streaming" }); const blurred = () => pills.evaluateAll((es) => es.filter((e) => getComputedStyle(e).filter !== "none").map((e) => e.dataset.rx).join());
    await until(page, "streamer mode", async () => await blurred() !== ""); check(`${name}: streamer mode hides how long we are friends, not the buttons`, await blurred() === "friends", await blurred()); await shot(page, `profile-streamer-${name}`);
    await b.set({ "streamer.preset": "off" }); await until(page, "streamer mode off", async () => await blurred() === "");

    // one button, one menu
    await press(page.locator("[data-rx=explore]"));
    const items = page.locator("[role=menuitem]"); await items.nth(3).waitFor();
    check(`${name}: Explore: the windows, a line, then Rolimons and the ID`, (await items.allInnerTexts()).map((t) => t.trim()).join() === "3D avatar,Save avatar picture,Passes for sale,Hidden games,Inventory,Favorites,Rolimons,Copy ID", await items.allInnerTexts());
    await page.waitForTimeout(400); await shot(page, `explore-${name}`);
    const open = async (label) => { if (!await items.count()) await press(page.locator("[data-rx=explore]")); await press(items.filter({ hasText: label })); }, dialog = page.getByRole("dialog"), close = async () => { await page.keyboard.press("Escape"); await until(page, "window gone", async () => !await dialog.count()); };
    await open("Passes");
    await until(page, "two passes", async () => await dialog.locator(".x-row").count() === 2 && /on sale/.test(await dialog.locator("[role=status]").innerText()));
    const rows = async () => (await dialog.locator(".x-row").evaluateAll((es) => es.map((e) => [e.closest("[aria-posinset]")?.getAttribute("aria-posinset") ?? "", e.querySelector("b").textContent, e.href]))).sort((p, q) => p[0] - q[0]).map((r) => r.slice(1));
    check(`${name}: passes on sale, cheapest first, on Roblox's own page`, JSON.stringify(await rows()) === JSON.stringify([["Tip", "https://www.roblox.com/game-pass/6/-"], ["VIP <i>x</i>", "https://www.roblox.com/game-pass/5/-"]]), await rows());
    await page.waitForTimeout(500); await shot(page, `passes-${name}`); await close();
    await open("Hidden"); await dialog.locator(".x-row").first().waitFor();
    check(`${name}: only what the profile does not list`, (await rows()).map((r) => r[0]).join() === "Secret Place", await rows());
    await page.waitForTimeout(500); await shot(page, `hidden-${name}`); await close();
    await open("Save avatar"); const save = dialog.getByRole("button", { name: "Save picture" });
    await until(page, "the picture can be saved", () => save.isEnabled());
    await page.waitForTimeout(400); await shot(page, `picture-${name}`);
    const file = page.waitForEvent("download"); await press(save);
    check(`${name}: saved under the name Roblox gives`, (await file).suggestedFilename() === `user${THEM} avatar (full).png`, (await file).suggestedFilename()); await close();
    await open("3D avatar"); await until(page, "a model or a plain sentence", async () => await dialog.locator("canvas").count() || /\w/.test(await dialog.locator(".x-3d").innerText({ timeout: 500 }).catch(() => "")));
    await page.waitForTimeout(600);
    const three = await dialog.locator(".x-3d").evaluate((box) => { // sizes from the outside in: says which layer is empty
      const size = (e) => e && `${e.tagName}.${e.className} ${e.clientWidth}x${e.clientHeight} ${["display", "position", "width", "float", "opacity"].map((k) => getComputedStyle(e)[k])}`, host = box.firstElementChild, view = host?.shadowRoot?.querySelector(".rx-v3d"), c = view?.querySelector("canvas");
      return { w: c?.clientWidth ?? 0, h: c?.clientHeight ?? 0, frames: Number(c?.dataset.frames ?? 0), tris: c?.dataset.tris, dist: c?.dataset.dist, layers: [box, host, view, c, view?.querySelector(".rx-3d-bar")].map(size), text: view?.textContent ?? box.textContent };
    });
    check(`${name}: 3D avatar is drawn`, three.w > 300 && three.h > 300 && three.frames > 0, three); await shot(page, `3d-${name}`); await close();

    // communities: with the role lines of the neighbour in the tiles
    await page.locator(".profile-communities").scrollIntoViewIfNeeded();
    const sort = page.locator("[data-rx=group-sort] button[aria-haspopup]"), tiles = page.locator(".profile-communities #collection-carousel-item"); await sort.waitFor();
    const seen = () => tiles.evaluateAll((es) => es.map((e) => [e.getBoundingClientRect().left, e.querySelector("span:not([style])").textContent]).sort((p, q) => p[0] - q[0]).map((e) => e[1]).join()), dom = () => tiles.evaluateAll((es) => es.map((e) => e.querySelector("span:not([style])").textContent).join());
    const says = async (order, names) => (await sort.innerText()).trim() === order && await seen() === names;
    // the second round is another visit: the order picked in the first one is still on
    await until(page, "the button shows the order that is on", () => light ? says("Name: A to Z", "Alpha,Bravo,Charlie") : says("Roblox order", "Bravo,Charlie,Alpha"));
    await press(sort); await press(page.getByRole("menuitemcheckbox", { name: light ? "Name: Z to A" : "Name: A to Z" }));
    await until(page, "sorted", () => light ? says("Name: Z to A", "Charlie,Bravo,Alpha") : says("Name: A to Z", "Alpha,Bravo,Charlie"));
    check(`${name}: Roblox's tiles did not move in the page`, await dom() === "Bravo,Charlie,Alpha");
    const spot = await page.evaluate(() => { const h = document.querySelector(".profile-communities h2").getBoundingClientRect(), s = document.querySelector("[data-rx=group-sort]").getBoundingClientRect(); return [h.top, h.bottom, s.top + s.height / 2]; });
    check(`${name}: Sort stands on the heading's line`, spot[2] >= spot[0] && spot[2] <= spot[1], spot);
    await page.waitForTimeout(500); await shot(page, `communities-${name}`);

    // About: one age row, and where you met
    await page.locator(".more-btn").scrollIntoViewIfNeeded(); await page.locator(".more-btn").click();
    const row = (k) => page.locator(`#rx-about [data-rx="${k}"]:visible`); await row("origin").waitFor(); await row("age").waitFor();
    check(`${name}: where you became friends`, (await row("origin").innerText()).includes("Friended from a game"));
    check(`${name}: one age row, from the reward item`, await row("age").count() === 1 && (await row("age").innerText()).includes("Age checked by Roblox"), await row("age").innerText());
    await page.waitForTimeout(400); await shot(page, `about-${name}`);
  });

  await part("a friend's age band", async () => {
    const log = [], page = await b.page(`/users/${THEM}/profile`, page_(false), routes(log, { "https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights": insight([{ insightCase: 5, userAgeVerifiedInsight: { verifiedAgeBandLabel: "18+" } }]) }));
    await page.locator(".more-btn").hover(); await page.locator(".more-btn").click(); const age = page.locator('#rx-about [data-rx="age"]:visible'); await age.waitFor();
    check("with the band there is no second age line and no question for it", (await age.innerText()).includes("18+") && !log.includes("age"), await age.innerText());
    await b.set({ "profileExtras.extras": false }); await until(page, "without the band the check speaks", async () => (await age.innerText().catch(() => "")).includes("Age checked"));
    await b.set({ "profileExtras.extras": true });
  });

  await part("Roblox's own 3D avatar in the header", async () => {
    const page = await b.page(`/users/${THEM}/profile`, page_(false).replace(`<div class="user-profile-header"`, `<div id="banner"><canvas></canvas></div><div class="user-profile-header"`), routes([])), pill = page.locator("[data-rx=explore]"), items = page.locator("[role=menuitem]");
    const has = async () => { await press(pill); await items.first().waitFor(); const t = (await items.allInnerTexts()).join(); await page.keyboard.press("Escape"); await items.first().waitFor({ state: "detached" }); return t.includes("3D avatar"); };
    check("Roblox shows the model: no second one in Explore", !await has());
    await page.evaluate(() => document.querySelector("#banner canvas").remove()); await page.waitForTimeout(200); check("its picture instead: ours is back", await has());
    await b.set({ "profile.avatarDownload": false, "profile.passes": false, "profile.hiddenGames": false, "profile.links": false }); await until(page, "3D alone", async () => await pill.innerText() === "3D avatar");
    await page.evaluate(() => document.querySelector("#banner").append(document.createElement("canvas"))); await pill.waitFor({ state: "hidden" }); check("3D is all there is: no button beside Roblox's model", true);
    await b.set({ "profile.avatarDownload": true, "profile.passes": true, "profile.hiddenGames": true, "profile.links": true }); await page.close();
  });

  await part("nobody sells a pass", async () => {
    let go; const held = new Promise((ok) => { go = ok; }), games = Array.from({ length: 50 }, (_, i) => ({ id: 9100 + i, name: `Game ${i}` }));
    const page = await b.page(`/users/${THEM}/profile`, page_(false), routes([], { [`https://games.roblox.com/v2/users/${THEM}/games*`]: { data: games, nextPageCursor: "p2" },
      "https://apis.roblox.com/game-passes/v1/universes/*": async (q) => { const n = Number(/universes\/(\d+)/.exec(q.url())[1]) - 9100; if (n >= 12) await held; return n === 49 ? { status: 400, json: {} } : { json: { gamePasses: [] } }; } }));
    await press(page.locator("[data-rx=explore]")); await press(page.locator("[role=menuitem]").filter({ hasText: "Passes" }));
    const win = page.getByRole("dialog"), sort = win.getByRole("button", { name: /Price/ });
    await until(page, "the count of the games it looked in", async () => await win.locator("[role=status]").innerText().catch(() => "") === "Looked in 12 of 50 games");
    check("while it looks: a count, and the order can be picked", await sort.count() === 1); await shot(page, "passes-looking"); go();
    await win.getByText("No passes for sale", { exact: true }).waitFor(); await page.waitForTimeout(500);
    const words = await win.innerText(); check("no pass anywhere: it says where it looked, and there is nothing to sort", words.includes("Looked in the first 50 public games. There may be more. Roblox did not answer for 1 game.") && await sort.count() === 0, words);
    await shot(page, "passes-none"); await page.close();
  });

  await part("some off", async () => {
    await b.set({ "profile.avatar3d": false, "profile.passes": false, "profile.hiddenGames": false, "profile.links": false, "profile.status": false, "profile.sendTrade": false });
    const log = [], page = await b.page(`/users/${THEM}/profile`, page_(false), routes(log));
    await page.locator("[data-rx=explore]").waitFor(); await page.waitForTimeout(1500);
    check("one tool on: the button is that tool", await page.locator("[data-rx=explore]").innerText() === "Save avatar picture");
    check("off: not there and not asked", !log.includes("trade") && !log.includes("account") && await page.locator("[data-rx=bubble],[data-rx=trade]").count() === 0, log);
    await b.set({ "profile.avatarDownload": false }); await until(page, "all off: gone", async () => await page.locator("[data-rx=explore]").count() === 0);
    await b.set({ "profile.links": true }); const pill = page.locator("[data-rx=explore]"), menu = page.locator("[role=menuitem]"); await pill.waitFor(); check("links alone: the button is Explore", await pill.innerText() === "Explore");
    await b.ctx.grantPermissions(["clipboard-read", "clipboard-write"]); const pick = async (label) => { await press(pill); await press(menu.filter({ hasText: label })); };
    await pick("Copy ID"); await page.getByText("Copied").waitFor(); check("the ID is on the clipboard", await page.evaluate(() => navigator.clipboard.readText()) === String(THEM));
    await b.ctx.route("https://www.rolimons.com/**", (r) => r.fulfill({ body: "ok" })); const tab = b.ctx.waitForEvent("page"); await pick("Rolimons"); check("Rolimons opens in a new tab", (await tab).url() === `https://www.rolimons.com/player/${THEM}`, (await tab).url()); await (await tab).close();
    // Inventory and Favorites are windows on the profile, also with the panel of the inventory pages off
    await b.set({ "inventory.panel": false }); const win = page.getByRole("dialog"), tabs = b.ctx.pages().length;
    for (const [label, ask] of [["Inventory", "Owned <b>1</b>"], ["Favorites", "Liked thing"]]) {
      await until(page, "menu gone", async () => await menu.count() === 0); await pick(label); await win.getByRole("heading", { name: label, exact: true }).waitFor(); const card = win.locator(".card a").filter({ hasText: ask }).first(); await card.waitFor();
      const size = await win.locator(".k-wn").boundingBox(); check(`${label} opens a wide window and the profile stays`, page.url().endsWith(`/users/${THEM}/profile`) && b.ctx.pages().length === tabs && size.width > 1000, [page.url(), size]); await page.waitForTimeout(500); await shot(page, `window-${label.toLowerCase()}`);
      check(`${label}: every link opens a new tab`, await win.locator("a[href]").evaluateAll((l) => l.length > 0 && l.every((a) => a.target === "_blank"))); await page.keyboard.press("Escape"); await until(page, "window gone", async () => !await win.count());
    }
    await page.locator("#rx-pinv").getByRole("button", { name: "See all" }).click(); await win.getByRole("heading", { name: "Inventory", exact: true }).waitFor(); check("See all opens the same window", page.url().endsWith(`/users/${THEM}/profile`)); await page.keyboard.press("Escape");
  });
});
