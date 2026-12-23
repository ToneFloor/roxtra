// The Communities list and leaving several: node build.mjs --test && RX_OUT=dist-test node test/communities/list.browser.mjs
// Breaks if: a folder or its order is lost on reload, rows of Roblox are moved in the page, an owned community is offered, anything is sent before the
// confirm or after Cancel, a script's click works, a run sends something twice, a card changes its height or covers its name on hover, all rows of a long
// list get our parts at once, one moves when they come, or one that Roblox draws anew stays without them.
import { answer, press, put, run, sameAs, stored, until } from "./kit.mjs";
import { listPage, ME, MINE, routes } from "./mocks.mjs";

await run("list", { "groups.bulkLeave": true }, async (b, check, step) => {
  const same = sameAs(check), log = [], writes = [], all = routes(log, writes), ORG = `rx.groups.org@${ME}`, org = () => stored(b, ORG);
  let page;
  const open = async () => { const old = page; page = await b.page("/communities", listPage, all); await old?.close(); /* the new one first: without any tab the browser may end */ await page.locator(".rx-gl-pin").first().waitFor({ state: "attached" }); };
  /** Is row `a` drawn above row `b`? */
  const above = (a, c) => page.waitForFunction(([p, q]) => { const y = (id) => document.querySelector(`a.groups-list-item[href*="/${id}/"]`).getBoundingClientRect().y; return y(p) < y(q); }, [a, c]);
  // what Roblox drew, from top to bottom: our own rows carry data-rx-row ("New folder" stands first, on purpose)
  const rows = () => page.$$eval(".groups-list-items-container>div:last-child>div>*:not([data-rx-row])", (l) => l.filter((x) => x.offsetHeight).sort((x, y) => x.getBoundingClientRect().y - y.getBoundingClientRect().y).map((x) => x.querySelector(".groups-list-item-name")?.textContent ?? x.className));
  const dom = () => page.$$eval(".groups-list-item .groups-list-item-name", (l) => l.map((x) => x.textContent));

  await step("your order from the keyboard", async () => {
    await open();
    same("Roblox's order at first", await rows(), ["Redwing Works", "Lantern", "Kettle", "Suite X"]);
    const before = await dom();
    await page.locator('a.groups-list-item[href*="/604/"]').focus();
    await page.keyboard.press("Alt+ArrowUp");
    await above(604, 603);
    same("Roblox's own rows stay where they are in the page", await dom(), before);
    const now = await org();
    check("it is saved", now?.v === 1 && now.top.includes(603) && now.top.indexOf(604) >= 0 && now.top.indexOf(604) < now.top.indexOf(603), JSON.stringify(now));
    await open(); await above(604, 603);
  });

  await step("pending requests look like Roblox's rows", async () => {
    await b.set({ "groups.pendingRequests": true });
    const p = await b.page("/communities", listPage, { ...all, "https://groups.roblox.com/v1/user/groups/pending": { data: [{ id: 640, name: "Waiting Room" }] }, "https://thumbnails.roblox.com/*": { data: [{ targetId: 640, state: "Completed", imageUrl: "https://tr.rbxcdn.com/640.png" }] } });
    const row = p.locator('a.rx-gx-pend[href*="/640/"]'); await row.locator(".groups-list-item-thumbnail img").waitFor({ state: "attached" });
    same("the name in Roblox's own style", await row.locator(".text-title-medium").innerText(), "Waiting Room"); same("its heading is 16 px", await p.locator(".rx-gx-pendh").evaluate((e) => getComputedStyle(e).fontSize), "16px");
    same("its picture is as big as the others", await row.locator("img").evaluate((e) => [e.offsetWidth, e.offsetHeight]), [48, 48]);
    await p.close(); await b.set({ "groups.pendingRequests": false });
  });

  await step("a folder while the list is sorted by name", async () => { // only that community moves, the others keep Roblox's order in "Your order"
    await put(b, { [ORG]: { v: 1, top: ["fa"], folders: [{ id: "fa", name: "Friends", ids: [], open: true }] }, [`rx.groups.list@${ME}`]: { v: 1, pins: [], sort: "name", ownedFirst: false, compact: false } });
    await open();
    await page.locator(".rx-gx-folder").getByText("Friends", { exact: true }).waitFor();
    await above(603, 602); await page.waitForTimeout(500); // sorted, and the rows have stopped gliding
    const wanted = (await page.$$eval("a.groups-list-item:not([data-rx-row])", (l) => l.map((x) => Number(/\/(\d+)\//.exec(x.getAttribute("href"))[1])))).filter((x) => x !== 604 && x !== 701); // 701 stands in Roblox's own "Primary" list
    const row = page.locator('a.groups-list-item[href*="/604/"]'); await row.hover();
    await press(row.getByRole("button", { name: /folder/i }));
    await press(page.getByRole("menuitemcheckbox", { name: "Friends" }));
    await page.waitForFunction(() => document.querySelector('a.groups-list-item[href*="/604/"]').dataset.rxFold === "fa");
    const now = await org();
    same("it is in the folder", now.folders[0].ids, [604]);
    same("the others: Roblox's order, not the sorted one", now.top.filter((x) => x !== "fa"), wanted);
  });

  await step("the card stays as it is under the pointer", async () => {
    // 603 is yours here: 701 stands in Roblox's own "Primary" list, whose rows get nothing from us
    const LONG = "Kettle and the Very Long Name of a Community That Never Ends", two = listPage.replace(">Kettle<", `>${LONG}<`).replace("<span>603 members</span>", "$& • <span>Owned</span>"), one = two.replace(/<div style="[^"]*"><span>603 members<\/span>.*?<\/div>/, "");
    const mine = routes(log, writes, { "https://groups.roblox.com/v1/users/*/groups/roles*": { data: MINE.map(([id, name, rank, role]) => ({ group: { id, name, memberCount: id }, role: id === 603 ? { id: 255, name: "Owner", rank: 255 } : { id: rank, name: role, rank } })) } });
    check("the stand-in rows are what they should be", two.includes(LONG) && one.length < two.length);
    const own = 'a.groups-list-item[href*="/603/"]', other = 'a.groups-list-item[href*="/602/"]';
    /** What a person sees of one row. */
    const look = (at) => page.$eval(at, (row) => {
      const box = (e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.right, r.bottom].map((n) => Math.round(n * 10) / 10); }, see = (e) => e ? Number(getComputedStyle(e).opacity) : null;
      const info = row.querySelector(".group-list-item-info"), name = info.firstElementChild, over = (e) => e && !(e.getBoundingClientRect().top >= name.getBoundingClientRect().bottom - .5);
      const links = info.querySelector(".rx-gl-links"), tools = info.querySelector(".rx-gl-tools"), lines = [...info.children].filter((e) => e !== name && e !== links && e !== tools);
      const a = links?.getBoundingClientRect(), t = tools.getBoundingClientRect(), i = info.getBoundingClientRect();
      return { row: box(row), name: box(name), links: see(links), lines: lines.map(see), pin: see(tools.querySelector(".rx-gl-pin")), into: see(tools.querySelector(".rx-gl-into")),
        clash: [over(links) && "links on the name", over(tools) && "buttons on the name", a && a.right > t.left && "links under the buttons", a && a.bottom > i.bottom + .5 && "links out of the card"].filter(Boolean) };
    });
    const away = async () => { await page.evaluate(() => document.activeElement?.blur()); await page.mouse.move(900, 600); await page.waitForTimeout(300); };
    const same4 = (what, a, c) => same(what, [c.row, c.name], [a.row, a.name]);
    for (const [kind, html, compact] of [["two lines", two, false], ["one line", one, false], ["compact", two, true]]) {
      await put(b, { [`rx.groups.list@${ME}`]: { v: 1, pins: [], sort: "default", ownedFirst: false, compact } });
      const old = page; page = await b.page("/communities", html, mine); await old?.close();
      await page.locator(`${own} .rx-gl-links`).waitFor({ state: "attached" }); await page.waitForTimeout(600); await page.locator(own).scrollIntoViewIfNeeded(); await away();
      if (compact) check("compact is on", await page.locator(".groups-list-sidebar[data-rx-compact]").count() === 1);
      const rest = await look(own); check(`${kind}: at rest the lines show, the links and buttons do not`, rest.links === 0 && rest.pin === 0 && rest.into === 0 && rest.lines.every((n) => n === 1), JSON.stringify(rest));
      await page.hover(own); await page.waitForTimeout(300);
      const on = await look(own); check(`${kind}: under the pointer the links stand where the lines were`, on.links === 1 && on.pin === 1 && on.into === 1 && on.lines.every((n) => n === 0), JSON.stringify(on));
      same4(`${kind}: the card and its name did not move`, rest, on); same(`${kind}: nothing covers anything`, on.clash, []);
      await page.locator(other).scrollIntoViewIfNeeded(); await away(); const before = await look(other); await page.hover(other); await page.waitForTimeout(300); const now = await look(other);
      check(`${kind}: a community you do not own keeps its lines`, now.links === null && now.pin === 1 && now.lines.every((n) => n === 1), JSON.stringify(now)); same4(`${kind}: and its height`, before, now); same(`${kind}: its buttons cover no name`, now.clash, []);
      await page.locator(own).scrollIntoViewIfNeeded(); await away(); const still = await look(own);
      await page.locator(own).focus(); await page.keyboard.press("Tab"); await page.waitForTimeout(300); // the first thing inside the card
      const key = await look(own); check(`${kind}: the keyboard shows the same`, key.links === 1 && key.pin === 1 && key.lines.every((n) => n === 0) && await page.evaluate((s) => !!document.activeElement.closest(s) && document.activeElement !== document.querySelector(s), own), JSON.stringify(key)); same4(`${kind}: and moves nothing`, still, key);
      await away();
    }
    const was = JSON.stringify(await org());
    await page.locator(own).dragTo(page.locator(other)); await page.waitForTimeout(500); // the links lie in the middle of the card
    check("the card can be dragged by its links, which keep their place in the Tab order, and does not stay open", await page.$eval(`${own} .rx-gl-links span`, (e) => e.tabIndex) === 0 && JSON.stringify(await org()) !== was && (await away(), await look(own)).links === 0, JSON.stringify(await org()));
    const cdp = await b.ctx.newCDPSession(page); // a phone: nothing can hover
    await cdp.send("Emulation.setDeviceMetricsOverride", { width: 900, height: 700, deviceScaleFactor: 1, mobile: true }); await cdp.send("Emulation.setTouchEmulationEnabled", { enabled: true });
    await page.waitForTimeout(300); check("a touch screen", await page.evaluate(() => matchMedia("(hover:none)").matches));
    const touch = await look(own); check("touch: the lines and both buttons show, no link hides under the finger", touch.links === 0 && touch.pin === 1 && touch.into === 1 && touch.lines.every((n) => n === 1) && !touch.clash.length, JSON.stringify(touch));
    check("touch: a hidden link cannot be tapped", await page.$eval(`${own} .rx-gl-links`, (e) => getComputedStyle(e).pointerEvents) === "none");
    await cdp.detach();
    await put(b, { [`rx.groups.list@${ME}`]: { v: 1, pins: [], sort: "default", ownedFirst: false, compact: false } });
  });

  await step("a long list", async () => {
    const long = listPage.replace(/<a class="groups-list-item" href="[^"]*\/604\/x">.*?<\/a>/, (row) => Array.from({ length: 60 }, (_, i) => row.replaceAll("604", String(2000 + i))).join(""));
    const p = await b.page("/communities", long, all), side = p.locator(".groups-list-sidebar"), row = p.locator('a.groups-list-item[href*="/2059/"]'), high = () => side.evaluate((e) => e.scrollHeight);
    await p.locator(".rx-gl-tools").first().waitFor({ state: "attached" }); await p.waitForTimeout(600);
    const n = await p.locator("[data-rx-gl]").count(), was = await high(); check("only the rows on screen have our parts", n > 3 && n < 30, n); check("the last one has none yet", await row.locator(".rx-gl-tools").count() === 0);
    await side.evaluate((e) => { e.scrollTop = e.scrollHeight; }); await row.locator(".rx-gl-tools").waitFor({ state: "attached" }); await p.waitForTimeout(300);
    same("they come and move nothing", await high(), was); same("a row with them is as high as one without", await row.evaluate((e) => e.offsetHeight), await p.locator("a[data-rx-wait]").first().evaluate((e) => e.offsetHeight));
    await row.evaluate((a) => { const c = a.cloneNode(true); c.querySelectorAll("[class^=rx-]").forEach((x) => x.remove()); for (const x of ["data-rx-gl", "style"]) c.removeAttribute(x); a.replaceWith(c); });
    await row.locator(".rx-gl-tools").waitFor({ state: "attached" }); check("a row Roblox draws anew gets them again", true); await p.close();
  });

  await step("leaving two", async () => {
    await open();
    const start = page.locator("#rx-gx-leave button"), win = page.locator("dialog[open]").first(), ask = page.getByRole("alertdialog"), box = (name) => win.getByRole("checkbox", { name, exact: true });
    await start.waitFor();
    await start.evaluate((e) => e.click()); await page.waitForTimeout(500);
    check("a script's click opens nothing", await page.locator("dialog[open]").count() === 0);
    await press(start);
    await box("Kettle").waitFor();
    check("owned: not offered", await win.getByText("Robin").count() === 0);
    for (const name of ["Kettle", "Lantern"]) { await press(box(name)); await until(`${name} is ticked`, async () => await box(name).getAttribute("aria-checked") === "true"); }
    const go = win.getByRole("button", { name: "Leave selected" });
    await press(go);
    await ask.getByText("Kettle (id 603)").waitFor(); await ask.getByText("Lantern (id 602)").waitFor();
    await answer(ask, "Cancel"); await page.waitForTimeout(300);
    same("nothing before the confirm", writes, []);
    await win.getByText("2 of 4 selected").waitFor();
    await press(go);
    await answer(ask, "Leave 2 communities");
    await win.getByText("Left 2 of 2.").waitFor();
    same("each one once, in the order shown", writes, [`DELETE /v1/groups/603/users/${ME}`, `DELETE /v1/groups/602/users/${ME}`]);
  });
});
