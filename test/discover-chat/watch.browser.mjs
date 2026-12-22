// The Watch row on an item page. See world.mjs for how to run it.
// Breaks if: a script's click watches something, the target is not checked, or the other account's list changes.
import { doc, ME, OTHER, put, run, shown as whole, stored, until } from "./world.mjs";
import { hat, routes } from "../items/world.mjs";

const KEY = `rx.nt.items@${ME}`, body = `<div id="content"><div class="item-details-name-row"><h1>Blue hat</h1></div><div id="item-details" class="item-details">Item</div><div id="asset-resale-data-container"><h3>Price chart</h3></div></div>`;
await run("watch", { "notify.items": true }, async (b, check, step) => {
  await put(b, { [`rx.nt.items@${OTHER}`]: [{ id: 9, type: "Asset", name: "Theirs", target: null, added: 1 }] });
  const page = await b.page("/catalog/5/Blue-hat", doc(body), { ...routes(hat), "https://*.roblox.com/*": { data: [] } });
  const on = page.getByRole("switch", { name: "Watch this item" }), price = page.getByLabel("Alert at or below (R$)"), mine = async () => (await stored(b, KEY)) ?? [], press = async () => { await on.waitFor(); await whole(on); await on.click(); };
  const watching = async () => { if (!(await mine()).length) await press(); await until("watched", async () => (await mine()).length); await price.waitFor(); await whole(price); };
  await step("a script's click", async () => {
    await on.waitFor(); await on.evaluate((e) => e.click()); await page.waitForTimeout(300); check("a script's click watches nothing", !(await stored(b, KEY))?.length);
  });
  await step("watch", async () => {
    await press(); await until("saved", async () => (await mine()).length); const [w] = await mine();
    check("this item, any drop", w.id === 5 && w.type === "Asset" && w.name === "Blue hat" && w.target === null, w);
  });
  await step("wrong price", async () => {
    await watching(); await price.fill("abc"); await page.keyboard.press("Enter"); await page.getByText("Enter a whole number of Robux").waitFor(); check("a wrong price is refused, not saved as any drop", (await stored(b, KEY))[0].target === null);
  });
  await step("target", async () => {
    await watching(); await price.fill("50"); await page.keyboard.press("Enter"); await until("target", async () => (await stored(b, KEY))[0].target === 50); check("target saved", true);
  });
  await step("stop", async () => {
    await watching(); await press(); await until("stopped", async () => !(await mine()).length); check("the other account's list is untouched", (await stored(b, `rx.nt.items@${OTHER}`)).length === 1);
  });
});
