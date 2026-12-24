// The Playtime page and the label on game pages:  node build.mjs --test && RX_OUT=dist-test node test/servers/playtime.browser.mjs
// Breaks if: the label on a game page still says the time from before you played, or stays away after your first time in a game, streamer mode leaves a name, a date, a total or the calendar readable, totals mix two accounts, a new minute closes a menu, delete touches another account, or a web page's click opens the page.
import { openBrowser } from "../browser.mjs";
import { inExtension } from "../items/old.mjs";
import { checker, foreign, gamePage, ME, ours, PLACE, press, roblox, soon } from "./mock.mjs";

const { check, end } = checker(), shots = process.env.RX_SHOTS;
const b = await openBrowser({ settings: {} });
try {
  const now = Date.now(), day = (n) => new Date(now - n * 86_400_000).toLocaleDateString("sv"), store = {};
  let total = 0, week = 0;
  for (let i = 0; i < 300; i++) if (i % 3 !== 1) {
    const row = { 50: 20 + (i * 37) % 160, ...(i % 2 ? {} : { 51: 5 + (i * 13) % 60 }) }, sum = Object.values(row).reduce((a, x) => a + x, 0);
    (store[`rx.pt.m.${day(i).slice(0, 7)}@${ME}`] ??= {})[day(i)] = row; total += sum; if (i < 7) week += sum;
  }
  const session = (u, ago, n) => ({ u, rp: 5, p: 5, s: now - ago, e: now - ago + n * 60_000, n });
  Object.assign(store, { [`rx.pt.recent@${ME}`]: [session("50", 7_200_000, 40), session("51", 3_600_000, 12)], [`rx.pt.games@${ME}`]: { 50: { rp: 5, p: [5], t: now }, 51: { rp: 6, p: [6], t: now } },
    [`rx.pt.m.${day(0).slice(0, 7)}@888`]: { [day(0)]: { 77: 17 } }, "rx.pt.meta": { status: "idle", statusAt: now } });
  await b.worker.evaluate((d) => chrome.storage.local.set(d), store);
  const id = new URL(b.worker.url()).host, errors = [], json = (body) => (r) => r.fulfill({ contentType: "application/json", headers: { "access-control-allow-origin": `chrome-extension://${id}`, "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token" }, body: JSON.stringify(typeof body === "function" ? body(r.request()) : body) });
  const p = await b.ctx.newPage(); p.on("pageerror", (e) => errors.push(String(e)));
  const routes = async (p) => {
    await p.route(/^https?:/, (r) => r.abort());
    await p.route("https://users.roblox.com/v1/users/authenticated", json({ id: ME, name: "me", displayName: "Me" }));
    await p.route("https://users.roblox.com/v1/users", json({ data: [{ id: ME, name: "me", displayName: "Me" }, { id: 888, name: "alt", displayName: "Alt" }] }));
    await p.route("https://games.roblox.com/v1/games?*", json({ data: [{ id: 50, name: "Tower <b>Climb</b>", rootPlaceId: 5 }, { id: 51, name: "Pet Shop", rootPlaceId: 6 }] }));
    await p.route("https://thumbnails.roblox.com/**", json({ data: [] }));
  };
  await routes(p);
  await p.goto(`chrome-extension://${id}/options/playtime.html`);
  await p.waitForSelector(".pt-game"); await p.waitForTimeout(900);
  const fmt = (m) => [Math.floor(m / 60) ? `${Math.floor(m / 60)}h` : "", m % 60 ? `${m % 60}m` : ""].filter(Boolean).join(" "), stat = async (i) => (await p.locator(".pt-stat b").nth(i).innerText()).split("\n")[0].trim();
  check("totals of 7 and 365 days", await stat(1) === fmt(week) && await stat(3) === fmt(total), [await stat(1), fmt(week), await stat(3), fmt(total)]);
  check("a year of days, coloured where you played", await p.locator(".pt-grid .pt-c").count() === 371 && await p.locator('.pt-grid .pt-c[data-min]:not([data-min="0"])').count() === 200);
  check("names are text, never markup", (await p.locator(".pt-game a").allTextContents()).join() === "Tower <b>Climb</b>,Pet Shop");
  if (shots) await p.screenshot({ path: `${shots}/playtime.png`, fullPage: true });

  await p.locator(".year").focus(); await p.keyboard.press("End"); const first = await p.locator("#pt-heat [role=status]").textContent(); await p.keyboard.press("ArrowUp");
  check("arrow keys read out the days", /:/.test(first) && await p.locator("#pt-heat [role=status]").textContent() !== first, first);
  await p.click("#pt-more"); await p.waitForTimeout(300);
  await b.worker.evaluate(async ([k, d]) => { const m = (await chrome.storage.local.get(k))[k]; m[d][50] += 1; await chrome.storage.local.set({ [k]: m }); }, [`rx.pt.m.${day(0).slice(0, 7)}@${ME}`, day(0)]);
  await p.waitForTimeout(1200);
  check("a new minute changes the numbers and leaves the menu open", await stat(3) === fmt(total + 1) && await p.getByRole("menuitem", { name: /Delete/ }).isVisible(), await stat(3));
  await p.keyboard.press("Escape"); await p.getByRole("tab", { name: "Recent sessions" }).click(); await p.waitForTimeout(500);
  if (shots) await p.screenshot({ path: `${shots}/playtime-recent.png`, fullPage: true });
  check("recent sessions, newest first", (await p.locator("#pt-recent > li").allTextContents())[0]?.startsWith("Pet Shop"), await p.locator("#pt-recent > li").allTextContents());

  // Streamer mode, switched on while the page and the list of accounts are open
  const PRIVATE = { "#vu-select": /\bMe\b|@me/, ".pt-stat b": /\d/, ".year": /Jan|Jul/, "#pt-heat [role=status]": /Played|:/, "#pt-recent": /Pet Shop/ };
  const readable = async (q = p) => {
    const out = [];
    for (const [sel, words] of Object.entries(PRIVATE)) if (await q.locator(sel).evaluateAll((all, re) => all.some((e) => {
      for (let x = e; x; x = x.parentElement) if (/blur/.test(getComputedStyle(x).filter)) return false;
      return new RegExp(re).test(e.textContent);
    }), words.source)) out.push(sel);
    return out;
  };
  const plain = await readable(); check("streamer mode off: everything can be read", plain.length === 5, plain);
  await p.click("#vu-bar button"); await p.getByRole("option", { name: /Alt/ }).waitFor();
  await b.set({ "streamer.preset": "streaming" }); await p.waitForTimeout(500);
  check("on, with the page open: no name, date, total or calendar", !(await readable()).length && /Account 1/.test(await p.locator("#vu-select").textContent()), await readable());
  const pointer = () => p.locator("#pt-recent a").first().evaluate((e) => getComputedStyle(e).pointerEvents);
  check("a hidden game's link takes no pointer, so its address is not shown", await pointer() === "none", await pointer());
  check("the open list with the names is gone", await p.getByRole("option", { name: /Alt/ }).count() === 0);
  await p.getByRole("tab", { name: "Top games" }).click(); await p.waitForTimeout(400);
  check("the top games too", await p.locator("#pt-top").evaluate((e) => /blur/.test(getComputedStyle(e.parentElement).filter)));
  if (shots) await p.screenshot({ path: `${shots}/playtime-streamer.png`, fullPage: true });
  await p.click("#pt-toggle"); await p.waitForTimeout(500); check("the switch still works, and is not blurred", /Tracking is on/.test(await p.locator("#pt-status").textContent()) && await p.locator("#pt-status").evaluate((e) => !e.querySelector("[data-rx-private]")));
  await p.click("#pt-toggle"); await p.click("#pt-more"); await press(p.getByRole("menuitem", { name: /Delete/ })); await p.getByRole("alertdialog").waitFor(); await p.waitForTimeout(300);
  const asks = await p.getByRole("alertdialog").textContent();
  check("the delete question says no name", /playtime of this account/.test(asks) && !/@me/.test(asks), asks);
  await p.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click(); await p.waitForTimeout(500);
  const fresh = await b.ctx.newPage(); await fresh.route(/^https?:/, (r) => r.abort()); await fresh.goto(p.url()); await fresh.waitForSelector(".pt-stat"); await fresh.getByRole("tab", { name: "Recent sessions" }).click(); await fresh.waitForTimeout(300);
  check("opened with streamer mode on: the same", !(await readable(fresh)).length, await readable(fresh)); await fresh.close();
  await b.set({ "streamer.preset": "off" });
  // switched on while the page loads: it waits at its last read, the names are known by then
  const slow = await b.ctx.newPage(); await routes(slow);
  await slow.addInitScript(() => { const area = chrome.storage.local, get = area.get.bind(area); area.get = async (k) => { if ([k].flat().includes("rx.pt.names") && !window.__go) { window.__held = true; while (!window.__go) await new Promise((r) => setTimeout(r, 20)); } return get(k); }; });
  await slow.goto(p.url()); await slow.waitForFunction(() => window.__held); await slow.waitForTimeout(800); await b.set({ "streamer.preset": "streaming" }); await slow.waitForTimeout(500);
  await slow.evaluate(() => { window.__go = true; }); await slow.waitForSelector(".pt-stat"); await slow.waitForTimeout(400);
  check("switched on while it loads: no name", /Account 1/.test(await slow.locator("#vu-select").textContent()) && !(await readable(slow)).length, await slow.locator("#vu-select").textContent()); await slow.close();
  await b.set({ "streamer.preset": "off" }); await p.waitForTimeout(500); check("off again: the names are back, and the links", /Me/.test(await p.locator("#vu-select").textContent()) && await p.locator("#pt-top a").first().evaluate((e) => getComputedStyle(e).pointerEvents) === "auto");

  await p.evaluate(() => { const a = chrome.storage.local, get = a.get.bind(a); a.get = async (k) => { await new Promise((r) => setTimeout(r, 1200)); a.get = get; return get(k); }; });
  await p.click("#vu-bar button"); await press(p.getByRole("option", { name: /Alt/ })); await p.waitForTimeout(100);
  check("while the other account is read: no numbers of the one before", await p.locator(".pt-stat b").evaluateAll((l) => l.every((e) => getComputedStyle(e).visibility === "hidden")));
  await p.waitForTimeout(2000);
  check("the other account: only its own minutes", await stat(0) === "17m" && await stat(3) === "17m", await stat(3));
  await p.click("#pt-more"); await press(p.getByRole("menuitem", { name: /Delete/ })); await p.getByRole("alertdialog").waitFor(); await p.waitForTimeout(700);
  check("delete names the account", /Alt \(@alt\)/.test(await p.getByRole("alertdialog").textContent()));
  await p.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click(); await p.waitForTimeout(800);
  const left = await b.worker.evaluate(() => chrome.storage.local.getKeys ? chrome.storage.local.getKeys() : chrome.storage.local.get(null).then(Object.keys));
  check("and removes only that account", !left.some((k) => /^rx\.pt\..*@888$/.test(k)) && left.filter((k) => k.startsWith("rx.pt.m.") && k.endsWith(`@${ME}`)).length >= 10, left);
  await p.click("#pt-toggle"); await p.waitForTimeout(900);
  const alarms = () => b.worker.evaluate(async () => (await chrome.alarms.getAll()).filter((a) => a.name === "rx-playtime").length);
  check("tracking on: the alarm is there", await alarms() === 1 && /Tracking is on/.test(await p.locator("#pt-status").textContent()));
  await p.click("#pt-toggle"); await p.waitForTimeout(900); check("off: it is gone", await alarms() === 0);
  check("no page errors", !errors.length, errors); await p.close();

  // the label on a game page
  let asked = 0; const weekly = { universeWeeklyScreentimes: [{ universeId: 50, weeklyMinutes: 95 }] };
  const r = roblox({ "https://apis.roblox.com/parental-controls-api/*": () => { asked++; return { json: weekly }; } });
  const game = await b.page(`/games/${PLACE}/Tower`, gamePage(), r.routes);
  await game.waitForSelector("#rx-playtime-chip button"); await game.waitForTimeout(500);
  check("Roblox's own week", /Played 1h 35m this week/.test(await game.locator("#rx-playtime-chip button").innerText()), await game.locator("#rx-playtime-chip button").innerText());
  if (shots) await game.screenshot({ path: `${shots}/playtime-chip.png` });
  const back = (p) => p.evaluate(() => { dispatchEvent(new Event("blur")); dispatchEvent(new Event("focus")); });
  const label = (p) => p.locator("#rx-playtime-chip button").allInnerTexts().then(String), later = async (p) => { await inExtension(p, "{ const now = Date.now; Date.now = () => now() + 660_000; }"); await back(p); };
  weekly.universeWeeklyScreentimes[0].weeklyMinutes = 130; await back(game); await game.waitForTimeout(500);
  check("back at once: not asked again", asked === 1 && /1h 35m/.test(await label(game)), asked);
  await later(game); check("back from playing, ten minutes on: the time of now", /Played 2h 10m this week/.test(await soon(() => label(game), (t) => /2h/.test(t))) && await game.locator("#rx-playtime-chip").count() === 1, await label(game));
  const never = await b.page(`/games/${PLACE}/Other`, gamePage().replace('data-universe-id="50"', 'data-universe-id="77"'), r.routes); await soon(() => asked, (n) => n === 3); await never.waitForTimeout(700);
  const none = await never.locator("#rx-playtime-chip").count(); weekly.universeWeeklyScreentimes.push({ universeId: 77, weeklyMinutes: 12 }); await later(never);
  check("a game never played: no label, and it comes after the first time", none === 0 && /Played 12m this week/.test(await soon(() => label(never), Boolean)), [none, await label(never)]); await never.close();
  await game.evaluate(() => document.querySelector("#rx-playtime-chip").shadowRoot.querySelector("button").click()); await game.waitForTimeout(500);
  const open = () => b.ctx.pages().filter((x) => x.url().endsWith("options/playtime.html")).length;
  check("a script-made click opens nothing", open() === 0);
  await game.click("#rx-playtime-chip button"); await game.waitForTimeout(900); check("a real one opens the page", open() === 1);
  await b.set({ "playtime.chip": false }); await game.waitForTimeout(600); check("off: gone without a reload", await game.locator("#rx-playtime-chip").count() === 0);
  check("no other request of ours, no page errors", !ours(b).length && !b.errors.filter((e) => !foreign(e)).length, { leaks: ours(b), errors: b.errors });
} finally { await b.close(); end(); }
