// Unblocking several people on the Privacy tab.   node build.mjs --test && RX_OUT=dist-test node test/profile/unblock.browser.mjs
// Breaks if: it shows while the setting is off, the list is read before the window opens, anybody is unblocked without the confirm click, somebody who
// was not chosen is unblocked, a refused person counts as unblocked, or Stop lets the next request out, also one that only waits for the account check.
import { ME, profileRoutes, run, until } from "./mocks.mjs";

const API = "https://apis.roblox.com/user-blocking-api/v1/users", U = { 901: ["zed", "Zed Z"], 902: ["amy", "Amy"], 903: ["bo", "Bo"], 904: ["cy", "Cy"], 905: ["dee", "Dee"], 906: ["", ""] }; // 906: the names service answers without a name (decision 36)
const PRIVACY = "/my/account#!/privacy";
const html = `<!doctype html><html><head><title>Settings</title><meta name="user-data" data-userid="${ME}" data-name="me"><meta name="csrf-token" data-token="t"></head><body class="rbx-body dark-theme"><div id="settings-container"><div class="tab-content rbx-tab-content"><p>Roblox's own privacy settings</p></div></div></body></html>`;

await run("unblock", {}, async (b, check) => {
  let blocked = Object.keys(U).map(Number), reads = 0, slow = 0, asked = 0, hold = null;
  const sent = [];
  const routes = profileRoutes([], {
    [`${API}/get-blocked-users*`]: (q) => { reads++; const two = new URL(q.url()).searchParams.get("cursor") === "p2"; return { json: { blockedUserIds: two ? blocked.slice(4) : blocked.slice(0, 4), cursor: !two && blocked.length > 4 ? "p2" : "" } }; },
    [`${API}/*/unblock-user`]: async (q) => { const id = Number(/users\/(\d+)\//.exec(q.url())[1]); sent.push(id); if (slow) await new Promise((r) => setTimeout(r, slow)); if (id === 904) return { status: 400 }; blocked = blocked.filter((x) => x !== id); return { json: {} }; },
    "https://users.roblox.com/v1/users/authenticated": async () => { asked++; await hold; return { json: { id: ME, name: "me", displayName: "Me" } }; },
    "https://users.roblox.com/v1/users": (q) => ({ json: { data: JSON.parse(q.postData()).userIds.filter((id) => U[id]).map((id) => ({ id, name: U[id][0], displayName: U[id][1] })) } }),
  });

  const off = await b.page(PRIVACY, html, routes);
  await off.waitForTimeout(1500);
  check("off by default: nothing drawn, nothing asked", await off.locator("#rx-unblock").count() === 0 && reads === 0);
  await off.close();

  await b.set({ "account.bulkUnblock": true });
  const page = await b.page(PRIVACY, html, routes), start = page.locator("#rx-unblock").getByRole("button"), win = page.getByRole("dialog"), ask = page.getByRole("alertdialog");
  await start.waitFor();
  check("on: only a button, nothing asked yet", reads === 0);
  await page.evaluate(() => { location.hash = "#!/info"; });
  await until(page, "it belongs to the Privacy tab only", () => page.locator("#rx-unblock").isHidden());
  await page.evaluate(() => { location.hash = "#!/privacy"; });
  await start.click();
  const row = (id) => win.locator(`[data-person="${id}"]`), go = win.getByRole("button", { name: /^Unblock/ }), yes = ask.getByRole("button", { name: /^Unblock/ }), stop = win.getByRole("button", { name: /^Stop/ }), back = win.getByRole("button", { name: /^Back/ });
  const state = (id) => row(id).getAttribute("data-state"), count = (s) => win.locator(`[data-person][data-state=${s}]`).count(), said = win.getByRole("status");
  await row(906).waitFor();
  check("both pages of the list, by name, and by number when Roblox sends no name", (await row(901).innerText()).includes("Zed Z (@zed)") && (await row(906).innerText()).includes("906") && reads === 2, { first: await row(901).innerText(), last: await row(906).innerText(), reads });

  await page.getByRole("searchbox").fill("amy"); await until(page, "the search", async () => await win.locator("[data-person]").count() === 1);
  await row(902).getByRole("checkbox").click();
  await page.getByRole("searchbox").fill(""); await row(904).getByRole("checkbox").click();
  check("two chosen", /\b2\b/.test(await go.innerText()));
  await go.evaluate((e) => e.click()); await page.waitForTimeout(300);
  check("a script's click does nothing", await ask.count() === 0 && sent.length === 0);
  await go.click(); await ask.waitFor();
  check("the confirm names them", /Amy \(@amy\)[^]*Cy \(@cy\)/.test(await ask.innerText()) && !/@(zed|bo|dee)\b/.test(await ask.innerText()) && sent.length === 0);
  await yes.click(); await back.waitFor();
  check("only the chosen ones, and the refused one still counts as blocked", new Set(sent).size === 2 && sent.includes(902) && sent.includes(904) && await state(902) === "unblocked" && await state(904) === "failed", sent);

  // Stop
  await back.click();
  for (const id of [901, 903, 905]) await row(id).getByRole("checkbox").click();
  if (await row(904).getByRole("checkbox").getAttribute("aria-checked") === "true") await row(904).getByRole("checkbox").click();
  slow = 800; sent.length = 0;
  await go.click(); await yes.click();
  await until(page, "the first one is sent", () => sent.length === 1);
  await stop.click(); await back.waitFor();
  check("Stop: nobody after the one in flight", sent.length === 1 && await count("unblocked") === 1 && await count("skipped") === 2, sent);

  // Stop while Roblox is still asked who is logged in: that person's request has not left yet
  await back.click();
  let letGo; hold = new Promise((r) => { letGo = r; }); asked = 0; sent.length = 0;
  await go.click(); await yes.click();
  await until(page, "the account check is out", () => asked === 1);
  await stop.click();
  letGo(); hold = null;
  await back.waitFor();
  check("Stop during the account check: nobody is unblocked, and it says who stopped it", sent.length === 0 && await count("skipped") === 2 && /stop/i.test(await said.innerText()), sent);

  // closed during the run. Breaks if somebody is still unblocked after it, or if nobody is told what was sent
  await back.click();
  await go.click(); await yes.click();
  await until(page, "the first one is sent", () => sent.length === 1);
  await page.keyboard.press("Escape");
  await win.waitFor({ state: "detached" });
  const says = page.getByRole("status").filter({ hasText: /\b1\b.*\b2\b/ }); await says.waitFor(); await page.waitForTimeout(1200);
  check("closed: nobody after the one in flight, and what was sent is still said", sent.length === 1 && await says.isVisible(), sent);
  await page.close();
});
