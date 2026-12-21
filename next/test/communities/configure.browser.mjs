// Community tools on the Configure page: node next/build.mjs --test && RX_OUT=dist-next-test node next/test/communities/configure.browser.mjs
// Breaks if: something is asked before the card is opened, bulk works without its tick, you, the owner or a higher rank can be picked, the confirm leaves
// out a name, or anything is sent without it.
import { answer, flip, press, run, sameAs, until } from "./kit.mjs";
import { configPage, GID, routes } from "./mocks.mjs";

await run("configure", { "groups.configBulk": true }, async (b, check, step) => {
  const same = sameAs(check), log = [], writes = [];
  let page, box, ask, head;
  const button = (name) => box.getByRole("button", { name }), some = /^DELETE \/v1\/groups\/609\/users\/1[234]$/;
  /** A new page: every step starts with the same five members. */
  const open = async () => {
    const old = page;
    page = await b.page(`/communities/configure?id=${GID}#!/members`, configPage, routes(log, writes)); box = page.locator("#rx-gc"); ask = page.getByRole("alertdialog"); head = button("Community tools");
    await old?.close(); writes.length = 0; // the new one first: without any tab the browser may end
    await box.waitFor(); await page.waitForTimeout(800);
  };
  const members = async () => { await open(); if (!(await box.getByRole("tab").count())) await press(head); await box.getByText("Cy", { exact: true }).waitFor(); }; // how the card stood is remembered
  /** Everybody who may be picked, up to the confirm window. */
  const pickAll = async () => { await flip(box, "Enable bulk actions", true, "checkbox"); await press(button("Select shown")); await box.getByText("3 selected").waitFor(); await press(button(/^Exile/)); await ask.waitFor(); }; // not me, not the owner

  await step("closed", async () => { await open(); same("closed: nothing asked", log.filter((l) => /groups\/609/.test(l)), []); });

  await step("bulk: tick, names, Cancel", async () => {
    await members();
    check("bulk needs its tick", await button(/^Exile/).isDisabled());
    await pickAll();
    for (const name of ["@ben", "@cy", "@di"]) await ask.getByText(name).waitFor();
    await answer(ask, "Cancel"); await page.waitForTimeout(300);
    same("Cancel sends nothing", writes, []);
  });

  await step("bulk: Stop", async () => {
    await members(); await pickAll();
    await answer(ask, "Exile 3 members");
    await until("the first one is sent", () => writes.length > 0);
    await press(button("Stop"));
    await box.getByText(/not done\.$/).waitFor();
    check("Stop ends it before the last one", writes.length < 3 && writes.every((x) => some.test(x)) && new Set(writes).size === writes.length, writes.join());
  });

  await step("bulk: closing the card", async () => { // it hides Stop: the run ends, and what was done is still said
    await members(); await pickAll();
    await answer(ask, "Exile 3 members");
    await until("the first one is sent", () => writes.length > 0);
    await press(head);
    await box.locator(".bulk").waitFor({ state: "hidden" });
    const n = writes.length;
    await page.getByText(/^Exiled \d of 3.*not done\.$/).filter({ visible: true }).first().waitFor();
    await page.waitForTimeout(1500); // longer than the pause between two
    check("nothing is sent once Stop is out of sight", writes.length === n && n < 3, `${n} -> ${writes.length}`);
  });

  for (const [tab, text] of [["Roles", "Role ID"], ["Audit log", "spammer"], ["Revenue analytics", "Funds"]]) await step(`tab ${tab}`, async () => {
    if (!(await box.getByRole("tab", { name: tab }).filter({ visible: true }).count())) await members();
    await press(box.getByRole("tab", { name: tab })); await box.getByText(text).filter({ visible: true }).first().waitFor();
  });
});
