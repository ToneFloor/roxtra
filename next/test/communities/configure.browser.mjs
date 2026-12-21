// Community tools on the Configure page: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/communities/configure.browser.mjs
// Breaks if: something is asked before the card is opened, bulk works without its tick, you, the owner or a higher rank can be picked, the confirm leaves
// out a name, or anything is sent without it.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { configPage, GID, routes } from "./mocks.mjs";

const b = await openBrowser({ settings: { "groups.configBulk": true } });
try {
  const log = [], writes = [], page = await b.page(`/communities/configure?id=${GID}#!/members`, configPage, routes(log, writes)), box = page.locator("#rx-gc");
  await box.waitFor(); await page.waitForTimeout(800);
  assert.deepEqual(log.filter((l) => /groups\/609/.test(l)), [], "closed: nothing asked");
  await box.getByRole("button", { name: "Community tools" }).click();
  await box.getByText("Cy", { exact: true }).waitFor();
  assert.equal(await box.getByRole("button", { name: /Exile/ }).isDisabled(), true, "bulk needs its tick");
  await box.getByText("Enable bulk actions").click();
  await box.getByRole("button", { name: "Select shown" }).click();
  await box.getByText("3 selected").waitFor(); // not me, not the owner
  await box.getByRole("button", { name: /Exile/ }).click();
  const ask = page.locator("dialog[open]").last();
  for (const name of ["@ben", "@cy", "@di"]) await ask.getByText(name).waitFor();
  await ask.getByRole("button", { name: "Cancel" }).click(); await page.waitForTimeout(300);
  assert.deepEqual(writes, []);
  await box.getByRole("button", { name: /Exile/ }).click();
  await page.locator("dialog[open]").last().getByRole("button", { name: "Exile 3 members" }).click();
  await page.waitForTimeout(300);
  await box.getByRole("button", { name: "Stop" }).click();
  await box.getByText(/not done\.$/).waitFor();
  assert.ok(writes.length >= 1 && writes.length < 3, writes.join()); assert.match(writes[0], /^DELETE \/v1\/groups\/609\/users\/1[234]$/);

  // closing the card hides Stop: the run ends, and what was done is still said
  await box.getByRole("button", { name: "Select shown" }).click();
  await box.getByRole("button", { name: /Exile/ }).click();
  const n = writes.length;
  await page.locator("dialog[open]").last().getByRole("button", { name: /^Exile \d member/ }).click();
  await page.waitForTimeout(300);
  await box.getByRole("button", { name: "Community tools" }).click();
  await page.getByText(/^Exiled \d of \d.*not done\.$/).filter({ visible: true }).first().waitFor();
  assert.equal(writes.length, n + 1, "nothing is sent once Stop is out of sight");
  await box.getByRole("button", { name: "Community tools" }).click();

  for (const [tab, text] of [["Roles", "Role ID"], ["Audit log", "spammer"], ["Revenue analytics", "Funds"]]) { await box.getByRole("tab", { name: tab }).click(); await page.locator("#rx-gc").getByText(text).first().waitFor(); }
  assert.deepEqual(b.leaks, []); assert.deepEqual(b.errors, []);
  console.log("configure: ok");
} finally { await b.close(); }
