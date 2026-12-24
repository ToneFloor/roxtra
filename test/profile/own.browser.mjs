// Your own profile, Home and your friends list: editing the status, your playtime, a friend's status on Home with the hover card on and off, where you became friends.
//   node build.mjs --test && RX_OUT=dist-test node test/profile/own.browser.mjs
// Breaks if: the status can be edited while that is off, a "no" writes, another line of the About text changes, a double click opens two windows, your old status is back after a look at a
// friend's profile, two boxes show on Home at once, or the playtime shows on somebody else's profile.
import { homePage, homeRoutes } from "../home-friends/mocks.mjs";
import { ME, profilePage, profileRoutes, press, put, run, THEM, until } from "./mocks.mjs";
import { shot } from "./shots.mjs";

const day = (back) => { const d = new Date(Date.now() - back * 86_400_000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const months = {}; for (let i = 0; i < 150; i += 1 + (i % 3)) (months[`rx.pt.m.${day(i).slice(0, 7)}@${ME}`] ??= {})[day(i)] = { 9001: 20 + (i * 37) % 200, 9002: 5, 0: 3 };
const theme = (html, light) => light ? html.replace("dark-theme", "light-theme").replace("</head>", "<style>body{background:#fff!important;color:#202227!important}.radius-circle{background:#e3e5e8!important}</style></head>") : html;

await run("own", {}, async (b, check, part) => {
  await put(b, months);
  let text = "I like cats\ns:old one\nbye"; const wrote = [];
  const own = (log = []) => profileRoutes(log, {
    [`https://users.roblox.com/v1/users/${ME}`]: () => ({ json: { id: ME, name: "me", description: text } }),
    "https://users.roblox.com/v1/description": (q) => { if (q.method() === "POST") { text = JSON.parse(q.postData()).description; wrote.push(text); return { json: {} }; } return { json: { description: text } }; },
  });
  for (const light of [false, true]) await part(`playtime ${light ? "light" : "dark"}`, async () => {
    const page = await b.page(`/users/${ME}/profile`, theme(profilePage(), light), own()), card = page.locator("#rx-playtime"); await card.waitFor();
    await card.scrollIntoViewIfNeeded(); await until(page, "the games have names", async () => /Tower Climb/.test(await card.locator(".p-games").innerText()));
    check("half a year of days, without play Roblox gave no game for", await card.locator(".p-days i").count() === 26 * 7 && await card.locator(".p-games li").count() === 2);
    check("the status is no button while editing is off", await page.locator("[data-rx=bubble] p").innerText() === "old one" && await page.locator("[data-rx=bubble] button").count() === 0);
    check("no Trade on your own profile", await page.locator("[data-rx=trade]").count() === 0);
    const today = await card.evaluate((e) => { const host = e.style.width; e.style.width = "300px"; const box = e.shadowRoot.querySelector(".p-days"), last = [...box.querySelectorAll("i:not([data-l=none])")].at(-1).getBoundingClientRect(), b = box.getBoundingClientRect(); e.style.width = host; return [last.right - b.right, b.width]; });
    check("narrow: today is still in sight", today[0] < 1 && today[1] <= 300, today);
    await card.evaluate((e) => e.scrollIntoView({ block: "end" })); await page.waitForTimeout(600); await shot(page, `playtime-${light ? "light" : "dark"}`);
  });
  await part("not on somebody else's", async () => { const page = await b.page(`/users/${THEM}/profile`, profilePage(), profileRoutes()); await page.locator("[data-rx=explore]").waitFor(); await page.waitForTimeout(800); check("no playtime there", await page.locator("#rx-playtime").count() === 0); });

  await b.set({ "profile.statusEdit": true });
  for (const light of [false, true]) await part(`edit ${light ? "light" : "dark"}`, async () => {
    text = "I like cats\ns:old one\nbye"; wrote.length = 0;
    const page = await b.page(`/users/${ME}/profile`, theme(profilePage(), light), own()), bubble = page.locator("[data-rx=bubble] button"); await bubble.waitFor(); await page.waitForTimeout(400); await bubble.dblclick();
    const field = page.getByLabel("Status", { exact: true }), save = page.getByRole("button", { name: "Save" }).first(); await field.waitFor();
    await until(page, "the field has what is there now", async () => await field.inputValue() === "old one"); check("a double click opens one window", await page.getByRole("dialog").count() === 1);
    await field.fill("gone fishing"); await page.waitForTimeout(400); await shot(page, `status-edit-${light ? "light" : "dark"}`);
    await press(save); const ask = page.getByRole("dialog").filter({ hasText: "whole new About text" }).or(page.getByRole("alertdialog")).last(); await ask.waitFor();
    check("the question shows the whole new text", (await ask.innerText()).includes("I like cats\ns:gone fishing\nbye"), await ask.innerText());
    await page.waitForTimeout(700); await shot(page, `status-confirm-${light ? "light" : "dark"}`);
    await press(ask.getByRole("button", { name: "Cancel" })); await page.waitForTimeout(300); check("Cancel writes nothing", wrote.length === 0, wrote);
    await press(save); await ask.waitFor(); await press(ask.getByRole("button", { name: "Save" }));
    await until(page, "the bubble has the new status", async () => await bubble.innerText() === "gone fishing");
    check("one write, the other lines as they were", wrote.length === 1 && wrote[0] === "I like cats\ns:gone fishing\nbye", wrote);
    const go = (id) => page.evaluate((to) => history.pushState({}, "", `/users/${to}/profile`), id); await go(THEM); await until(page, "a friend's profile", async () => await bubble.count() === 0);
    await go(ME); await bubble.waitFor(); check("back on your own: the status you saved", await bubble.innerText() === "gone fishing", await bubble.innerText());
  });

  await part("Home", async () => {
    const log = [], routes = () => homeRoutes(log, { "https://users.roblox.com/v1/users/101": (q) => { log.push("about"); return { json: { id: 101, name: "zed", description: "s:hi <b>there</b>", created: "2020-01-01T00:00:00Z", isBanned: false } }; }, "https://avatar.roblox.com/*": { playerAvatarType: "R15", assets: [], scales: {}, bodyColor3s: {}, emotes: [] } });
    let page = await b.page("/home", homePage(), routes()), link = page.locator('.friends-carousel-tile a[href*="/users/101/"]').first(); await link.waitFor(); await page.waitForTimeout(1500);
    await link.hover(); const card = page.locator("#rx-peek:popover-open"); await card.waitFor(); await card.getByText("hi <b>there</b>").waitFor();
    check("hover card on: the status is in the card and nowhere else", await page.locator(".rx-say").count() === 0);
    await page.waitForTimeout(400); await shot(page, "home-card"); await page.close();
    await b.set({ "peek.enabled": false }); page = await b.page("/home", homePage(), routes()); link = page.locator('.friends-carousel-tile a[href*="/users/101/"]').first(); await link.waitFor(); await page.waitForTimeout(1500);
    await link.hover(); await page.locator(".rx-say").waitFor(); check("hover card off: a bubble above the tile", await page.locator(".rx-say").innerText() === "hi <b>there</b>" && await page.locator("#rx-peek").count() === 0);
    await page.waitForTimeout(400); await shot(page, "home-bubble"); await page.mouse.move(5, 880); await until(page, "it goes with the mouse", async () => await page.locator(".rx-say").count() === 0);
    await b.set({ "peek.enabled": true });
  });

  await part("friends list", async () => {
    const li = (id) => `<li id="${id}" class="list-item avatar-card" style="width:300px;display:inline-block;padding:12px"><div class="avatar-card-container"><div class="avatar avatar-card-fullbody" style="width:60px;height:60px;background:#7a869a;border-radius:50%"><a class="avatar-card-link" href="https://www.roblox.com/users/${id}/profile"></a></div><div class="avatar-card-caption"><a class="text-overflow avatar-name" href="https://www.roblox.com/users/${id}/profile">Friend ${id}</a><div class="avatar-card-label">Offline</div></div></div></li>`, asked = [];
    const html = `<!doctype html><html><head><title>Friends</title><meta name="user-data" data-userid="${ME}" data-name="me"></head><body class="rbx-body dark-theme" style="background:#121215;color:#d5d7dd;font:14px/20px Arial"><div id="content"><h1>My Friends</h1><div class="friends-content section"><ul class="hlist avatar-cards">${li(101)}${li(102)}</ul></div></div></body></html>`;
    const page = await b.page("/users/friends", html, homeRoutes([], { "https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights": (q) => { const m = JSON.parse(q.postData()); asked.push(m.rankingStrategy); return { json: { userInsights: m.userIds.map((id) => ({ targetUser: id, profileInsights: id === "101" ? [{ insightCase: 2, friendRequestOriginInsight: { friendRequestOriginSource: "QrCode" } }] : [] })) } }; } }));
    const lines = page.locator(".rx-origin"); await page.locator("#\\31 01 .rx-origin", { hasText: "Friended" }).waitFor();
    check("under the card Roblox names one for, and only there", await lines.allInnerTexts().then((t) => t.filter(Boolean).join()) === "Friended from a QR code", asked);
    check("the other card keeps the same place free", await lines.evaluateAll((es) => es.map((e) => e.offsetHeight).join()) === "16,16");
    check("two friends, one question for each list", asked.filter((k) => k === "profile_info_boost").length === 1, asked);
    await page.waitForTimeout(600); await shot(page, "friends"); await page.evaluate(() => { location.hash = "#!/friend-requests"; });
  });
});
