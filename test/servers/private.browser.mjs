// Private servers and regions on a game page, and the overview on Roblox's configure page:  node build.mjs --test && RX_OUT=dist-test node test/servers/private.browser.mjs
// Breaks if: a tick acts without a yes, what became of a change is lost with the page, a script-made click acts, a hidden server stays, Undo loses a pin or a link's place, name or date, a lookup runs for a full server, a renewal is sent, a price
// Roblox did not send reads as free, the summary or its link stays as it was before a change in Roblox's own form, the height kept for a card leaves out its region line, or a card grows when that line comes late.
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
  check("Show regions can be stopped", await page.locator("#rx-rg-stop").isHidden() && /\d/.test(await page.locator(".rx-rgmsg").textContent()) && asked.length > before && asked.length < before + 5, asked.length);
  await b.set({ "servers.regionAuto": false }); await wait(300);
  await page.click("#rx-rg-all"); await wait(300); await b.set({ "servers.region": false }); await wait(400);
  const off = asked.length; await wait(2500);
  check("switched off: the bar is gone and nothing more is asked", asked.length === off && await page.locator("#rx-region-bar").count() === 0, [off, asked.length]);
  await b.set({ "servers.region": true }); await page.waitForSelector("#rx-rg-all");

  // private servers
  check("nothing about private servers before the button", !r.calls.some((c) => c.includes("private")) && await page.locator("#rx-private").count() === 0);
  await page.click("#rx-priv-btn"); await page.waitForSelector("#rx-private > li"); await wait(900);
  check("three servers, your own with a renewal line", await names() === "91,92,93" && /R\$ 100\b.*20\d\d/.test(await page.locator('[data-pid="91"] .rx-renew').textContent()));
  const faces = await page.locator('[data-pid="91"] .rx-psf .k-av').count();
  check("friends' faces: the first few, only their pictures are asked for, and how many more there are", faces > 0 && faces < 8 && headshots.join() === Array.from({ length: faces }, (_, i) => 60 + i).join() && new RegExp(`\\b${8 - faces}\\b`).test(await page.locator('[data-pid="91"] .rx-psf').textContent()), [faces, headshots]);
  if (shots) await page.screenshot({ path: `${shots}/private.png`, fullPage: true });
  const more = async (pid, item) => { await page.locator(`[data-pid="${pid}"]`).getByRole("button", { name: "More for this server" }).click(); await press(page.getByRole("menuitem", { name: item })); await wait(500); };
  await more(92, "Pin to top"); check("pinned goes first", await names() === "92,91,93", await names());
  const said = (text) => page.locator(".k-ts", { has: page.getByText(text, { exact: true }) }), undo = async (text) => { await press(said(text).getByRole("button", { name: "Undo" })); await wait(700); };
  await more(93, "Hide"); check("hidden goes away, and the message doesn't name it", await names() === "92,91" && /1 hidden/.test(await page.locator("#rx-show-hidden").textContent()) && await said("Server hidden").count() === 1);
  if (shots) await page.screenshot({ path: `${shots}/private-hidden.png`, fullPage: true });
  await undo("Server hidden"); check("Undo: back in its place", await names() === "92,91,93" && await page.locator("#rx-show-hidden").isHidden(), await names());
  await more(92, "Hide"); await undo("Server hidden"); check("Undo after hiding a pinned one: pinned as before", await names() === "92,91,93" && /Pinned/.test(await page.locator('[data-pid="92"]').textContent()), await names());
  await more(93, "Hide");
  const kept = await b.worker.evaluate(async () => Object.entries(await chrome.storage.local.get(null)).filter(([k]) => /private/.test(k)));
  check("saved for this account only", kept.length === 1 && kept[0][0].endsWith(`@${ME}`), kept);

  const tick = page.locator('[data-pid="91"]').getByRole("switch", { name: "Active" });
  await tick.evaluate((e) => e.click()); await wait(400);
  check("a script-made click on a switch asks nothing", await dialog().count() === 0 && sent.length === 0);
  await tick.click(); await wait(700);
  if (shots && !await dialog().count()) await page.screenshot({ path: `${shots}/private-confirm.png` });
  await dialog().waitFor({ timeout: 3000 });
  if (shots) { await wait(300); await page.screenshot({ path: `${shots}/private-confirm.png` }); }
  await page.keyboard.press("Escape"); await wait(500);
  check("No: nothing is sent and the switch is back", sent.length === 0 && await tick.isChecked());
  await tick.click(); await dialog().getByRole("button", { name: "Turn off" }).click(); await wait(900);
  check("Yes: one request, and the row says Inactive", sent.length === 1 && sent[0][2].active === false && /Inactive/.test(await page.locator('[data-pid="91"]').textContent()) && !await tick.isChecked(), sent);

  await page.getByRole("button", { name: /Saved links/ }).click(); await page.fill("#rx-link-in", "https://evil.example/x"); await page.click("#rx-link-save"); await wait(200);
  check("only Roblox links are saved", await page.locator("#rx-saved-links li").count() === 0);
  await page.fill("#rx-link-in", "https://www.roblox.com/share?code=bb22cc33&type=Server"); await page.fill("#rx-link-name", "Club"); await page.click("#rx-link-save"); await wait(500);
  check("a link is saved with its name, the form is empty", /Club/.test(await page.locator("#rx-saved-links li").textContent()) && await page.inputValue("#rx-link-in") === "");
  await page.fill("#rx-link-in", "https://www.roblox.com/share?code=dd44ee55&type=Server"); await page.click("#rx-link-save"); await wait(500);
  const links = page.locator("#rx-saved-links li:not([data-rx-leaving])"), stored = () => b.worker.evaluate(async (k) => JSON.stringify((await chrome.storage.local.get(k))[k].links), `roxtra.servers.private@${ME}`), both = await stored();
  await links.last().getByRole("button", { name: "Remove this saved link" }).click(); await wait(700);
  check("a saved link goes at once, and the message doesn't name it", await links.count() === 1 && !/bb22cc33/.test(await stored()) && await said("Link removed").count() === 1 && await dialog().count() === 0);
  if (shots) await page.screenshot({ path: `${shots}/private-link-removed.png`, fullPage: true });
  await undo("Link removed"); check("Undo brings it back with its place, name and date", await stored() === both && /Club/.test(await links.last().textContent()) && await links.count() === 2, [both, await stored()]);
  await page.locator('[data-pid="92"] .rx-go').click(); await wait(700);
  check("Join opens that private server", launched.length === 1 && target(launched[0]) === "private code-zoe-12345", launched.map(target));
  await page.close();

  // the overview
  sent.length = 0; mine.active = true;
  const two = await b.page("/private-server/configure/91", `<!doctype html><html><head><meta name="user-data" data-userid="${ME}" data-name="me"><title>m</title></head><body class="rbx-body dark-theme" style="background:#121215;color:#fff;font-family:sans-serif"><div id="content" style="width:970px;margin:40px auto"><p>Roblox's own form</p><button id="theirs">Save</button></div></body></html>`, r.routes);
  await two.waitForSelector("#rx-ps [data-do]"); await two.waitForTimeout(700);
  if (shots) await two.screenshot({ path: `${shots}/private-overview.png`, fullPage: true });
  await two.evaluate(() => document.querySelector("#rx-ps").shadowRoot.querySelector('[data-uid="31"] [data-do]').click()); await two.waitForTimeout(300);
  check("a script-made Remove does nothing", await dialog(two).count() === 0 && sent.length === 0);
  await two.click('[data-uid="31"] [data-do="remove"]'); await dialog(two).getByRole("button", { name: "Remove" }).click(); await two.waitForTimeout(800);
  check("Remove: asked, sent once, and Kim is gone", sent.length === 1 && sent[0][2].usersToRemove?.[0] === 31 && await two.locator('[data-uid="31"]').count() === 0, sent);
  // Roblox's own form below saves without a reload, and tells us nothing
  await b.ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: "https://www.roblox.com" });
  const old = { name: mine.name, link: mine.link }, head = () => two.locator("#rx-ps section").innerText(), clip = () => two.evaluate(() => navigator.clipboard.readText());
  Object.assign(mine, { name: "My castle", link: old.link.replace("aa11", "cc33") }); await press(two.locator('[data-do="copy"]'));
  const copied = await soon(clip, (t) => /share/.test(t)); check("a new link made in Roblox's form: Copy gives that one, and the summary follows", /code=cc33/.test(copied) && /My castle/.test(await soon(head, (t) => /castle/.test(t))), [copied, await head()]);
  Object.assign(mine, old, { active: false }); await two.click("#theirs");
  check("a press in Roblox's form: a moment later the summary shows what is true now", /My base/.test(await soon(head, (t) => /Inactive/.test(t))) && /Inactive/.test(await head()), await head());
  mine.active = true; await two.click("#theirs"); await soon(head, (t) => !/Inactive/.test(t));
  let answer; hold = new Promise((go) => { answer = go; });
  await two.click('[data-do="friends"]'); await dialog(two).getByRole("button").last().click(); await soon(() => sent.length, (n) => n === 2);
  await two.evaluate(() => history.pushState(null, "", "/upgrades/robux")); await two.waitForSelector("#rx-ps", { state: "detached" }); answer();
  const late = two.getByRole("status").filter({ hasText: "Private server My base" }); await late.waitFor({ timeout: 5000 }).catch(() => {});
  check("left before Roblox answered: the next page still says what became of it, and of which server", sent.length === 2 && await late.count() === 1 && /^Saved\./.test(await late.textContent()), sent);
  await two.goBack();
  mine.subscription.active = false; await two.reload(); await two.waitForSelector('#rx-ps [data-do="renew"]'); await two.waitForTimeout(500); sent.length = 0;
  await two.click('[data-do="renew"]'); await dialog(two).waitFor();
  check("a renewal names Roblox's price", /R\$ 100/.test(await dialog(two).textContent()));
  await two.keyboard.press("Escape"); await two.waitForTimeout(400);
  check("and No pays nothing", sent.length === 0);
  mine.subscription = { ...mine.subscription, active: true, price: null }; await two.reload(); await two.waitForSelector("#rx-ps h2"); await two.waitForTimeout(500);
  const facts = await two.locator("#rx-ps section").innerText(); check("no price from Roblox: unknown, not free", /Unknown/.test(facts) && !/free/i.test(facts), facts);
  const three = await b.page(`/games/${PLACE}/Tower`, gamePage(), r.routes); await three.click("#tab"); await three.waitForSelector("#rx-priv-btn"); await three.click("#rx-priv-btn");
  const line = three.locator('[data-pid="91"] .rx-renew', { hasText: /20\d\d/ }); await line.waitFor(); const words = await line.textContent(); check("in the list too", /unknown/i.test(words) && !/free|R\$/i.test(words), words); await three.close();
  // the dice asked for the list, so the first cards are drawn before the region file is here
  const four = await b.page(`/games/${PLACE}/Tower`, gamePage(), r.routes), lists = r.count("/servers/Public"); await four.click("#rx-quick-rand"); await soon(() => r.count("/servers/Public"), (n) => n > lists); await soon(() => four.locator("#rx-quick-rand").isEnabled(), Boolean);
  await four.evaluate(() => { const card = () => document.querySelector("#rx-servers")?.shadowRoot.querySelector("#rx-list > li")?.offsetHeight; new MutationObserver(() => { window.first ??= card(); }).observe(document, { childList: true, subtree: true }); });
  await four.click("#tab"); await four.waitForSelector("#rx-list .rx-region"); const grown = await four.locator("#rx-list > li").first().evaluate((e) => [window.first, e.offsetHeight]);
  check("a card has the room for its region line from the start", grown[0] === grown[1], grown); await four.close();
  await b.set({ "servers.privateManage": false }); await two.waitForTimeout(500);
  check("read-only without a reload", !await two.locator('[data-do="remove"]').first().isVisible().catch(() => false) && !await two.locator('[data-do="renew"]').isVisible());
  await b.set({ "streamer.preset": "streaming" }); await two.waitForTimeout(500);
  check("streamer mode hides the whole overview, its text too", await two.locator("#rx-ps section").evaluate((e) => getComputedStyle(e).visibility) === "hidden");
  check("no other request of ours, no page errors", !ours(b).length && !b.errors.filter((e) => !foreign(e)).length, { leaks: ours(b), errors: b.errors });
} finally { await b.close(); end(); }
