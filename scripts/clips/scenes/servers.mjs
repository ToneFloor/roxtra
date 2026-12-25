// Clips for servers, joining and private servers. What a scene can do: ../studio.mjs. Every server, link, ping and city in here is made up.
import fs from "node:fs";
import path from "node:path";
import { EVERYBODY, FRIENDS, HOME, ME, OTHERS, person } from "../people.mjs";
import { gamePage } from "./game.mjs";

const PLACE = 6516141723, UNIVERSE = 2440500124, page = `/games/${PLACE}/DOORS`, tab = `${page}#!/game-instances`;
const id = (n) => `${(0x5c1e7a90 + n * 0x1b3d47).toString(16)}-7d2e-4b6a-9c41-${(0x3fa8c05d1200 + n * 0x9e3779).toString(16)}`;
const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString();

// ── public servers: players, ping, fps. Player pictures are our own people's ──
const MAX = 50, SERVERS = [[3, 48, 60], [6, 412, 24], [9, 71, 60], [14, 156, 51], [18, 39, 60], [22, 238, 41], [27, 64, 60], [31, 93, 58], [36, 57, 60], [40, 181, 47], [44, 82, 60], [47, 118, 59]]
  .map(([playing, ping, fps], n) => ({ id: id(n), maxPlayers: MAX, playing, ping, fps, playerTokens: Array.from({ length: Math.min(5, playing) }, (_, i) => `clip-${(n * 5 + i * 3 + (i > 2)) % EVERYBODY.length}-${n}`), players: [] }));
const inside = (n, ...who) => ({ ...SERVERS[n], players: who.map((p) => ({ id: p.id, name: p.name, displayName: p.display, playerToken: `clip-${EVERYBODY.indexOf(p)}-f` })) });

// ── private servers: Milo's and his friends' ──
const [JUNO, PIXEL, NOVA, THEO] = FRIENDS;
const PRIVATE = [[7101, "Milo's Midnight Run", ME, 3], [7102, "Juno's Hotel", JUNO, 5], [7103, "Speedrun practice", THEO, 1]];
const row = ([vipServerId, name, p, playing]) => ({ vipServerId, name, playing, maxPlayers: 12, playerTokens: [], players: [], accessCode: `clip-code-${vipServerId}`, owner: { id: p.id, name: p.name, displayName: p.display, hasVerifiedBadge: false } });
const details = (more = {}) => ({ id: 7101, name: PRIVATE[0][1], active: true, link: "https://www.roblox.com/share?code=c11b5c0de0000000&type=Server", joinCode: "c11b5c0de0000000", game: { id: UNIVERSE, name: "DOORS", rootPlace: { id: PLACE, name: "DOORS" } },
  subscription: { active: true, expired: false, expirationDate: day(21), price: 100, canRenew: true, hasInsufficientFunds: false, hasRecurringProfile: true, hasPriceChanged: false }, permissions: { clanAllowed: false, enemyClanId: null, friendsAllowed: true, users: [NOVA, ...OTHERS.slice(0, 2)].map((p) => ({ id: p.id, name: p.name, displayName: p.display })) }, ...more });

