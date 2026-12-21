// The Communities list and leaving several: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/communities/list.browser.mjs
// Breaks if: a folder or its order is lost on reload, rows of Roblox are moved in the page, an owned community is offered, anything is sent before the
// confirm or after Cancel, a script's click works, or a run sends something twice.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { listPage, ME, routes } from "./mocks.mjs";

const b = await openBrowser({ settings: { "groups.bulkLeave": true } });
try {
  const log = [], writes = [], all = routes(log, writes);
  let page = await b.page("/communities", listPage, all);
  const rows = () => page.$$eval(".groups-list-items-container>div:last-child>div>*", (l) => l.filter((x) => x.offsetHeight).sort((x, y) => x.getBoundingClientRect().y - y.getBoundingClientRect().y).map((x) => x.querySelector(".groups-list-item-name")?.textContent ?? x.className));
  await page.locator(".rx-gl-pin").first().waitFor({ state: "attached" });
  assert.deepEqual((await rows()).filter((x) => !/^rx/.test(x)).slice(0, 4), ["Redwing Works", "Lantern", "Kettle", "Suite X"], "Roblox's order at first");
  const dom = () => page.$$eval(".groups-list-item .groups-list-item-name", (l) => l.map((x) => x.textContent));
  const before = await dom();

  // your order from the keyboard, kept after a reload, and Roblox's own nodes stay where they were
  await page.locator('a.groups-list-item[href*="/604/"]').focus();
  await page.keyboard.press("Alt+ArrowUp");
  await page.waitForFunction(() => { const y = (id) => document.querySelector(`a.groups-list-item[href*="/${id}/"]`).getBoundingClientRect().y; return y(604) < y(603); });
  assert.deepEqual(await dom(), before);
  const stored = await b.worker.evaluate(async (k) => (await chrome.storage.local.get(k))[k], `rx.groups.org@${ME}`);
  assert.equal(stored.v, 1); assert.ok(stored.top.indexOf(604) < stored.top.indexOf(603));
  await page.close();
  page = await b.page("/communities", listPage, all);
  await page.waitForFunction(() => { const y = (id) => document.querySelector(`a.groups-list-item[href*="/${id}/"]`).getBoundingClientRect().y; return y(604) < y(603); });

  // leaving
  const open = page.locator("#rx-gx-leave button");
  await open.waitFor();
  await page.evaluate(() => document.querySelector("#rx-gx-leave").shadowRoot.querySelector("button").click());
  await page.waitForTimeout(300);
  assert.equal(await page.locator("dialog[open]").count(), 0, "a script's click opens nothing");
  await open.click();
  const win = page.locator("dialog[open]").first();
  await win.getByText("Kettle").waitFor();
  assert.equal(await win.getByText("Robin").count(), 0, "owned: not offered");
  await win.getByText("Kettle").click(); await win.getByText("Lantern").click();
  await win.getByRole("button", { name: "Leave selected…" }).click();
  const ask = page.locator("dialog[open]").last();
  await ask.getByText("Kettle (id 603)").waitFor(); await ask.getByText("Lantern (id 602)").waitFor();
  await ask.getByRole("button", { name: "Cancel" }).click();
  await page.waitForTimeout(300);
  assert.deepEqual(writes, [], "nothing before the confirm");
  await win.getByText("2 of 4 selected").waitFor();
  await win.getByRole("button", { name: "Leave selected…" }).click();
  await page.locator("dialog[open]").last().getByRole("button", { name: "Leave 2 communities" }).click();
  await win.getByText("Left 2 of 2.").waitFor({ timeout: 10_000 });
  assert.deepEqual(writes, [`DELETE /v1/groups/603/users/${ME}`, `DELETE /v1/groups/602/users/${ME}`]);
  assert.deepEqual(b.leaks, []); assert.deepEqual(b.errors, []);
  console.log("list: ok");
} finally { await b.close(); }
