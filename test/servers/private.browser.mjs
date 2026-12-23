// Private servers and regions on a game page, and the overview on Roblox's configure page:  node build.mjs --test && RX_OUT=dist-test node test/servers/private.browser.mjs
// Breaks if: a tick acts without a yes, what became of a change is lost with the page, a script-made click acts, a hidden server stays, a lookup runs for a full server, a renewal is sent, a price
// Roblox did not send reads as free, or the height kept for a card leaves out its region line.
import { openBrowser } from "../browser.mjs";
import { cardHeights, catchLaunches, checker, foreign, gamePage, ME, ours, PLACE, press, roblox, soon, target } from "./mock.mjs";

const { check, end } = checker(), shots = process.env.RX_SHOTS;
const b = await openBrowser({ settings: { "servers.psQuick": true, "servers.psRegen": true, "servers.region": true, "servers.privateManage": true } });
try {
  const launched = await catchLaunches(b.ctx), day = (n) => new Date(Date.now() + n * 86_400_000).toISOString();
  const row = (id, name, owner, code) => ({ vipServerId: id, name, playing: 2, maxPlayers: 10, owner: { id: owner, name: owner === ME ? "me" : "zoe" }, ...(code ? { accessCode: code } : {}) });
  const mine = { id: 91, name: "My base", active: true, link: "https://www.roblox.com/share?code=aa11&type=Server", joinCode: "aa11", game: { id: 50, name: "Tower Climb", rootPlace: { id: PLACE } },
    subscription: { active: true, expired: false, expirationDate: day(20), price: 100, canRenew: true }, permissions: { friendsAllowed: true, users: [{ id: 31, name: "kim", displayName: "Kim" }, { id: 32, name: "lou", displayName: "Lou" }] } };
  const sent = [], asked = [], headshots = []; let hold;
  const r = roblox({
    "https://games.roblox.com/v1/games/*/private-servers*": { data: [row(91, "My base", ME, "code-mine-1234"), row(92, "Zoe's place", 40, "code-zoe-12345"), row(93, "Old one", 41)], nextPageCursor: null },
    "https://games.roblox.com/v1/vip-servers/*": async (q) => {
      if (q.method() === "GET") return { json: mine };
      const body = JSON.parse(q.postData()); sent.push([q.method(), new URL(q.url()).pathname, body]);
      if ("active" in body && !("price" in body)) mine.active = body.active;
      if ("friendsAllowed" in body) mine.permissions.friendsAllowed = body.friendsAllowed;
      if (body.usersToRemove) mine.permissions.users = mine.permissions.users.filter((u) => !body.usersToRemove.includes(u.id));
      if (body.name) mine.name = body.name;
      await hold; return { json: mine };
    },
    "https://friends.roblox.com/v1/users/*/friends*": { data: Array.from({ length: 8 }, (_, i) => ({ id: 60 + i })) },
    "https://thumbnails.roblox.com/v1/users/avatar-headshot*": (q) => { const ids = new URL(q.url()).searchParams.get("userIds").split(","); headshots.push(...ids); return { json: { data: ids.map((i) => ({ targetId: +i, state: "Blocked" })) } }; },
    "https://gamejoin.roblox.com/v1/join-game-instance*": (q) => { asked.push(JSON.parse(q.postData()).gameId); return { json: { status: 2, joinScript: { DataCenterId: 0, MachineAddress: "128.116.44.1" } } }; },
  });
  const page = await b.page(`/games/${PLACE}/Tower`, gamePage(), r.routes);
  const names = () => page.locator("#rx-private > li:not([data-rx-leaving])").evaluateAll((l) => l.map((e) => e.dataset.pid).join());
  const dialog = (at = page) => at.getByRole("alertdialog"), wait = (ms) => page.waitForTimeout(ms);
  await page.click("#tab"); await page.waitForSelector("#rx-list > li");

  // regions
  const tall = await cardHeights(page); check("the height kept for a card with a region is a card's", tall[0] === tall[1], tall);
  await wait(4200);
  check("cards on screen are asked slowly, one by one", asked.length >= 2 && asked.length <= 4 && new Set(asked).size === asked.length, asked);
  check("the answer stands on the card", await page.locator("#rx-list .rx-rg-val").count() >= 1);
  const before = asked.length;
  await page.click("#rx-rg-all"); await wait(2000); await page.click("#rx-rg-stop"); await wait(300);
  check("Show regions can be stopped", /Stopped after \d+ of \d+/.test(await page.locator(".rx-rgmsg").textContent()) && asked.length > before && asked.length < before + 5, asked.length);
  await b.set({ "servers.regionAuto": false }); await wait(300);
  await page.click("#rx-rg-all"); await wait(300); await b.set({ "servers.region": false }); await wait(400);
  const off = asked.length; await wait(2500);
  check("switched off: the bar is gone and nothing more is asked", asked.length === off && await page.locator("#rx-region-bar").count() === 0, [off, asked.length]);
  await b.set({ "servers.region": true }); await page.waitForSelector("#rx-rg-all");

  // private servers
  check("nothing about private servers before the button", !r.calls.some((c) => c.includes("private")) && await page.locator("#rx-private").count() === 0);
  await page.click("#rx-priv-btn"); await page.waitForSelector("#rx-private > li"); await wait(900);
  check("three servers, your own with a renewal line", await names() === "91,92,93" && /R\$ 100 a month · Renews on /.test(await page.locator('[data-pid="91"] .rx-renew').textContent()));
  check("friends' faces: five and a number", await page.locator('[data-pid="91"] .rx-psf .k-av').count() === 5 && headshots.join() === "60,61,62,63,64" && /\+3/.test(await page.locator('[data-pid="91"] .rx-psf').textContent()));
  if (shots) await page.screenshot({ path: `${shots}/private.png`, fullPage: true });
  const more = async (pid, item) => { await page.locator(`[data-pid="${pid}"]`).getByRole("button", { name: "More for this server" }).click(); await press(page.getByRole("menuitem", { name: item })); await wait(500); };
  await more(92, "Pin to top"); check("pinned goes first", await names() === "92,91,93", await names());
  await more(93, "Hide"); check("hidden goes away", await names() === "92,91" && /1 hidden/.test(await page.locator("#rx-show-hidden").textContent()));
  const kept = await b.worker.evaluate(async () => Object.entries(await chrome.storage.local.get(null)).filter(([k]) => /private/.test(k)));
  check("saved for this account only", kept.length === 1 && kept[0][0].endsWith(`@${ME}`), kept);

  const tick = page.locator('[data-pid="91"] .rx-psq').getByRole("checkbox").first();
  await tick.evaluate((e) => e.click()); await wait(400);
  check("a script-made click on a tick asks nothing", await dialog().count() === 0 && sent.length === 0);
  await tick.click(); await wait(700);
  if (shots && !await dialog().count()) await page.screenshot({ path: `${shots}/private-confirm.png` });
  await dialog().waitFor({ timeout: 3000 });
  if (shots) { await wait(300); await page.screenshot({ path: `${shots}/private-confirm.png` }); }
  await page.keyboard.press("Escape"); await wait(500);
  check("No: nothing is sent and the tick is back", sent.length === 0 && await tick.isChecked());
  await tick.click(); await dialog().getByRole("button", { name: "Turn off" }).click(); await wait(900);
  check("Yes: one request, and the row says Inactive", sent.length === 1 && sent[0][2].active === false && /Inactive/.test(await page.locator('[data-pid="91"]').textContent()) && !await tick.isChecked(), sent);

  await page.getByRole("button", { name: /Saved links/ }).click(); await page.fill("#rx-link-in", "https://evil.example/x"); await page.click("#rx-link-save"); await wait(200);
  check("only Roblox links are saved", await page.locator("#rx-saved-links li").count() === 0);
  await page.fill("#rx-link-in", "https://www.roblox.com/share?code=bb22cc33&type=Server"); await page.fill("#rx-link-name", "Club"); await page.click("#rx-link-save"); await wait(500);
  check("a link is saved with its name, the form is empty", /Club/.test(await page.locator("#rx-saved-links li").textContent()) && await page.inputValue("#rx-link-in") === "");
  const unsave = page.getByRole("button", { name: /Remove this saved link/ }), left = () => page.locator("#rx-saved-links li:not([data-rx-leaving])").count();
  await unsave.click(); await press(dialog().getByRole("button", { name: "Cancel" })); await wait(600); check("removing a saved link asks first, Cancel keeps it", await left() === 1);
  await unsave.click(); await dialog().getByRole("button", { name: "Remove" }).click(); await wait(900); check("after the yes it is gone", await left() === 0);
  await page.locator('[data-pid="92"] .rx-go').click(); await wait(700);
  check("Join opens that private server", launched.length === 1 && target(launched[0]) === "private code-zoe-12345", launched.map(target));
  await page.close();

  // the overview
  sent.length = 0; mine.active = true;
  const two = await b.page("/private-server/configure/91", `<!doctype html><html><head><meta name="user-data" data-userid="${ME}" data-name="me"><title>m</title></head><body class="rbx-body dark-theme" style="background:#121215;color:#fff;font-family:sans-serif"><div id="content" style="width:970px;margin:40px auto"><p>Roblox's own form</p></div></body></html>`, r.routes);
  await two.waitForSelector("#rx-ps [data-do]"); await two.waitForTimeout(700);
  if (shots) await two.screenshot({ path: `${shots}/private-overview.png`, fullPage: true });
  await two.evaluate(() => document.querySelector("#rx-ps").shadowRoot.querySelector('[data-uid="31"] [data-do]').click()); await two.waitForTimeout(300);
  check("a script-made Remove does nothing", await dialog(two).count() === 0 && sent.length === 0);
  await two.click('[data-uid="31"] [data-do="remove"]'); await dialog(two).getByRole("button", { name: "Remove" }).click(); await two.waitForTimeout(800);
  check("Remove: asked, sent once, and Kim is gone", sent.length === 1 && sent[0][2].usersToRemove?.[0] === 31 && await two.locator('[data-uid="31"]').count() === 0, sent);
  let answer; hold = new Promise((go) => { answer = go; });
  await two.click('[data-do="friends"]'); await dialog(two).getByRole("button", { name: "Stop friends" }).click(); await soon(() => sent.length, (n) => n === 2);
  await two.evaluate(() => history.pushState(null, "", "/upgrades/robux")); await two.waitForSelector("#rx-ps", { state: "detached" }); answer();
  const late = two.getByRole("status").filter({ hasText: "Private server My base" }); await late.waitFor({ timeout: 5000 }).catch(() => {});
  check("left before Roblox answered: the next page still says what became of it, and of which server", sent.length === 2 && await late.count() === 1 && /^Saved\./.test(await late.textContent()), sent);
  await two.goBack();
  mine.subscription.active = false; await two.reload(); await two.waitForSelector('#rx-ps [data-do="renew"]'); await two.waitForTimeout(500); sent.length = 0;
  await two.click('[data-do="renew"]'); await dialog(two).waitFor();
  check("a renewal names Roblox's price", /R\$ 100/.test(await dialog(two).textContent()));
  await two.keyboard.press("Escape"); await two.waitForTimeout(400);
  check("and No pays nothing", sent.length === 0);
  mine.subscription = { ...mine.subscription, active: true, price: null }; await two.reload(); await two.waitForSelector("#rx-ps .facts"); await two.waitForTimeout(500);
  const facts = await two.locator("#rx-ps .facts").innerText(); check("no price from Roblox: unknown, not free", /Unknown/.test(facts) && !/free/i.test(facts), facts);
  const three = await b.page(`/games/${PLACE}/Tower`, gamePage(), r.routes); await three.click("#tab"); await three.waitForSelector("#rx-priv-btn"); await three.click("#rx-priv-btn");
  const line = three.locator('[data-pid="91"] .rx-renew', { hasText: "Renews on" }); await line.waitFor(); check("in the list too", /^Price unknown/.test(await line.textContent()), await line.textContent()); await three.close();
  await b.set({ "servers.privateManage": false }); await two.waitForTimeout(500);
  check("read-only without a reload", !await two.locator('[data-do="remove"]').first().isVisible().catch(() => false) && !await two.locator('[data-do="renew"]').isVisible());
  await b.set({ "streamer.preset": "streaming" }); await two.waitForTimeout(500);
  check("streamer mode hides the whole overview, its text too", await two.locator("#rx-ps .ps").evaluate((e) => getComputedStyle(e).visibility) === "hidden");
  check("no other request of ours, no page errors", !ours(b).length && !b.errors.filter((e) => !foreign(e)).length, { leaks: ours(b), errors: b.errors });
} finally { await b.close(); end(); }
