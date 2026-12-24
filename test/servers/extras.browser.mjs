// Private servers on tiles, server details in the launch notice, Friends Allowed on a new server, bulk switch, the price without Plus:
//   node build.mjs --test && RX_OUT=dist-test node test/servers/extras.browser.mjs     RX_SHOTS=<folder> saves pictures
// It has two independent halves, "tiles" and "pages": give one as an argument to run them side by side.
// Breaks if: a tile asks before the press, a script-made press acts, joining sends a gamejoin request, an old server is offered to friends, anything is
// sent without a yes, a Cancel is asked about again, an expired server is switched on, or the new buttons push the ones that were there.
import { openBrowser } from "../browser.mjs";
import { catchLaunches, checker, foreign, gamePage, ME, PLACE, press, roblox, soon, steps, target, UNIVERSE } from "./mock.mjs";

const only = process.argv[2];
const { check, end } = checker(), shots = process.env.RX_SHOTS ?? (process.env.CI && "shots"), part = steps({ push: () => check("part finished", false) });
const b = await openBrowser({ settings: { "servers.psAutoFriends": true, "servers.privateBulk": true, "discover.chartTools": false, "discover.roulette": false } });
const launched = await catchLaunches(b.ctx), JOB = "a1b2c3d4-1111-4222-8333-444455556666";
/** A picture in both of Roblox's themes. */
const shot = async (p, name, box) => { if (!shots) return; for (const t of ["dark", "light"]) { await p.evaluate((x) => { document.body.classList.remove("dark-theme", "light-theme"); document.body.classList.add(`${x}-theme`); document.body.style.background = x === "dark" ? "#121215" : "#fff"; document.body.style.color = x === "dark" ? "#fff" : "#202227"; }, t); await p.waitForTimeout(350); await p.screenshot({ path: `${shots}/${name}-${t}.png`, ...(box ? { clip: box } : {}) }); } await p.evaluate(() => { document.body.classList.replace("light-theme", "dark-theme"); document.body.style.background = "#121215"; document.body.style.color = "#fff"; }); };
const html = (body) => `<!doctype html><html><head><meta name="user-data" data-userid="${ME}" data-name="me"><title>m</title><style>body{margin:0;font:16px sans-serif;background:#121215;color:#fff}ul.t{display:flex;gap:24px;list-style:none;padding:0}li.game-card{width:150px}.game-card-thumb-container{display:block;width:150px;height:150px;border-radius:8px;background:#3a5}li.grid-tile{width:320px}.featured-game-icon-container{display:block;width:320px;height:180px;border-radius:8px;background:#358}a{color:inherit;text-decoration:none}h1{margin:0;font-size:32px}</style></head><body class="rbx-body dark-theme"><div id="content" style="max-width:970px;margin:40px auto;padding:0 12px">${body}</div></body></html>`;
const tile = (id, place, name) => `<li class="game-card" id="${id}"><a class="game-card-link" href="/games/${place}/x"><span class="game-card-thumb-container"></span><div class="game-card-name" title="${name}">${name}</div><div class="game-card-info">90%</div></a></li>`;
const priv = (id, name, owner, code) => ({ vipServerId: id, name, playing: 2, maxPlayers: 10, owner: { id: owner, name: owner === ME ? "me" : "zoe" }, ...(code ? { accessCode: code } : {}) });
const spot = (loc) => loc.evaluate((e) => { const x = e.getBoundingClientRect(); return { l: x.left, t: x.top, r: x.right, b: x.bottom, w: x.width }; }), apart = (x, y) => x.r <= y.l || y.r <= x.l || x.b <= y.t || y.b <= x.t;
const deepCount = (p, sel) => p.locator(sel).count();

