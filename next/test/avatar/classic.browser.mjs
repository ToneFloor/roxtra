// The tools around Roblox's own editor: tab row, quick tools, outfits with deleted items.
//   node next/build.mjs --test && RX_OUT=dist-next-test node next/test/avatar/classic.browser.mjs
// Breaks if: a tab is hidden, opening the page changes something, a script's click saves an outfit, a broken outfit is worn without the question, or
// deleted items are sent.
import { asked, asset, avatarPage, GREY, ids, PNG, run, SHOP, until, world, yes } from "./mocks.mjs";

await run("classic tools", {}, async (b, check) => {
  const w = world(), page = await b.page("/my/avatar", avatarPage(), w.routes());
  const side = page.locator("#rx-side");
  await side.getByRole("button", { name: "Save as outfit" }).waitFor();
  const tabs = await page.evaluate(() => { const ul = document.querySelector("#horizontal-tabs"), u = ul.getBoundingClientRect(); return [...ul.children].every((li) => { const r = li.getBoundingClientRect(); return r.right <= u.right + 1 && r.left >= u.left - 1; }) && ul.scrollWidth <= ul.clientWidth + 1; });
  check("every tab is visible in the row", tabs);
  check("opening the page changes nothing", w.sent.length === 0);

  await side.getByRole("button", { name: "Save as outfit" }).evaluate((e) => e.click());
  await page.waitForTimeout(300);
  check("a script's click opens nothing", await side.getByLabel("Outfit name").count() === 0);
  await side.getByRole("button", { name: "Save as outfit" }).click();
  await side.getByLabel("Outfit name").fill("My fit"); await side.getByRole("button", { name: "Save", exact: true }).click();
  await until(page, "the outfit is saved", () => w.sent.length === 1);
  check("save as outfit: one request with the name and what is worn", w.sent[0][0] === "create" && w.sent[0][1].name === "My fit" && ids(w.outfits.at(-1).assets) === "13,50", w.sent);

  await side.getByRole("button", { name: "Update outfit" }).click();
  await side.getByRole("button", { name: /Outfit/ }).or(side.getByRole("combobox")).last().click(); await page.getByRole("option", { name: "Beach look" }).or(page.getByRole("menuitemradio", { name: "Beach look" })).first().click();
  await side.getByRole("button", { name: "Replace it" }).click(); await asked(page).waitFor();
  check("replace asks first and says what is lost", w.sent.length === 1 && /Blue Cap/.test(await asked(page).innerText()));
  await page.keyboard.press("Escape"); await page.waitForTimeout(400);
  check("Escape replaces nothing", w.sent.length === 1);
  await page.close();

  // an outfit with an item Roblox deleted
  const o = world(); o.broken.add(2003); o.gone.add(11);
  o.outfits.push({ ...o.outfits[0], id: 2003, name: "Broken", assets: [asset(11, 11, "Shirt", "[ Content Deleted ]"), SHOP[1]] });
  const p2 = await b.page("/my/avatar", avatarPage({ cards: [[2003, "Broken", GREY, "Outfit"], [2002, "Fine", PNG, "Outfit"]] }), o.routes());
  await p2.locator("[data-rx=outfit-unavailable]").waitFor();
  check("only the broken card has a badge", await p2.locator("[data-rx=outfit-unavailable]").count() === 1);
  await p2.locator('[data-thumbnail-target-id="2003"]').click(); await asked(p2).waitFor();
  check("a press asks, and names what is missing", o.sent.length === 0 && await p2.evaluate(() => !window.worn));
  await yes(p2, "Wear the rest"); await until(p2, "worn", () => o.sent.some(([k]) => k === "wear"));
  check("the deleted item is never sent", ids(o.sent.find(([k]) => k === "wear")[1].assets) === "15", o.sent);
  await p2.locator('[data-thumbnail-target-id="2002"]').click();
  check("a healthy card stays Roblox's own", await p2.evaluate(() => (window.worn ?? []).join()) === "2002");
});
