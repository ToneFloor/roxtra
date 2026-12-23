// The Requests tab in the built extension, everything mocked: node build.mjs --test && RX_OUT=dist-test node test/home-friends/requests.browser.mjs
// Breaks if: Roblox is asked before the tab is open, a date lands on another person or stays away after Roblox wrote the card anew, a filter hides the wrong request,
// opening the window asks about people who are not on screen, who was answered stays in the panel, or the panel stays when the tab closes.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { closeWelcome, shown as whole } from "../discover-chat/world.mjs";
import { friendRoutes, homeRoutes, request, requestCard, REQUESTS, tabbedPage, steps, wrong } from "./mocks.mjs";

const b = await openBrowser();
try {
  await closeWelcome(b.ctx); // a tab over ours draws no frames, so nothing would fade in or out
  let list = null; // set: what Roblox lists from then on
  const log = [], routes = friendRoutes(log), LIST = "https://friends.roblox.com/v1/my/friends/requests*", first = routes[LIST];
  routes[LIST] = (q) => list ? { json: { data: list, nextPageCursor: null } } : first(q);
  routes["https://users.roblox.com/v1/users/3*"] = (q) => ({ json: { id: Number(q.url().split("/").at(-1)), created: "2015-01-01T00:00:00Z", isBanned: false } });
  routes["https://users.roblox.com/v1/users"] = (q) => { const { userIds } = JSON.parse(q.postData()); return { json: { data: (list ?? REQUESTS).filter((r) => userIds.includes(r.id)).map((r) => ({ id: r.id, name: r.person, displayName: r.person })) } }; };
  const page = await b.page("/users/friends", tabbedPage(), homeRoutes(log, routes));
  const { step, done } = steps("requests", b);
  let names, has, all = [];

  await step("nothing is asked on the Friends tab", async () => {
    await page.locator("#rx-fc-bar").waitFor();
    assert.equal(log.some((l) => l.startsWith("requests")), false, "nothing is asked on the Friends tab");
  });

  await step("dates on the cards", async () => {
    await page.evaluate(() => { location.hash = "#!/friend-requests"; });
    await page.waitForFunction(() => document.querySelectorAll(".rx-rq-sent").length === 4, null, { timeout: 8000 });
    assert.equal(await page.locator("#rx-fc-bar").count(), 0, "the friends bar is gone");
    const sent = await page.$$eval("li.avatar-card", (l) => Object.fromEntries(l.map((e) => [e.id, e.querySelector(".rx-rq-sent").textContent])));
    assert.match(sent[201], /^Sent 1d ago$/); assert.match(sent[202], /^Sent 9d ago$/);
  });

  await step("Roblox writes a card's words anew: its date comes back", async () => {
    await page.evaluate(() => { const words = document.getElementById("201").querySelector(".avatar-card-caption"); words.querySelector(".rx-rq-sent").remove(); words.innerHTML = words.innerHTML; });
    await page.waitForFunction(() => document.getElementById("201").querySelectorAll(".rx-rq-sent").length === 1, null, { timeout: 8000 });
  });

  await step("the friends' cards are still there when the tab opens: only a request without a date asks for the next page", async () => {
    const from = log.length, asked = () => log.slice(from).filter((l) => l.startsWith("requests ")), slow = await b.page("/users/friends", tabbedPage().replace('addEventListener("hashchange",draw)', "window.draw=draw"), homeRoutes(log, routes));
    await slow.locator("#rx-fc-bar").waitFor(); await slow.evaluate(() => { location.hash = "#!/friend-requests"; });
    for (let i = 0; i < 100 && !asked().length; i++) await slow.waitForTimeout(100);
    await slow.waitForTimeout(1000); assert.deepEqual(asked(), ["requests first"]);
    await slow.evaluate(() => window.draw()); await slow.waitForFunction(() => document.querySelectorAll(".rx-rq-sent").length === 4, null, { timeout: 8000 });
    assert.deepEqual(asked(), ["requests first", "requests first", "requests p2"], "it may be newer than the first page we have, so that one again before the next"); await slow.close(); await page.bringToFront();
  });

  await step("names in the panel", async () => {
    await page.getByRole("button", { name: "All requests" }).click();
    names = () => page.locator(".who a").allTextContents(), has = async (want) => { for (let i = 0; i < 40 && (await names()).join() !== want; i++) await page.waitForTimeout(100); assert.equal((await names()).join(), want); };
    await page.locator(".who a").first().waitFor(); assert.equal((await names()).some((n) => /^User \d/.test(n)), false, "no number stands in for a name that is on its way");
    await page.locator(".who a").nth(3).waitFor(); await whole(page.locator(".who a").nth(3));
    all = await names(); assert.equal(all.length, 4); assert.ok(all.every((n) => n && !/^User \d/.test(n)), "names come from the users service: the requests list has none");
  });

  await step("the banned one has a badge, and nobody is asked for twice", async () => {
    await page.locator(".who", { hasText: "banhammer" }).locator(".tags", { hasText: "Banned" }).waitFor({ timeout: 8000 });
    const asked = log.filter((l) => l.startsWith("user ")); assert.equal(asked.length, new Set(asked).size, asked.join());
  });

  await step("hide banned", async () => {
    await page.getByRole("checkbox", { name: "Hide banned" }).click(); await has(all.filter((n) => !/banhammer/.test(n)).join());
  });

  await step("only Roblox Staff", async () => {
    await page.getByRole("button", { name: /^Roblox Staff/ }).click(); await has(all.filter((n) => /popular/.test(n)).join());
  });

  await step("the panel closes with its tab", async () => {
    await page.evaluate(() => { location.hash = "#!/friends"; });
    await page.locator("#rx-fc-bar").waitFor(); await page.waitForTimeout(600);
    const left = page.getByRole("dialog", { name: "All requests" }), n = await left.count();
    // still there: `inert` means it was told to close and its fade never ended, a button that is still there means the change of tab was not noticed, no frames means another tab covers ours
    const why = n ? JSON.stringify({
      inert: await left.first().evaluate((d) => d.inert), button: await page.locator("#rx-friends").count(), tabs: b.ctx.pages().map((p) => p.url().slice(0, 60)),
      frames: await page.evaluate(() => new Promise((ok) => { const t = setTimeout(() => ok(false), 1000); requestAnimationFrame(() => { clearTimeout(t); ok(true); }); })),
      fade: await left.first().evaluate((d) => d.querySelector(".k-wn").getAnimations().map((a) => [a.playState, a.currentTime, a.effect.getTiming().duration])), warnings: b.errors.slice(-3),
    }) : "";
    assert.deepEqual([n, await page.locator(".rx-rq-sent").count()], [0, 0], `the panel closes with its tab. ${why}`);
    assert.equal(log.some((l) => /^POST/.test(l)), false, "reads only");
    assert.deepEqual(wrong(b), []);
  });

  await step("back on the tab: a new person gets a date, and an old date changes", async () => {
    const fresh = request(205, "fresh", 0.25);
    list = [fresh, request(201, "newbie", 0.125), ...REQUESTS.slice(1)];
    // after the page's own listener, which draws the cards
    await page.evaluate((card) => { addEventListener("hashchange", () => document.querySelector("ul.avatar-cards").insertAdjacentHTML("afterbegin", card), { once: true }); location.hash = "#!/friend-requests"; }, requestCard(fresh));
    const date = (id, want) => page.waitForFunction(([i, w]) => document.getElementById(i)?.querySelector(".rx-rq-sent")?.textContent === w, [String(id), want], { timeout: 8000 });
    await date(205, "Sent 6h ago"); await date(201, "Sent 3h ago");
  });

  await step("a second press on All requests closes it", async () => {
    const press = page.getByRole("button", { name: "All requests" }), box = page.getByRole("dialog", { name: "All requests" });
    await page.evaluate(() => { document.getElementById("content").style.marginLeft = "560px"; }); await whole(press); // as on Roblox: beside the panel, not under it
    await press.click(); await box.waitFor(); await whole(box); await press.click(); await box.waitFor({ state: "detached" });
  });

  await step("sixty requests: staff and stars are looked up for the rows that are there, once each", async () => {
    list = Array.from({ length: 60 }, (_, i) => request(3000 + i, `p${i}`, i + 1));
    const from = log.length, roles = () => log.slice(from).filter((l) => l.startsWith("roles ")); let n = -1;
    await page.getByRole("button", { name: "All requests" }).click(); await page.getByText(/^60 of 60\. Checked \d+ of 60 for tags/).waitFor();
    while (n !== roles().length) { n = roles().length; await page.waitForTimeout(1000); }
    const there = await page.locator(".who").count(); assert.ok(there > 0 && n >= there && n < 40, `${n} asked, ${there} rows`); assert.equal(new Set(roles()).size, n);
  });

  await step("answered on Roblox's card while the panel is open: the person leaves it, the search and the place in the list stay", async () => {
    const box = page.getByRole("dialog", { name: "All requests" }), search = box.getByLabel("Search requests"), who = list[12], at = (y) => box.locator(".k-bd").evaluate((e, to) => { if (to) e.scrollTop = to; return e.scrollTop; }, y);
    await page.evaluate((card) => document.querySelector("ul.avatar-cards").insertAdjacentHTML("afterbegin", card), requestCard(who)); await page.waitForFunction((id) => document.getElementById(id)?.querySelector(".rx-rq-sent"), String(who.id));
    await search.fill("p1"); await box.getByText(/^11 of 60\b/).waitFor(); assert.equal(await box.getByRole("link", { name: "p12", exact: true }).count(), 1);
    const place = await at(60); assert.ok(place > 0, "the list scrolls");
    list = list.filter((r) => r !== who); await page.evaluate((id) => document.getElementById(id).remove(), String(who.id)); // Accept or Ignore
    await box.getByText(/^10 of 59\b/).waitFor();
    assert.deepEqual([await box.getByRole("link", { name: "p12", exact: true }).count(), await box.getByRole("link", { name: "p13", exact: true }).count(), await search.inputValue(), await at()], [0, 1, "p1", place]);
  });
  done();
} finally { await b.close(); }