const CITY = ["102", "5", "32", "21", "48", "120", "115", "33", "116", "22", "4", "45"]; // third number of a made-up address: features/servers/game/regionTable.ts
const answers = {
  "https://games.roblox.com/v*/games/*/servers/Public*": ({ url }) => ({ previousPageCursor: null, nextPageCursor: null, data: new URL(url).searchParams.get("sortOrder") === "Desc" ? SERVERS.toReversed() : SERVERS }),
  "https://games.roblox.com/v1/games/*/servers/Friend*": { previousPageCursor: null, nextPageCursor: null, data: [inside(2, PIXEL, NOVA), inside(8, THEO)] },
  "https://games.roblox.com/v1/games/*/private-servers*": { previousPageCursor: null, nextPageCursor: null, gameJoinRestricted: false, data: PRIVATE.map(row) },
  "https://games.roblox.com/v1/vip-servers/*": details(),
  "https://thumbnails.roblox.com/v1/batch": ({ body }) => { const list = JSON.parse(body); const who = (q) => q.token ? EVERYBODY[Number(q.token.split("-")[1])] : person(q.targetId); return list.some((q) => q.token) ? { data: list.map((q) => ({ requestId: q.requestId, targetId: q.targetId ?? 0, state: who(q) ? "Completed" : "Blocked", imageUrl: who(q) ? `https://tr.rbxcdn.com/clips/${who(q).look}-head.png` : null, version: "TN3" })) } : undefined; },
  "https://apis.roblox.com/private-servers-api/Universe-Private-Server-Settings*": { universeId: UNIVERSE, rootPlaceId: PLACE, privateServerData: { isAvailable: true, price: 100, privateServerProductId: 1, privateServerLimit: 100, discounts: [] } },
  "https://apis.roblox.com/asset-permissions-api/v1/assets/check-permissions": { results: [{ value: { status: "NoPermission" } }] },
  "https://apis.roblox.com/player-hosted-events/*": {},
  "https://voice.roblox.com/v1/settings/verify/*": { showAgeVerificationOverlay: false, showVoiceOptInOverlay: false, showVoiceInExperienceUpsell: false },
  "https://gamejoin.roblox.com/v1/join-game-instance*": ({ body }) => ({ status: 2, message: null, joinScript: { DataCenterId: 0, MachineAddress: `128.116.${CITY[Math.max(0, SERVERS.findIndex((x) => x.id === JSON.parse(body).gameId))]}.7` } }),
  "https://auth.roblox.com/*": () => new Promise(() => {}), // no login ticket, ever: without one nothing can start Roblox before a clip is over
  ...gamePage,
};
/** A press on Join shows the notice; the link to the Roblox app that follows is stopped. */
const noApp = (s) => s.page.evaluate(() => addEventListener("click", (e) => { if (/^roblox/i.test(e.target?.closest?.("a")?.getAttribute("href") ?? "")) e.preventDefault(); }, true));
const css = "#chat-container{display:none!important}html{scroll-behavior:auto!important}", game = { page, answers, css }, BASE = { "servers.psQuick": false, "servers.psRegen": false, "servers.region": false, "servers.regionAuto": true }, RECENT = `roxtra.servers.recent@${ME.id}`, servers = { page: tab, answers, css, store: { [RECENT]: {} }, settings: BASE };
const cards = "#rx-list > li", card = (n) => `${cards}:nth-child(${n})`;
/** The server list at the top of the window, with its pictures. `y`: page pixels above it. */
const top = async (s, sel = "#rx-servers", y = 64) => { await s.page.locator(sel).first().waitFor({ state: "attached", timeout: 15_000 }); await s.page.locator(sel).first().evaluate((e, up) => scrollBy(0, e.getBoundingClientRect().top - up), y); };
const list = async (s) => { await s.page.locator(cards).first().waitFor({ timeout: 15_000 }); await s.wait(2500); await top(s); await s.wait(1200); };
/** The first `n` cards and what stands above them. */
const show = (n) => async (s) => { await list(s); const a = await s.page.locator(card(1)).boundingBox(), b = await s.page.locator(card(n)).boundingBox(); await s.frame({ x: a.x, y: a.y, width: b.x + b.width - a.x, height: a.height }, { pad: 14 }); };
const openPrivate = async (s) => { await list(s); await s.page.click("#rx-priv-btn"); await s.page.locator("#rx-private > li").first().waitFor(); await s.wait(1500); await top(s, "#rx-private", 150); await s.wait(500); };
/** The pointer again on top: a menu or window that has just opened covers it. */
const raise = (s) => s.page.evaluate(() => window.__clip.raise());
const mine = '[data-pid="7101"]';
const flip = (a = 1100, b = 1700) => async (s) => { await s.wait(a); await s.on(); await s.wait(b); };

