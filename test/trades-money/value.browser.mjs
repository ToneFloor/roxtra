// The value row and, behind More, the price chart on a Limited's page, inside the items area's Market insights. See world.mjs for how to run it.
// Breaks if: the two areas no longer fit together, a missing value shows as a number, the chart or the sellers are asked for before More is opened, the period buttons don't change the chart, or Rolimons' values never come after a lost answer.
import { itemPage, limited, routes } from "../items/world.mjs";
import { run, shot, until } from "./world.mjs";

const cid = limited.collectibleItemId, sellers = { [`https://apis.roblox.com/marketplace-sales/v1/item/${cid}/resellers*`]: { data: [{ price: 900 }, { price: 950 }], nextPageCursor: null } };
const day = (html) => html.replace("dark-theme", "light-theme").replace("</body>", "<style>body{background:#fff!important;color:#202227!important}</style></body>");
const open = async (b, id, light = false) => { const page = await b.page(`/catalog/${id}/x`, (light ? day : String)(itemPage({ limited: true })), routes({ ...limited, id }, sellers)), box = page.locator("[data-rx-value]"); await box.waitFor({ state: "attached" }); await page.locator("#rx-market,[data-rx-value]").first().scrollIntoViewIfNeeded().catch(() => {}); return { page, box }; };
await run("value card", { settings: { "item3d.enabled": false } }, async (b, check) => {
  const asked = []; b.ctx.on("request", (r) => { if (/resellers|moreView|chart\./.test(r.url())) asked.push(r.url()); });
  const { page, box } = await open(b, 1), text = async () => (await box.evaluate((e) => [...(e.shadowRoot?.children ?? [])].map((x) => x.innerText ?? "").join(" "))).replace(/\s+/g, " ");
  await until(page, "the value", async () => /R\$ 1,500/.test(await text())); check("one row: value, demand, trend, sold per day", await box.locator(".four>*").count() === 4 && /High/.test(await text()) && /in 14 days/.test(await text()), await text());
  check("closed: no chart, no table, no question about sellers", !asked.length && await box.locator("svg path[fill=none],table").count() === 0, asked); await page.waitForTimeout(400); await shot(page, "value-closed");
  await box.getByRole("button", { name: "More" }).click(); await box.getByText(/2 resellers/).waitFor(); check("behind More: the lowest resale against value, and three periods", /Lowest resale -40\.0% against value · 2 resellers/.test(await text()) && await box.locator("tbody tr").count() === 3, await text());
  const said = (await text()).match(/[-+]\d+(\.\d+)?%/g); check("no percentage twice", new Set(said).size === said.length, said);
  const line = () => box.locator("svg path[fill=none]").first().getAttribute("d"), was = await line(); await box.getByRole("radio", { name: "30 days" }).or(box.getByRole("button", { name: "30 days" })).first().click(); await until(page, "another period", async () => await line() !== was); check("30 days draws another line", true);
  await box.getByRole("slider").focus(); await page.keyboard.press("ArrowLeft"); check("the keyboard reads a day", /R\$/.test(await box.getByRole("slider").getAttribute("aria-valuetext") ?? "")); 
  check("dollars beside the value", /≈ \$18\.75/.test(await text()), await text()); await shot(page, "value-dark");
  await b.set({ "limiteds.usd": "off" }); await page.close(); const off = await open(b, 1, true); await off.box.getByText("R$ 1,500").first().waitFor(); check("off: no dollars", await off.box.getByText("≈").count() === 0);
  await b.set({ "limiteds.usd": "buy" }); await off.page.reload(); await off.box.getByText("≈ $18.75").waitFor(); await off.box.scrollIntoViewIfNeeded(); await shot(off.page, "value-light"); await off.page.close();
});
await run("value card without Rolimons", { settings: { "item3d.enabled": false }, rolimons: false }, async (b, check) => {
  const { page, box } = await open(b, 1), again = box.getByRole("button", { name: "Try again" }); await box.getByText(/Rolimons can't be reached right now/).waitFor(); await box.getByRole("button", { name: "More" }).click(); await box.getByRole("slider").waitFor(); check("no value is made up, and the chart stays", await box.getByRole("slider").count() === 1);
  await again.click(); await page.waitForTimeout(600); await until(page, "the row says so again, once", async () => await again.count() === 1 && await box.getByText(/Rolimons can't be reached right now/).count() === 1); check("Try again: still not there, and it says so", true);
  b.rol.up = true; await b.worker.evaluate(() => chrome.storage.local.remove("rx.rol.meta")); // or the worker leaves Rolimons alone for a minute
  await box.getByText("R$ 1,500").first().waitFor({ timeout: 80_000 }); await box.getByText(/against value/).waitFor(); await until(page, "Rolimons is back: the value comes by itself, also into the open chart", async () => await again.count() === 0); check("the value comes by itself", true);
});
