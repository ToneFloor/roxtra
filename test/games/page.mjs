// A made-up game page for the browser checks: universe 7, place 500, signed in as user 1. Markup as Roblox draws it, numbers invented.
import assert from "node:assert/strict";
export const PLACE = 500, UNIVERSE = 7, USER = 1, DAY = 86_400_000;
const ago = (ms) => new Date(Date.now() - ms).toISOString();
const stat = (label, value) => `<li class="game-stat"><p class="text-label">${label}</p><p class="text-lead">${value}</p></li>`;
const badgeRow = (id) => `<li class="stack-row badge-row"><div class="badge-image"><a href="https://www.roblox.com/badges/${id}/x">b</a></div><div class="badge-content"><div class="badge-data-container"><div class="badge-name">Badge ${id}</div></div>
  <ul class="badge-stats-container"><li><div class="text-label">Rarity</div><div class="badge-stats-info">0.3% (Impossible)</div></li><li><div class="text-label">Won Ever</div><div class="badge-stats-info">1569583</div></li></ul></div></li>`;
// Like Roblox's page: a press on any tab writes "#!/" and what its link says after "#" (also for a tab it doesn't know), and an address it
// doesn't know opens About, a moment later
const TABS = `<script>addEventListener("click", (e) => { const a = e.target.closest("#horizontal-tabs > li:not([data-own]) a"); if (a) setTimeout(() => { location.hash = "#!/" + a.getAttribute("href").slice(1); }, 5); }, true);
addEventListener("hashchange", () => setTimeout(() => { const to = document.getElementById("tab-" + location.hash.slice(3)), li = to?.hasAttribute("data-own") ? to : document.getElementById("tab-about");
  for (const x of document.querySelectorAll("#horizontal-tabs > li, .tab-pane")) x.classList.toggle("active", x === li || x.id === li.id.slice(4)); }, 15));
addEventListener("click", (e) => { const li = e.target.closest("#horizontal-tabs > li[data-own]"); if (!li) return; e.preventDefault();
  for (const x of document.querySelectorAll("#horizontal-tabs > li, .tab-pane")) x.classList.toggle("active", x === li || x.id === li.id.slice(4)); });</script>`;

/** `store`: what Roblox drew in its Store tab, or null for a page without one. `managed`: the "..." menu has Roblox's own item too. */
export const gamePage = ({ signedIn = true, store = '<p class="section-content-off">No passes available.</p>', badges = [1, 2, 3], root = PLACE } = {}) => `<!doctype html><html><head><title>mock</title>
<meta name="csrf-token" data-token="t">${signedIn ? `<meta name="user-data" data-userid="${USER}" data-name="me">` : ""}
<style>.tab-pane{display:none}.tab-pane.active{display:block}ul{list-style:none;margin:0;padding:0}.stack-row{min-height:80px}#pad{height:1400px}.game-creator{display:flex;align-items:center}</style></head><body class="rbx-body dark-theme"><div id="content">
<div id="game-detail-meta-data" data-universe-id="${UNIVERSE}" data-root-place-id="${root}" data-place-id="${PLACE}" data-place-name="Page name"></div>
<div id="game-details-carousel-container"><div class="carousel-item" style="width:600px;height:300px"><img alt="A castle on a hill at night" width="600" height="300" src="data:image/gif;base64,R0lGODlhAQABAAAAACw="></div></div>
<div class="game-calls-to-action" style="width:320px"><div class="game-title-container"><h1>Page name</h1><div class="game-creator"><span>By</span><a href="/users/9/profile">Maker</a></div>
<div id="game-age-recommendation-container"><div><a>Maturity: Minimal</a></div></div></div>
<div id="game-details-play-button-container"><button>Play</button></div>
<ul class="favorite-follow-vote-share"><li>Favorite</li><li class="voting-panel"><span class="count-left">9K+</span><span class="count-right">1K+</span></li></ul></div>
<div id="game-context-menu"><button>...</button><ul class="dropdown-menu"><li><a id="rbx-configure-game">Configure</a></li><li>Report</li></ul></div>
<ul id="horizontal-tabs"><li id="tab-about" class="active" data-own><a href="#!/about">About</a></li>${store === null ? "" : `<li id="tab-store" data-own><a href="#!/store">Store</a></li>`}<li id="tab-game-instances" data-own><a href="#!/game-instances">Servers</a></li></ul>
<div class="tab-content rbx-tab-content"><div id="about" class="tab-pane active"><div class="game-about-tab-container"><ul class="game-stat-container">${stat("Active", "100")}${stat("Favorites", "2,000+")}${stat("Visits", "9.1M+")}${stat("Updated", new Date(Date.now() - 720_000).toLocaleDateString("en-US"))}</ul>
<div id="pad"></div><div class="stack badge-container game-badges-list"><div class="container-header"><h2>Badges</h2></div><ul class="stack-list">${badges.map(badgeRow).join("")}</ul></div></div></div>
${store === null ? "" : `<div id="store" class="tab-pane">${store}</div>`}<div id="game-instances" class="tab-pane">Servers</div></div></div>${TABS}</body></html>`;