// No copy of Roblox's configure page is kept: the summary stands in Roblox's own frame, above a plain stand-in for the form. Only the summary is what the clip is about.
const FORM = `<div class="page-content" style="max-width:970px;margin:0 auto"><h1>Configure Private Server</h1><div class="section-content" style="padding:20px;margin-top:12px"><p class="text-label">Server Name</p><input class="form-control input-field" style="max-width:420px" value="Milo's Midnight Run"><p class="text-label" style="margin-top:18px">Active</p><p>On</p></div></div>`;
const configure = async (s) => {
  const html = fs.readFileSync(path.join(HOME, "pages", "account.html"), "utf8").replace(/(<div class="content" id="content">)[\s\S]*?(<\/main>)/, `$1${FORM}</div>$2`);
  await s.page.route("https://www.roblox.com/private-server/configure/*", (r) => r.fulfill({ contentType: "text/html; charset=utf-8", body: html }));
  await s.page.goto("https://www.roblox.com/private-server/configure/7101", { timeout: 40_000 }); await s.page.addStyleTag({ content: css });
  await s.page.locator("#rx-ps h2").waitFor({ timeout: 15_000 }); await s.wait(2500);
};
const PLACES = { DOORS: [PLACE, UNIVERSE], Jailbreak: [606849621, 245662005], "Tower of Hell": [1962086868, 703124385], "Work at a Pizza Place": [192800, 47545], "Natural Disaster Survival": [189707, 65241] };
const MINE = [[7101, "Milo's Midnight Run", "DOORS", true, 100], [7110, "Heist crew", "Jailbreak", true, 100], [7111, "Tower race night", "Tower of Hell", true, 25], [7112, "Old build server", "Work at a Pizza Place", false, 50], [7113, "Family trip", "Natural Disaster Survival", true, 10]]
  .map(([privateServerId, name, universeName, active, priceInRobux]) => ({ privateServerId, name, universeId: PLACES[universeName][1], placeId: PLACES[universeName][0], universeName, active, priceInRobux, ownerId: ME.id, ownerName: ME.name, expirationDate: day(21), willRenew: true }));
const kind = (displayName, ...items) => ({ name: displayName.replaceAll(" ", ""), displayName, categoryType: displayName.replaceAll(" ", ""), items: items.map((x) => ({ name: x.replaceAll(" ", ""), displayName: x, filter: null, id: 0, type: displayName.replaceAll(" ", ""), categoryType: displayName.replaceAll(" ", "") })) });
/** Roblox's own list on that tab of the inventory. */
const INVENTORY = {
  "https://inventory.roblox.com/v1/users/*/categories": { categories: [kind("Places", "My Places"), kind("Private Servers", "My Private Servers", "Other Private Servers"), kind("Badges", "Badges")] },
  "https://apis.roblox.com/private-servers-api-v2/v2/users/*/private-servers*": { nextPageToken: "", privateServers: MINE.map((x) => ({ privateServerId: x.privateServerId, serverName: x.name, rootPlaceId: x.placeId, universeId: x.universeId, universeName: x.universeName, ownerUserId: ME.id, ownerUsername: ME.name, renewalPrice: { priceInRobux: x.priceInRobux, discounts: [] }, status: x.active ? "Active" : "Expired", hasPurchaseSchedule: x.active, joinEnabled: x.active, expirationTime: day(21) })) },
};
/** Roblox draws the "..." menu only for people who manage a game, and the kept page is not one of those: put in as the feature expects it. */
const DOTS = `<div id="game-context-menu"><button type="button" style="all:unset;cursor:pointer;font:700 22px/24px 'Builder Sans';padding:0 8px;color:#fff">···</button><ul class="dropdown-menu" role="menu" hidden style="position:absolute;left:auto;right:0;top:30px;min-width:210px;display:none"><li><a id="rbx-configure-game" style="display:block">Configure this Experience</a></li></ul></div>`;

