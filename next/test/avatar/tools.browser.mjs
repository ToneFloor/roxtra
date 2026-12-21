// The ROXTRA tab and its panes.
//   node next/build.mjs --test && RX_OUT=dist-next-test node next/test/avatar/tools.browser.mjs
// Breaks if: the tab keeps an id or link of Roblox's, anything loads before it is opened, a pane shows with its switch off, or a change goes out without
// the confirm.
import { asked, avatarPage, ids, run, until, world, yes } from "./mocks.mjs";

const ALL = { "avatar.multiEquip": true, "avatar.bodyAdvanced": true, "avatar.emotes": true, "avatar.thumbnailCamera": true, "avatar.wearOutfit": true, "avatar.saveOutfit": true, "avatar.studio3d": false };
await run("ROXTRA tab", {}, async (b, check) => {
  let w = world(), page = await b.page("/my/avatar", avatarPage(), w.routes());
  const tab = page.locator("[data-rx=studio-tab]"), pane = page.locator("#rx-av");
  await tab.waitFor();
  check("a tab of its own, without Roblox's id or link", await page.evaluate(() => { const li = document.querySelector(".rx-studio-tab"); return li.textContent.trim() === "ROXTRA" && !li.id && !li.querySelector("[id],[href]") && !li.classList.contains("active"); }));
  check("nothing is read before it is opened", !w.reads.includes("outfits"));
  await tab.evaluate((e) => e.click()); await page.waitForTimeout(300);
  check("a script's click does not open it", await pane.count() === 0);
  await tab.click(); await pane.getByText("Red Cap").first().waitFor();
  check("default switches: four panes", (await pane.getByRole("tab").allInnerTexts()).join("|") === "My avatar|Outfits|Owned items|Thumbnail", await pane.getByRole("tab").allInnerTexts());
  await pane.getByRole("tab", { name: "Outfits" }).click(); await pane.getByText("Beach look").waitFor();
  check("no Wear button by default", await pane.getByRole("button", { name: "Wear", exact: true }).count() === 0);
  await page.locator("#tab-3 a").click(); await until(page, "closed", async () => await pane.count() === 0);
  check("one of Roblox's tabs closes it", await tab.getAttribute("aria-expanded") === "false" && w.sent.length === 0);
  await page.close();

  await b.set(ALL);
  w = world(); page = await b.page("/my/avatar", avatarPage(), w.routes());
  const box = page.locator("#rx-av"), go = async (name) => { await box.getByRole("tab", { name }).click(); };
  await page.locator("[data-rx=studio-tab]").click(); await box.getByRole("tab", { name: "Outfits" }).waitFor();

  await go("Outfits"); await box.locator('[data-outfit="2001"]').getByRole("button", { name: "Wear", exact: true }).click(); await asked(page).waitFor();
  check("Wear asks with what would change", w.sent.length === 0 && /Blue Cap/.test(await asked(page).innerText()));
  await yes(page, "Wear it"); await until(page, "worn", () => ids(w.worn.assets) === "15,51");
  check("only the worn list is sent", w.sent.map(([k]) => k).join() === "wear", w.sent);

  await go("Owned items"); await box.getByLabel("Kind").click(); await page.getByText("Hat", { exact: true }).last().click();
  await box.locator('[data-item="13"]').getByRole("button", { name: "Add to plan" }).click();
  await go("Wear plan"); await box.getByRole("button", { name: "Review and wear" }).click(); await yes(page, /Wear these 3 items/);
  await until(page, "the plan is worn", () => ids(w.worn.assets) === "13,15,51");
  check("the plan is one request with the whole list", w.sent.length === 2);

  await go("Emotes"); await box.locator('[data-emote="72"]').getByRole("button", { name: "Put in slot 2" }).click(); await box.getByRole("button", { name: "Review and save" }).click(); await yes(page, "Change them");
  await until(page, "emotes", () => w.worn.emotes.length === 2);
  check("all slots in one request", w.sent.at(-1)[0] === "v4" && w.sent.at(-1)[1].updateTypes.join() === "UpdateEmotes");

  await go("Thumbnail"); await box.getByRole("switch", { name: "Own camera and pose" }).click(); await box.getByRole("slider", { name: "Rotation" }).press("ArrowRight"); await box.getByRole("button", { name: "Review and save" }).click(); await yes(page, "Change them");
  await until(page, "thumbnail", () => w.thumbs.length === 1);
  check("only the picture that changed is sent", w.thumbs[0].thumbnailType === 1 && w.sent.at(-1)[1].updateTypes.join() === "UpdateThumbnailCustomizations", w.thumbs);

  await go("Body"); await box.getByLabel("Height value").fill("5");
  check("a value outside the limits can't be sent", await box.getByRole("button", { name: "Review and change" }).isDisabled());
  await box.getByLabel("Height value").fill("0.95"); const n = w.sent.length; await box.getByRole("button", { name: "Review and change" }).click(); await yes(page, "Change it");
  await until(page, "scales", () => w.worn.scales.height === 0.95);
  check("only the scales are sent", w.sent.length === n + 1 && w.sent.at(-1)[0] === "scales");

  // an answer nobody can read: no plan is made from it
  const good = w.worn; w.worn = { errors: [] };
  await go("Outfits"); await box.locator('[data-outfit="2002"]').getByRole("button", { name: "Wear", exact: true }).click(); await box.getByText(/could not be read/).waitFor();
  check("an unreadable avatar: nothing is sent", w.sent.length === n + 1); w.worn = good;
});
