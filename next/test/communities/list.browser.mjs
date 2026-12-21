// The Communities list and leaving several: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/communities/list.browser.mjs
// Breaks if: a folder or its order is lost on reload, rows of Roblox are moved in the page, an owned community is offered, anything is sent before the
// confirm or after Cancel, a script's click works, or a run sends something twice.
import { answer, press, put, run, sameAs, stored, until } from "./kit.mjs";
import { listPage, ME, routes } from "./mocks.mjs";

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
    const go = win.getByRole("button", { name: "Leave selected…" });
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