export default {
  // the menu on Play
  "servers.quick": { ...game, async before(s) { await s.page.locator("#rx-quick-chev").waitFor(); await s.wait(3000); await s.frame({ x: 1010, y: 270, width: 340, height: 330 }, { wide: 600, pad: 10 }); },
    async play(s) { await s.wait(800); await s.on(); await s.wait(700); await s.click("#rx-quick-chev", 600); await s.page.locator("#rx-q-random").waitFor(); await raise(s); await s.wait(400); await s.move("#rx-q-random", 350); await s.move("#rx-q-empty", 700); } },
  "servers.randomButton": { ...game, spot: "#game-details-play-button-container", async before(s) { await s.page.locator("#rx-quick-rand").waitFor(); await s.wait(3000); await s.frame("#game-details-play-button-container", { wide: 560 }); }, async play(s) { await s.wait(900); await s.on(); await s.wait(500); await s.move("#rx-quick-rand", 600); } },
  "games.joinInfo": { ...servers, async before(s) { await noApp(s); await list(s); await s.frame({ x: 210, y: 400, width: 800, height: 500 }, { pad: 0, wide: 800 }); }, async play(s) { await s.wait(400); await s.click(`${card(6)} .rx-join`, 500); await s.page.locator("#rx-launch").waitFor(); await s.wait(1100); await s.on(); await s.click(`${card(7)} .rx-join`, 450); await s.page.locator("#rx-join-info").waitFor(); await raise(s); await s.wait(1300); } },
  "games.psConfirm": { ...game, settings: { "games.psConfirm": false }, off: false,
    // a link that was opened waits in the page's storage; the switch makes ROXTRA look there again, so the question comes up while filming
    async before(s) { await s.wait(3500); await s.page.evaluate((x) => sessionStorage.setItem("rx.psInvite", x), `https://www.roblox.com${page}?privateServerLinkCode=48201937465520183746`); await s.frame({ x: 510, y: 330, width: 420, height: 240 }, { wide: 640 }); },
    async play(s) { await s.wait(700); await s.set({ "games.psConfirm": true }); await s.page.getByRole("button", { name: "Cancel", exact: true }).waitFor(); await raise(s); await s.wait(1000); await s.move(s.page.getByRole("button", { name: "Join", exact: true }).last(), 900); await s.wait(700); } },

  // the server browser
  "servers.enabled": { ...servers, async before(s) { await list(s); await s.frame({ x: 380, y: 50, width: 955, height: 600 }, { pad: 4 }); }, pointer: false, play: flip(1200, 2000) },
  "servers.health": { ...servers, before: show(3), pointer: false, play: flip() },
  "servers.recent": { ...servers, store: { [RECENT]: { [PLACE]: [{ id: id(4), t: Date.now() - 42 * 60_000 }, { id: id(8), t: Date.now() - 26 * 3_600_000 }, { id: id(6), t: Date.now() - 3 * 86_400_000 }] } }, async before(s) { await list(s); await s.frame({ x: 380, y: 60, width: 640, height: 400 }, { wide: 660, pad: 0 }); },
    async play(s) { await s.wait(900); await s.on(); await s.wait(700); await s.click(s.page.getByRole("button", { name: /Recent servers/ }), 600); await s.wait(1300); } },
  "servers.friends": { ...servers, before: show(3), pointer: false, play: flip() },
  "servers.private": { ...servers, off: false, async before(s) { await list(s); await s.frame({ x: 380, y: 60, width: 955, height: 590 }, { pad: 0 }); }, async play(s) { await s.wait(500); await s.click("#rx-priv-btn", 700); await s.wait(2400); } },
  "servers.psAutoFriends": { ...servers, settings: { ...BASE, "servers.psAutoFriends": true }, off: false, get answers() {
    let made = false; // the new server is in the lists once Create was pressed
    const NEW = [7199, "Milo's Private Server", ME, 0];
    const own = { "https://games.roblox.com/v1/games/vip-servers/*": ({ method }) => { made ||= method === "POST"; return { vipServerId: NEW[0], accessCode: "clip-code-7199", name: NEW[1], owner: { id: ME.id, name: ME.name }, universeId: UNIVERSE }; }, "https://games.roblox.com/v1/games/*/private-servers*": () => ({ previousPageCursor: null, nextPageCursor: null, gameJoinRestricted: false, data: [...(made ? [NEW] : []), ...PRIVATE].map(row) }),
      "https://games.roblox.com/v1/vip-servers/7199*": details({ id: NEW[0], name: NEW[1], permissions: { clanAllowed: false, enemyClanId: null, friendsAllowed: false, users: [] } }) };
    return { ...own, ...answers, ...own }; // first asked, and not overwritten
  }, async before(s) { await s.page.getByRole("button", { name: "Create", exact: true }).waitFor({ timeout: 15_000 }); await s.wait(4000); await s.page.getByRole("button", { name: "Create", exact: true }).click(); await s.wait(1500); await s.frame({ x: 460, y: 300, width: 520, height: 320 }, { wide: 660 }); },
    async play(s) { await s.wait(500); await s.click(s.page.getByRole("dialog").getByRole("button", { name: "Create", exact: true }), 600); const w = s.page.getByRole("alertdialog"); await w.waitFor({ timeout: 12_000 }); await raise(s); await s.wait(900); await s.move(w.getByRole("button").last(), 500); await s.wait(500); } },
  "servers.psRegen": { ...servers, settings: { ...BASE, "servers.psRegen": true }, off: false, async before(s) { await openPrivate(s); const b = await s.page.locator(mine).boundingBox(); await s.frame({ x: b.x, y: b.y, width: 520, height: b.height }, { pad: 14, wide: 560 }); }, async play(s) { await s.wait(500); await s.click(s.page.locator(mine).getByRole("button", { name: "More for this server" }), 600); await s.page.getByRole("menuitem", { name: /New invite link/ }).waitFor(); await raise(s); await s.wait(500); await s.move(s.page.getByRole("menuitem", { name: /New invite link/ }), 500); await s.wait(900); } },
  "servers.psQuick": { ...servers, async before(s) { await openPrivate(s); const b = await s.page.locator(mine).boundingBox(); await s.frame({ x: b.x, y: b.y, width: 520, height: b.height }, { pad: 14, wide: 560 }); }, pointer: false, play: flip() },
  "servers.psFriends": { ...servers, async before(s) { await openPrivate(s); const b = await s.page.locator(mine).boundingBox(); await s.frame({ x: b.x, y: b.y, width: 520, height: b.height }, { pad: 14, wide: 560 }); }, pointer: false, play: flip() },
  "servers.region": { ...servers, settings: { ...BASE, "servers.region": true }, async before(s) { await list(s); await s.wait(9000); await s.frame({ x: 380, y: 60, width: 720, height: 440 }, { pad: 0 }); }, pointer: false, play: flip() },
  "servers.regionAuto": { ...servers, settings: { ...BASE, "servers.region": true, "servers.regionAuto": false }, pointer: false, before: show(3), async play(s) { await s.wait(900); await s.on(); await s.wait(3400); } },

  // private servers elsewhere
  "servers.privatePage": { page: "/my/account", answers, css, async before(s) { await configure(s); await s.frame("#rx-ps", { pad: 16 }); }, pointer: false, play: flip(1000, 1900) },
  "servers.privateManage": { page: "/my/account", answers, css, settings: { "servers.privateManage": true }, async before(s) { await configure(s); await s.frame("#rx-ps", { pad: 16 }); }, pointer: false, play: flip(1000, 1900) },
  "servers.privateBulk": { page: `/users/${ME.id}/inventory#!/private-servers`, css, answers: { ...answers, "https://games.roblox.com/v1/private-servers/my-private-servers*": { previousPageCursor: null, nextPageCursor: null, data: MINE }, ...INVENTORY }, settings: { "servers.privateBulk": true }, off: false,
    async before(s) { await s.page.locator("#rx-ps-bulk button").waitFor({ timeout: 15_000 }); await s.wait(3500); await s.frame({ x: 340, y: 45, width: 1080, height: 675 }, { pad: 0 }); },
    async play(s) { await s.click("#rx-ps-bulk button", 600); const w = s.page.getByRole("dialog"); await w.getByText("Heist crew").waitFor(); await raise(s); await s.wait(500); await s.click(w.getByRole("checkbox", { name: "Select Heist crew" }), 500); await s.click(w.getByRole("checkbox", { name: "Select Tower race night" }), 350); await s.move(w.getByRole("button", { name: /Turn off/ }), 500); await s.wait(500); } },
  "games.serverControls": { ...game, answers: { ...answers, "https://develop.roblox.com/v1/universes/multiget/permissions*": { data: [{ universeId: UNIVERSE, canManage: true, canCloudEdit: true }] } }, settings: { "games.serverControls": true },
    async before(s) { await s.page.evaluate((x) => { document.querySelector(".game-title-container").parentElement.insertAdjacentHTML("beforeend", x); document.querySelector("#game-context-menu button").onclick = () => { document.querySelector("#game-context-menu ul").style.display = "block"; }; }, DOTS); await s.page.locator(".rx-srvctl").first().waitFor({ state: "attached" }); await s.wait(3000); await s.page.click("#game-context-menu button"); await s.frame({ x: 1010, y: 60, width: 420, height: 230 }, { wide: 560, pad: 4 }); }, pointer: false, play: flip() },
};
