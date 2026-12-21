// Creator dashboard: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/communities/creator.browser.mjs
// Breaks if: plain /my/account asks something, the link does not open it or opens it again after a reload, a private game has no mark, an unknown number is
// drawn as 0, a payout looks like income, or anything but reads is sent.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { accountPage, routes } from "./mocks.mjs";

const b = await openBrowser();
try {
  const log = [], writes = [], all = routes(log, writes);
  const plain = await b.page("/my/account", accountPage, all);
  await plain.waitForTimeout(800);
  assert.deepEqual(log.filter((l) => /develop|economy|transaction/.test(l)), []); await plain.close();

  const page = await b.page("/my/account?roxtra=creator#!/info", accountPage, all), win = page.locator("dialog[open]").first();
  await win.getByText("Zulu Obby").waitFor();
  assert.equal(new URL(page.url()).search, "", "a reload does not open it again"); assert.equal(new URL(page.url()).hash, "#!/info");
  const cells = await win.locator(".k-rw").evaluateAll((l) => l.map((r) => [...r.children].map((c) => c.innerText.trim())));
  assert.match(cells[0][0], /Zulu Obby/); assert.equal(cells[0][1], "12"); assert.match(cells[1][0], /Alpha Tycoon\s*Private/); assert.equal(cells[1][1], "–", "unknown is not 0");
  await win.getByText("so the totals are too low").waitFor();

  await win.getByRole("tab", { name: "Money" }).click();
  await win.locator(".tile", { hasText: "Creator income" }).getByText("R$ 150").first().waitFor({ state: "attached" });
  await win.getByLabel("Owner").first().click(); await page.getByRole("option", { name: "Robin" }).or(page.getByRole("menuitemradio", { name: "Robin" })).first().click();
  await win.getByRole("tab", { name: "Money" }).click();
  await win.locator(".tile", { hasText: "Community funds" }).getByText("R$ 12,345").first().waitFor({ state: "attached" });
  await win.getByLabel("Kind").first().click(); await page.getByRole("option", { name: "Payouts", exact: true }).or(page.getByRole("menuitemradio", { name: "Payouts", exact: true })).first().click();
  await win.getByText("-R$ 70").waitFor();
  assert.deepEqual(log.filter((l) => !/^(GET|OPTIONS) /.test(l)), []); assert.deepEqual(writes, []);
  await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  assert.deepEqual(b.leaks, []); assert.deepEqual(b.errors, []);
  console.log("creator: ok");
} finally { await b.close(); }