try {
  if (only !== "pages") {
  // ── tiles ──
  let mode = "ok", presence = "";
  const r = roblox({
    "https://games.roblox.com/v1/games/*/private-servers*": (q) => { r.calls.push(`GET ${new URL(q.url()).pathname}`); return mode === "limit" ? { status: 429 } : { json: { data: mode === "none" ? [] : [priv(91, "My base", ME, "code-mine-1234"), priv(92, "Zoe's place with a really long name", 40, "code-zoe-12345"), priv(93, "Closed", 41)], nextPageCursor: null } }; },
    "https://presence.roblox.com/v1/presence/users": () => { r.calls.push("POST presence"); return { json: { userPresences: [{ userId: ME, userPresenceType: presence ? 2 : 1, placeId: 11, rootPlaceId: 11, gameId: presence || null }] } }; },
    "https://gamejoin.roblox.com/*": (q) => { r.calls.push("gamejoin"); return { json: {} }; },
    "https://apis.roblox.com/universes/v1/places/*": { universeId: 99 },
  });
  const c = await b.page("/charts", html(`<ul class="t">${tile("one", 11, "Tower Climb")}${tile("two", 12, "Second")}<li class="hover-game-tile grid-tile" id="wide"><a class="game-card-link" href="/games/13/x"><span class="featured-game-icon-container"></span><div class="game-card-name">Wide</div></a></li></ul><div style="height:500px"></div>`), r.routes);
  const lock = (id) => c.locator(`#${id} [data-act="private"]`);
  await part("tile", async () => {
    await c.hover("#one"); await lock("one").waitFor(); await c.waitForTimeout(300);
    const play = await spot(c.locator('#one [data-act="play"]')), l = await spot(lock("one")), pic = await spot(c.locator("#one .game-card-thumb-container"));
    check("defaults: Play stays the large one in the middle, the lock sits in the right corner", Math.abs((play.l + play.r) / 2 - (pic.l + pic.r) / 2) < 2 && play.w > l.w && pic.r - l.r < l.w / 2 && pic.b - l.b < l.w / 2 && apart(play, l), { play, l, pic });
    check("nothing asked before the press", !r.calls.some((x) => /private-servers/.test(x)), r.calls);
    await shot(c, "tile", { x: 140, y: 20, width: 700, height: 300 });
    await lock("one").evaluate((e) => e.click()); await c.waitForTimeout(300);
    check("a script-made press opens nothing", await deepCount(c, ".rx-pv") === 0);
    await lock("one").click(); await c.waitForSelector(".rx-pv li"); await c.waitForTimeout(400);
    check("lists the ones you can join, and the page stays", await c.locator(".rx-pv li").count() === 2 && /My base.*by you · 2 of 10 players/.test(await c.locator(".rx-pv li").first().textContent()) && new URL(c.url()).pathname === "/charts", await c.locator(".rx-pv").textContent());
    check("Join keeps its distance from the edge", await c.locator(".rx-pv").evaluate((e) => [...e.querySelectorAll("li")].every((l) => l.lastElementChild.getBoundingClientRect().right <= e.getBoundingClientRect().right + 0.5)));
    await c.hover("#two", { force: true }).catch(() => {}); await c.waitForTimeout(200);
    check("the lock stays while its list is open", await lock("one").count() === 1);
    await shot(c, "tile-list", { x: 140, y: 20, width: 700, height: 420 });
    await lock("one").click(); const left = await soon(() => deepCount(c, ".rx-pv"), (n) => !n); check("another press on the lock closes its list", left === 0 && await lock("one").count() === 1, left);
    await lock("one").click(); await c.waitForSelector(".rx-pv li"); await c.waitForTimeout(400);
    await press(c.locator(".rx-pv li").nth(1).getByRole("button", { name: "Join" })); await soon(() => launched.length, (n) => n > 0);
    check("Join starts that server, once, with no gamejoin request", launched.length === 1 && target(launched[0]) === "private code-zoe-12345" && !r.calls.includes("gamejoin"), launched.map(target));
    check("the notice says it is private, and asks nothing", /Private server/.test(await c.locator("#rx-launch").textContent()) && await deepCount(c, "#rx-join-info") === 0 && !r.calls.includes("POST presence"));
    await c.keyboard.press("Escape"); await c.waitForTimeout(500); check("Escape closes the notice", await deepCount(c, "#rx-launch") === 0);
  });
  await part("tile answers", async () => {
    mode = "none"; await c.mouse.move(5, 700); await c.waitForTimeout(300); await c.hover("#two"); await c.waitForTimeout(400); await lock("two").click(); await soon(() => c.locator(".rx-pv").textContent(), (t) => /No private servers/.test(t));
    check("none: says so", /No private servers/.test(await c.locator(".rx-pv").textContent())); await c.keyboard.press("Escape"); await c.waitForTimeout(500);
    mode = "limit"; await c.mouse.move(5, 700); await c.waitForTimeout(300); await c.hover("#wide"); await c.waitForTimeout(400); await lock("wide").click(); await soon(() => c.locator(".rx-pv").textContent(), (t) => /Try again/.test(t));
    check("a limit is a limit, not an empty list", /Roblox is limiting requests/.test(await c.locator(".rx-pv").textContent())); await c.keyboard.press("Escape"); mode = "ok"; await c.waitForTimeout(500);
  });
  await part("tile neighbours", async () => {
    const all = Object.fromEntries(["Playlist", "Hide", "Random", "Info", "Servers"].map((k) => [`discover.tile${k}`, true]));
    await b.set(all); await c.mouse.move(5, 700); await c.waitForTimeout(500); await c.hover("#one"); await c.waitForTimeout(700);
    const boxes = await Promise.all((await c.locator("#one .rx-tb :is(.rx-tb-b,.rx-tb-pill)").all()).map(spot)), pic = await spot(c.locator("#one .game-card-thumb-container"));
    check("all tile buttons on: nothing overlaps or leaves the picture", boxes.length === 7 && boxes.every((x, i) => x.l >= pic.l && x.r <= pic.r && x.b <= pic.b && boxes.slice(i + 1).every((y) => apart(x, y))), boxes);
    await shot(c, "tile-all", { x: 140, y: 20, width: 700, height: 300 });
    await b.set({ "discover.tileButtons": false }); await c.mouse.move(5, 700); await c.waitForTimeout(500); await c.hover("#wide"); await c.locator("#wide .rx-qp").waitFor(); await lock("wide").waitFor(); await c.waitForTimeout(400);
    check("tile buttons off: Quick play's own Play and the lock side by side", apart(await spot(c.locator("#wide .rx-qp")), await spot(lock("wide"))), [await spot(c.locator("#wide .rx-qp")), await spot(lock("wide"))]);
    check("and no buttons over the pictures", await deepCount(c, ".rx-tb") === 0);
    await shot(c, "tile-off", { x: 140, y: 20, width: 800, height: 300 });
    await c.mouse.move(5, 700); await c.hover("#one"); await lock("one").waitFor(); await c.waitForTimeout(400); const y = await spot(c.locator("#one .rx-qp").first()), z = await spot(lock("one"));
    check("under a narrow tile's title: in one line, inside the tile", apart(y, z) && y.t === z.t && y.b === z.b && z.r <= (await spot(c.locator("#one"))).r + 0.5, [y, z]);
    await lock("one").click(); await c.waitForSelector(".rx-pv li"); await c.mouse.move(5, 700); await c.waitForTimeout(400);
    check("its list opens, and the buttons stay with it", await c.locator(".rx-pv li").count() === 2 && await lock("one").isVisible() && new URL(c.url()).pathname === "/charts"); await shot(c, "tile-off-narrow", { x: 140, y: 20, width: 700, height: 460 });
    await c.keyboard.press("Escape"); await c.waitForTimeout(500); await c.hover("#wide"); await c.waitForTimeout(400);
    await b.set({ "discover.quickPlayPrivate": false }); await c.waitForTimeout(500);
    check("off: the lock is gone, Play stays", await deepCount(c, '[data-act="private"]') === 0);
    await b.set({ "discover.quickPlayPrivate": true, "discover.tileButtons": true, ...Object.fromEntries(Object.keys(all).map((k) => [k, false])) });
  });

  // ── the notice after a normal Play ──
  await part("notice", async () => {
    presence = "old-server-1"; await c.mouse.move(5, 700); await c.waitForTimeout(500); await c.hover("#one"); const play = c.locator('#one [data-act="play"]'); await play.waitFor(); await c.waitForTimeout(400); r.calls.length = 0;
    await play.click(); await c.waitForSelector("#rx-launch"); await c.waitForTimeout(700);
    check("Play: public at once, no id claimed", /Public server/.test(await c.locator("#rx-launch").textContent()) && !/Automatic server/.test(await c.locator("#rx-launch").textContent()) && await deepCount(c, "#rx-join-info") === 0, await c.locator("#rx-launch").textContent());
    presence = JOB; await soon(() => deepCount(c, "#rx-join-info"), (n) => n === 1, 9000); await c.waitForTimeout(500);
    const card = await spot(c.locator("#rx-launch")); check("the id line stays inside the notice", (await spot(c.locator("#rx-join-info button"))).r <= card.r + 1, card);
    check("the id comes from your own presence, not the old server's", (await c.locator("#rx-join-info").textContent()).includes(JOB) && r.calls.filter((x) => x === "POST presence").length === 2 && !r.calls.includes("gamejoin"), r.calls);
    await shot(c, "notice", { x: 300, y: 640, width: 700, height: 260 });
    await b.set({ "streamer.preset": "streaming" }); await c.waitForTimeout(500); if (shots) await c.screenshot({ path: `${shots}/notice-streamer.png`, clip: { x: 300, y: 640, width: 700, height: 260 } });
    check("streamer mode covers the id", await c.locator("#rx-join-info [data-rx-private=servers]").evaluate((e) => getComputedStyle(e).filter !== "none"), await c.locator("#rx-join-info").innerHTML());
    await b.set({ "streamer.preset": "off" }); await c.mouse.move(5, 5);
    check("it goes by itself", await soon(() => deepCount(c, "#rx-launch"), (n) => n === 0, 12_000) === 0);
    // the same server once more: an id only after Roblox saw you leave it
    await c.mouse.move(5, 700); await c.waitForTimeout(400); await c.hover("#one"); await play.waitFor(); await c.waitForTimeout(400); r.calls.length = 0; await play.click(); await c.waitForSelector("#rx-launch"); await soon(() => r.calls.length, (n) => n > 0);
    await c.waitForTimeout(300); presence = ""; await soon(() => r.calls.filter((x) => x === "POST presence").length, (n) => n === 2, 9000); check("left it: no id yet", await deepCount(c, "#rx-join-info") === 0);
    presence = JOB; check("back in the same server: its id shows", await soon(() => deepCount(c, "#rx-join-info"), (n) => n === 1, 12_000) === 1 && !/before/.test(await c.locator("#rx-join-info").textContent()));
  });
  await c.close();
  }
  if (only !== "tiles") {

  // ── game page: a new private server, the price without Plus ──
  await part("new server", async () => {
    const list = [priv(91, "My base", ME, "x-mine-12345")], sent = []; let plus = true;
    const g = roblox({
      "https://games.roblox.com/v1/games/*/private-servers*": () => ({ json: { data: list, nextPageCursor: null } }),
      "https://games.roblox.com/v1/games/vip-servers/*": () => { list.push(priv(95, "Fresh one", ME, "x-new-12345"), priv(96, "Zoe's", 40)); return { json: { vipServerId: 1 } }; },
      "https://games.roblox.com/v1/vip-servers/*": (q) => { const u = new URL(q.url()); if (q.method() !== "GET") { sent.push([q.method(), u.pathname, q.postData()]); return { json: {} }; } const id = Number(u.pathname.split("/").pop()); return { json: { id, name: "Fresh one", active: true, game: { id: UNIVERSE, name: "Tower Climb", rootPlace: { id: PLACE } }, permissions: { friendsAllowed: false }, subscription: { active: true, expired: false, price: 100 } } }; },
      "https://apis.roblox.com/user-profile-api/v1/user/profiles/get-profiles": () => ({ json: { profileDetails: [{ userId: ME, hasRobloxSubscription: plus }] } }),
      "https://apis.roblox.com/private-servers-api/Universe-Private-Server-Settings?universeId=*": { privateServerData: { isAvailable: true, price: 0, discounts: [{ source: "RobloxSubscription", robux: 250 }] } },
    });
    const body = gamePage().replace("<div id=\"rbx-public", `<div id="running-game-instances-container" style="display:flex;margin:16px 0"><div><span class="icon-filled-person-play"></span></div><div style="display:flex;flex-direction:column"><span>Create a private server</span><span class="text-body-medium">Included with Plus</span></div></div><div id="rbx-public`);
    const p = await b.page(`/games/${PLACE}/Tower`, body, g.routes);
    await p.waitForTimeout(1500); await p.click("#tab"); await p.locator("#rx-ps-plus").waitFor(); await p.waitForTimeout(400);
    const line = await p.locator("#running-game-instances-container .text-body-medium").evaluate((e) => e.getBoundingClientRect().height), mark = p.locator("#rx-ps-plus [role=img]");
    check("Plus: one mark beside the price, the line keeps its height", await deepCount(p, "#rx-ps-plus") === 1 && await mark.getAttribute("aria-label") === "Without Roblox Plus: R$ 250 a month" && line < 24, line);
    await mark.hover(); await p.waitForTimeout(700); await shot(p, "plus-price", { x: 140, y: 300, width: 700, height: 200 }); await p.mouse.move(5, 5);
    await p.evaluate(() => fetch("https://games.roblox.com/v1/games/vip-servers/50", { method: "POST" }));
    await p.getByRole("alertdialog").waitFor({ timeout: 15_000 }); await p.waitForTimeout(900);
    check("a new server: asked about that one, nothing sent yet", /Fresh one.*Tower Climb/.test(await p.getByRole("alertdialog").textContent()) && /vip-servers\/95\//.test(await p.getByRole("alertdialog").textContent()) && !sent.length, await p.getByRole("alertdialog").textContent());
    await shot(p, "friends-confirm");
    await p.getByRole("button", { name: "Allow friends" }).click(); await soon(() => sent.length, (n) => n > 0); await p.waitForTimeout(500);
    check("yes: friends are let in, once, on the new server only", JSON.stringify(sent) === JSON.stringify([["PATCH", "/v1/vip-servers/95/permissions", '{"friendsAllowed":true}']]), sent);
    await p.evaluate(() => fetch("https://games.roblox.com/v1/games/vip-servers/50", { method: "GET" }).catch(() => {})); // adds 95 and 96 again: nothing new
    await p.waitForTimeout(4500); check("a hint without a new server asks nothing", await p.getByRole("alertdialog").count() === 0);
    await p.close();
    plus = false; const q = await b.page(`/games/${PLACE}/Tower`, body, g.routes); await q.click("#tab"); await q.waitForTimeout(2500);
    check("without Plus: no mark", await deepCount(q, "#rx-ps-plus") === 0); await q.close();
  });

  // a server made while the first list is still on its way is new too; the ones in that list are not
  await part("new server, early", async () => {
    const list = [priv(91, "My base", ME, "x-mine-12345")], asked = []; let first = true;
    const g = roblox({
      "https://games.roblox.com/v1/games/*/private-servers*": async () => { const now = [...list]; if (first) { first = false; await new Promise((go) => setTimeout(go, 5000)); } return { json: { data: now, nextPageCursor: null } }; },
      "https://games.roblox.com/v1/games/vip-servers/*": () => { list.push(priv(95, "Fresh one", ME, "x-new-12345")); return { json: {} }; },
      "https://games.roblox.com/v1/vip-servers/*": (q) => { const id = Number(q.url().split("/").pop()); asked.push(id); return { json: { id, name: "Fresh one", active: true, game: { id: UNIVERSE, name: "Tower Climb", rootPlace: { id: PLACE } }, permissions: { friendsAllowed: false }, subscription: { active: true, price: 0 } } }; },
    });
    const p = await b.page(`/games/${PLACE}/Tower`, gamePage(), g.routes);
    await p.click("h1"); await soon(() => first, (x) => !x, 8000);
    await p.evaluate(() => fetch("https://games.roblox.com/v1/games/vip-servers/50", { method: "POST" }));
    await p.getByRole("alertdialog").waitFor({ timeout: 20_000 });
    check("asked about the new one only", /vip-servers\/95\//.test(await p.getByRole("alertdialog").textContent()) && asked.join() === "95", asked);
    await p.evaluate(() => history.replaceState(null, "", "?x=1")); await press(p.getByRole("alertdialog").getByRole("button", { name: "Cancel" })); await p.waitForTimeout(900);
    check("Cancel is an answer, also when Roblox tidied its address meanwhile", await p.getByRole("alertdialog").count() === 0);
    await p.close();
  });

  // ── bulk ──
  await part("bulk", async () => {
    const mine = [[31, "Mine", true, 0], [32, "Also mine", false, 100], [33, "Old one", false, 50], [35, "Last", true, null]].map(([privateServerId, name, active, priceInRobux]) => ({ privateServerId, name, universeName: "Tower Climb", ownerId: ME, active, priceInRobux })), sent = [];
    const s = roblox({
      "https://games.roblox.com/v1/private-servers/my-private-servers*": { data: [...mine, { privateServerId: 34, name: "Theirs", ownerId: 99, active: true }], nextPageCursor: null },
      "https://games.roblox.com/v1/vip-servers/*": (q) => { const id = Number(q.url().split("/").pop()); if (q.method() !== "GET") { sent.push([id, q.postData()]); return { json: {} }; } return { json: { id, name: "x", active: false, game: { id: 1, name: "g", rootPlace: { id: 2 } }, permissions: {}, subscription: { expired: id === 33, price: id === 32 ? 100 : 50 } } }; },
    });
    const p = await b.page(`/users/${ME}/inventory#!/hats`, html("<h1>My Inventory</h1><p>Roblox's list</p>"), s.routes), open = p.locator("#rx-ps-bulk button"), browse = p.locator("#rx-inv-open button");
    await browse.waitFor(); await p.waitForTimeout(700);
    const alone = await spot(browse); check("another tab: no button, the neighbour stands where it always does", !await open.isVisible(), alone);
    await p.evaluate(() => { location.hash = "#!/private-servers"; }); await open.waitFor(); await p.waitForTimeout(400);
    const both = [await spot(browse), await spot(open)];
    check("two title buttons, one line, one gap", Math.abs(both[0].t - both[1].t) < 1 && both[1].l - both[0].r === 8 && both[0].l === alone.l, both); await shot(p, "title", { x: 0, y: 0, width: 1280, height: 200 });
    await p.setViewportSize({ width: 420, height: 800 }); await p.waitForTimeout(300); const slim = [await spot(browse), await spot(open), await spot(p.locator("h1"))];
    check("narrow window: no overlap, nothing outside", apart(slim[0], slim[1]) && slim.slice(0, 2).every((x) => x.l >= 0 && x.r <= 420) && await p.evaluate(() => document.documentElement.scrollWidth <= 420), slim); await shot(p, "title-narrow", { x: 0, y: 0, width: 420, height: 220 });
    await p.setViewportSize({ width: 1280, height: 900 }); await b.set({ "inventory.panel": false }); await p.waitForTimeout(600);
    check("the neighbour off: ours takes its place", (await spot(open)).l === alone.l && await browse.count() === 0); await b.set({ "inventory.panel": true }); await browse.waitFor(); await p.waitForTimeout(500);
    const late = [await spot(browse), await spot(open)]; check("the neighbour comes later: the same places", JSON.stringify(late) === JSON.stringify(both), [late, both]);
    check("nothing asked before the press", !s.calls.length && !sent.length); await press(open); const w = p.getByRole("dialog"); await w.locator(".one").first().waitFor(); await p.waitForTimeout(500);
    check("only your own servers", (await w.locator(".one b").allTextContents()).join() === "Mine,Also mine,Old one,Last", await w.locator(".one b").allTextContents());
    await w.getByText("Select shown").click(); await p.waitForTimeout(300); check("each button counts only what it would change", await w.getByRole("button", { name: "Turn off 2" }).count() === 1 && await w.getByRole("button", { name: "Turn on 2" }).count() === 1); await shot(p, "bulk");
    await press(w.getByRole("button", { name: "Turn on 2" })); const ask = p.getByRole("alertdialog"); await ask.waitFor(); await p.waitForTimeout(900);
    check("the question says it can cost Robux, with names and prices; nothing sent", /can cost Robux/.test(await ask.textContent()) && /Also mine \(Tower Climb\): R\$ 100 a month/.test(await ask.textContent()) && !sent.length, await ask.textContent()); await shot(p, "bulk-confirm");
    await ask.getByRole("button", { name: "Turn on 2" }).click(); await soon(() => w.textContent(), (t) => /Turned on/.test(t), 9000); await p.waitForTimeout(400);
    check("the switch only, and the expired one left alone", JSON.stringify(sent) === '[[32,"{\\"active\\":true}"]]' && /Turned on 1 of 2 private servers\. 1 skipped\./.test(await w.textContent()) && /Expired: renew it first/.test(await w.textContent()), sent); await shot(p, "bulk-done");
    await p.evaluate(() => { location.hash = "#!/hats"; }); await p.waitForTimeout(500); check("another tab closes the window", await p.getByRole("dialog").count() === 0 && !await open.isVisible());
    await b.set({ "servers.privateBulk": false }); await p.waitForTimeout(500); check("off: gone", await deepCount(p, "#rx-ps-bulk") === 0); await p.close();
    // page mode hides what follows the title, and Roblox's title may stand in a row of its own
    await b.set({ "servers.privateBulk": true, "inventory.redesign": true });
    for (const [kind, title] of [["line", "<h1>My Inventory</h1>"], ["row", '<div style="display:flex;align-items:center"><h1>My Inventory</h1><i id="own">x</i></div>']]) {
      const m = await b.page(`/users/${ME}/inventory#!/private-servers`, html(`${title}<p id="list">Roblox's list</p>`), { ...s.routes, "https://*.roblox.com/v2/*": { data: [] } }), ours = m.locator("#rx-ps-bulk button"), view = m.locator("#rx-inv-open button");
      await m.locator("#rx-inv").waitFor({ state: "attached" }); await ours.waitFor(); await m.waitForTimeout(500);
      check(`page mode, title in a ${kind}: both buttons there, apart`, await view.isVisible() && (await spot(ours)).l - (await spot(view)).r === 8, [await spot(view), await spot(ours)]);
      const head = await spot(m.locator("#content>h1,#content>div:has(>h1)")), panel = await spot(m.locator("#rx-inv")), h1 = await spot(m.locator("h1")), but = await spot(view);
      check(`page mode, title in a ${kind}: the panel below the title at full width, the buttons in its line, Roblox's list away`, panel.l === head.l && panel.r === head.r && panel.t >= head.b && but.t < h1.b && but.b > h1.t && !await m.locator("#list").isVisible(), [head, panel, h1, but]); await shot(m, `title-pagemode-${kind}`, { x: 0, y: 0, width: 1280, height: 300 });
      // on after the panel is open: the panel made a title row tall, which once sent this button to the wrong end
      const was = JSON.stringify(await spot(ours)); await b.set({ "servers.privateBulk": false }); await ours.waitFor({ state: "detached" }); await b.set({ "servers.privateBulk": true }); await ours.waitFor(); await m.waitForTimeout(500);
      check(`page mode, title in a ${kind}: on later, the same place`, JSON.stringify(await spot(ours)) === was, [was, await spot(ours)]);
      await press(ours); await m.getByRole("dialog").locator(".one").first().waitFor(); check(`page mode, title in a ${kind}: the window opens`, true); await m.close();
    }
    await b.set({ "inventory.redesign": false });
  });
  }
  const bad = b.errors.filter((e) => !foreign(e)); check("no errors in the console", bad.length === 0, bad.slice(0, 5));
} finally { await b.close(); end(); }