export const game = (over = {}) => ({ id: UNIVERSE, rootPlaceId: PLACE, name: "Real name", creator: { id: 9, name: "Maker", type: "User" }, playing: 1234, visits: 9_123_456, favoritedCount: 2100, maxPlayers: 12, genre: "Obby", created: ago(400 * DAY), updated: ago(720_000), ...over });
/** Is `ours` drawn after `theirs` on the same row, not over it? */
export const isBehind = async (p, theirs, ours) => { const [a, b] = await Promise.all([theirs, ours].map((s) => p.locator(s).boundingBox())); return b.x >= a.x + a.width && b.y < a.y + a.height && b.y + b.height > a.y; };
export const badge = (id, over = {}) => ({ id, name: `Badge ${id}`, displayName: `Badge ${id}`, description: "", created: ago((100 - id) * DAY), updated: ago(id * DAY), awarder: { id: PLACE, type: "Place" }, enabled: true, statistics: { pastDayAwardedCount: id, awardedCount: 1000 - id, winRatePercentage: id / 100 }, ...over });
/** Every read a plain game page makes. Give your own answers after these: `{ ...ROUTES, "https://...": ... }` replaces one by its address. */
export const ROUTES = {
  "https://apis.roblox.com/virtual-events/v2/universes/7/experience-events*": { data: [] },
  "https://games.roblox.com/v1/games?universeIds=7": { data: [game()] },
  "https://games.roblox.com/v1/games/votes*": { data: [{ id: UNIVERSE, upVotes: 9000, downVotes: 1000 }] },
  "https://friends.roblox.com/v1/users/1/friendsWhoPlayed": { data: [] },
  "https://avatar.roblox.com/v1/game-start-info*": { gameAvatarType: "PlayerChoice" },
  "https://avatar.roblox.com/v1/users/1/avatar": { playerAvatarType: "R15" },
  "https://develop.roblox.com/v1/universes/multiget/permissions*": { data: [{ universeId: UNIVERSE, canManage: false }] },
  "https://badges.roblox.com/v1/universes/7/badges*": { data: [1, 2, 3].map((i) => badge(i)), nextPageCursor: null },
  "https://badges.roblox.com/v1/users/1/badges/awarded-dates*": { data: [{ badgeId: 1, awardedDate: "2026-01-02T03:04:05Z" }] },
  "https://games.roblox.com/v2/users/9/games*": { data: [] },
  "https://apis.roblox.com/music-discovery/*": { songs: [] },
  "https://thumbnails.roblox.com/*": { data: [] }, "https://apis.roblox.com/checkout/v1/offers*": { offers: [] },
  "https://apis.roblox.com/user-profile-api/v1/user/profiles/get-profiles": { profileDetails: [{ userId: USER, hasRobloxSubscription: false }] },
  "https://users.roblox.com/v1/users/authenticated": { id: USER, name: "me", displayName: "me" },
};
/** Answers and counts: `const r = record({ a: 1 })`, `r.sent` lists the requests. */
export const record = (answer) => { const sent = [], run = async (q) => { sent.push({ url: q.url(), method: q.method(), body: q.postData(), headers: q.headers() }); return typeof answer === "function" ? answer(q, sent.length) : { json: answer }; }; return Object.assign(run, { sent }); };
/** Wait until `get` gives `want`; say what it gave when it never does. */
export async function until(get, want, what, ms = 8000) {
  let got;
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 60))) { got = await get().catch((e) => String(e)); if (want instanceof RegExp ? want.test(got) : got === want) return; }
  assert.fail(`${what}: wanted ${want}, got ${JSON.stringify(got)}`);
}
/** Wait until it is fully there: the kit ignores a press on something that is still fading in, and Playwright presses as soon as it stands still. */
export async function whole(at) {
  await at.waitFor();
  await until(() => at.evaluate((e) => { let o = 1; for (let x = e; x; x = x.assignedSlot ?? x.parentElement ?? x.getRootNode().host) o *= Number(getComputedStyle(x).opacity); return String(o); }), "1", "fully visible");
}
export const press = async (at) => { await whole(at); await at.click(); };
/** Pick from one of the kit's menus, once it can be seen: the kit refuses a press on something that is still fading in. */
export async function choose(p, at, label, option) {
  await p.locator(at).getByRole("button", { name: label }).click();
  const it = p.getByRole("option", { name: option, exact: true });
  await until(() => it.evaluate((e) => getComputedStyle(e.closest("[role=listbox]")).opacity), "1", `the menu "${label}" is open`);
  await it.click();
}
/** The text in our own box. innerText of the element that holds it is empty: what we draw is in its shadow root. */
export const inside = (p, at) => p.locator(`${at} .rx`).first().innerText();
/** The page with some of Roblox's looks, dark or light, for pictures a person looks at. */
export const dress = (html, light = false) => html.replace("dark-theme", light ? "light-theme" : "dark-theme").replace("</style>", `body{margin:0;font:16px/1.4 "Builder Sans",Arial,sans-serif;${light ? "background:#fff;color:#202227" : "background:#121215;color:#d5d7dd"}}a{color:inherit}#content{width:970px;margin:0 auto;padding:16px 0}
#horizontal-tabs{display:flex;margin:16px 0}#horizontal-tabs>li{padding:12px 0;text-align:center;border-bottom:2px solid #8884}#horizontal-tabs>li.active{border-color:currentColor}#horizontal-tabs a{text-decoration:none}#pad{height:40px!important}
#game-details-carousel-container{width:600px;height:338px;background:linear-gradient(#345,#8a6)}.stack-row{display:flex;gap:12px;padding:12px;margin-bottom:8px;background:#8882;border-radius:8px}.badge-content{display:flex;flex:1;justify-content:space-between}.badge-stats-container{display:flex;gap:24px}.badge-image a{display:block;width:80px;height:80px;border-radius:50%;background:#8886;overflow:hidden;color:transparent}</style>`);
const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="768" height="432"><rect width="768" height="432" fill="#4a6fa5"/><circle cx="560" cy="130" r="70" fill="#f4c95d"/><path d="M0 432 260 170 430 330 540 240 768 432Z" fill="#2d4a3e"/></svg>`;
/** Every picture there is, for routes and for the page that shows them: `await pictures(p)` right after opening it. */
export const PICTURES = { "https://thumbnails.roblox.com/*": (q) => ({ json: { data: [...new URL(q.url()).searchParams].find(([k]) => /Ids$/.test(k))[1].split(",").map((id) => ({ targetId: Number(id), state: "Completed", imageUrl: `https://tr.rbxcdn.com/${id}` })) } }) };
export const pictures = (p) => p.route("https://tr.rbxcdn.com/*", (r) => r.fulfill({ contentType: "image/svg+xml", body: SVG }));
/** Into an ignored folder; GitHub keeps them with the logs. */
process.env.SHOTS ??= "test/shots/games";
export const shot = async (p, name, o = {}) => { await p.waitForTimeout(700); await p.screenshot({ path: `${process.env.SHOTS}/${name}.png`, ...o }); };
/** Run the parts one after the other in one browser and say which passed. */
export async function checks(b, parts) {
  let bad = 0;
  b.ctx.setDefaultTimeout(8000);
  for (const [name, run] of Object.entries(parts)) { try { await run(); console.log(`PASS ${name}`); } catch (e) { bad++; console.log(`FAIL ${name}: ${e.message}`); } for (const p of b.ctx.pages().slice(1)) { await p.evaluate(() => localStorage.clear()).catch(() => {}); await p.close(); } // a saved sort must not reach the next part
  }
  if (b.leaks.length) console.log("not mocked:", [...new Set(b.leaks)].slice(0, 12));
  const ours = b.errors.filter((e) => !/Failed to load resource|net::ERR/.test(e)); if (ours.length) { bad++; console.log("FAIL errors on the page:", ours.slice(0, 5)); }
  await b.close();
  process.exitCode = bad ? 1 : 0;
}
