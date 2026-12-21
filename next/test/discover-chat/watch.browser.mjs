// The Watch row on an item page. See world.mjs for how to run it.
// Breaks if: a script's click watches something, the target is not checked, or the other account's list changes.
import { doc, ME, OTHER, put, run, stored, until } from "./world.mjs";
import { hat, routes } from "../items/world.mjs";

const KEY = `rx.nt.items@${ME}`, body = `<div id="content"><div class="item-details-name-row"><h1>Blue hat</h1></div><div id="item-details" class="item-details">Item</div><div id="asset-resale-data-container"><h3>Price chart</h3></div></div>`;
await run("watch", { "notify.items": true }, async (b, check) => {
  await put(b, { [`rx.nt.items@${OTHER}`]: [{ id: 9, type: "Asset", name: "Theirs", target: null, added: 1 }] });
  const page = await b.page("/catalog/5/Blue-hat", doc(body), { ...routes(hat), "https://*.roblox.com/*": { data: [] } });
  const on = page.getByRole("switch", { name: "Watch this item" }); await on.waitFor();
  await on.evaluate((e) => e.click()); await page.waitForTimeout(300); check("a script's click watches nothing", !(await stored(b, KEY))?.length);
  await on.click(); const [w] = await until("saved", async () => (await stored(b, KEY))?.length && stored(b, KEY));
  check("this item, any drop", w.id === 5 && w.type === "Asset" && w.name === "Blue hat" && w.target === null, w);
  const price = page.getByLabel("Alert at or below (R$)");
  await price.fill("abc"); await page.keyboard.press("Enter"); await page.getByText("Enter a whole number of Robux").waitFor(); check("a wrong price is refused, not saved as any drop", (await stored(b, KEY))[0].target === null);
  await price.fill("50"); await page.keyboard.press("Enter"); await until("target", async () => (await stored(b, KEY))[0].target === 50); check("target saved", true);
  await on.click(); await until("stopped", async () => !(await stored(b, KEY)).length); check("the other account's list is untouched", (await stored(b, `rx.nt.items@${OTHER}`)).length === 1);
});
