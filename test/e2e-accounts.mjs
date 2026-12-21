// Mocked e2e for the local account switcher. MOCK ONLY: no real Roblox account or session is used.
//  - chrome.cookies is REAL (a throwaway Chromium profile; the jar holds made-up values).
//  - users/authenticated is mocked: the mock answers by reading the cookie that is in the jar at that moment (like Roblox would).
//  - thumbnails + rbxcdn headshots are mocked; www.roblox.com pages are a tiny stub with a gear in the top bar.
//  - EVERY http(s) request goes through one dispatcher; anything it does not know is aborted and fails the run.
import { chromium } from "playwright";
import path from "node:path"; import fs from "node:fs"; import os from "node:os";
const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "rx-acct-"));
const ctx = await chromium.launchPersistentContext(path.join(TMP, "profile"), { channel: "chromium", headless: true, viewport: { width: 1100, height: 1100 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
const results = []; const check = (n, ok, x = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${n} ${ok ? "" : x}`); };

const PRE = "_|WARNING:-DO-NOT-SHARE-THIS.--Sharing-this-will-allow-someone-to-log-in-as-you-and-to-steal-your-ROBUX-and-items.|_";
const mk = (tag) => PRE + (tag + "0123456789ABCDEF").repeat(12);
const CK = { A: mk("ALICEx"), B: mk("BOBBYx"), C: mk("CAROLx"), D: mk("DEADxx"), E: mk("ELSEx0"), F: mk("FRANKx") };
const MARK = { A: "ALICEx", B: "BOBBYx", C: "CAROLx", D: "DEADxx", E: "ELSEx0", F: "FRANKx" };
const USERS = { [CK.A]: { id: 101, name: "alice_a", displayName: "Alice" }, [CK.B]: { id: 102, name: "bobby_b", displayName: "Bob" },
  [CK.C]: { id: 103, name: "carol_c", displayName: "Carol" }, [CK.E]: { id: 107, name: "someone_else", displayName: "Someone Else" }, [CK.F]: { id: 108, name: "frank_f", displayName: "Frank" } };
const COLORS = { 101: "#d9534f", 102: "#5cb85c", 103: "#f0ad4e", 107: "#999999", 108: "#777777" };
const NAME = ".ROBLOSECURITY";

// Stand-in for Roblox's gear menu (shape: live-selectors.md "Gear menu"). Like Radix, it turns Enter/Space and a press that slides onto an
// item into a click() of its own. `__native` counts how often Roblox's own switcher would have opened.
const GEAR_JS = `(() => { window.__native = 0; const q = new URLSearchParams(location.search), btn = document.querySelector("#navbar-settings button"); let wrap = null, down = null;
  if (q.has("light")) document.body.className = "rbx-body light-theme"; if (q.has("fr")) document.documentElement.lang = "fr";
  const close = () => { wrap.remove(); wrap = null; btn.setAttribute("data-state", "closed"); setTimeout(() => btn.focus()); };
  const open = () => { wrap = document.createElement("div"); wrap.setAttribute("data-radix-popper-content-wrapper", ""); wrap.style.cssText = "position:fixed;top:52px;right:16px;z-index:50;background:#232527;padding:8px";
    const b = (id, t) => '<button role="menuitem" tabindex="-1" id="' + id + '" style="display:block;width:180px;padding:10px"><div aria-hidden="true"></div><span>' + t + "</span></button>";
    wrap.innerHTML = '<div id="radix-1" role="dialog" aria-label="Settings" data-state="open"><div role="menu"><div role="group"><a role="menuitem" href="https://www.roblox.com/my/account" style="display:block;padding:10px">Settings</a>' + b("sw", q.has("fr") ? "Changer de compte" : "Switch Accounts") + b("lo", "Logout") + "</div></div></div>";
    for (const it of wrap.querySelectorAll("button")) {
      it.addEventListener("pointerdown", () => { down = it; }); it.addEventListener("pointerup", () => { if (down !== it) it.click(); });
      it.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); it.click(); } });
      it.addEventListener("click", () => { if (it.id === "sw") window.__native++; close(); });
    }
    document.body.append(wrap); btn.setAttribute("data-state", "open"); };
  btn.addEventListener("click", () => (wrap ? close() : open())); })();`;

// ── network dispatcher ──
let authDown = false; const net = []; const leaks = []; let docLoads = 0; let authCalls = 0; let headCalls = 0;
const jarValue = async () => (await ctx.cookies("https://www.roblox.com")).find((c) => c.name === NAME)?.value ?? null;
await ctx.route(/^https?:\/\//, async (route) => {
  const req = route.request(); const u = new URL(req.url()); net.push(u.host + u.pathname);
  const json = (b, s = 200) => route.fulfill({ status: s, headers: { "content-type": "application/json", "access-control-allow-origin": "*" }, body: JSON.stringify(b) });
  if (u.host === "users.roblox.com" && u.pathname === "/v1/users/authenticated") {
    authCalls++; if (authDown) return json({}, 503); const who = USERS[await jarValue()];
    return who ? json(who) : json({ errors: [{ code: 0, message: "Authorization has been denied for this request." }] }, 401);
  }
  const pub = /^\/v1\/users\/(\d+)$/.exec(u.pathname); // public profile (the Playtime page reads names of the other saved accounts)
  if (u.host === "users.roblox.com" && pub) { const who = Object.values(USERS).find((x) => x.id === Number(pub[1])); return who ? json(who) : json({}, 404); }
  if (u.host === "games.roblox.com" && u.pathname === "/v1/games") return json({ data: [] });
  if (u.host === "thumbnails.roblox.com" && u.pathname === "/v1/games/icons") return json({ data: [] });
  if (u.host === "thumbnails.roblox.com" && u.pathname === "/v1/users/avatar-headshot") {
    headCalls++; const id = u.searchParams.get("userIds");
    return json({ data: [{ targetId: Number(id), state: "Completed", imageUrl: `https://tr.rbxcdn.com/mock${id}/150/150/AvatarHeadshot/Png` }] });
  }
  if (u.host === "tr.rbxcdn.com") {
    const id = /mock(\d+)/.exec(u.pathname)?.[1];
    return route.fulfill({ status: 200, headers: { "content-type": "image/svg+xml" }, body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="${COLORS[id] ?? "#888"}"/><circle cx="5" cy="4" r="2.2" fill="#fff"/></svg>` });
  }
  if (u.host === "www.roblox.com") {
    if (req.resourceType() !== "document") return route.fulfill({ status: 204, body: "" });
    docLoads++; const who = USERS[await jarValue()];
    const meta = who ? `<meta name="user-data" data-userid="${who.id}" data-name="${who.name}">` : "";
    return route.fulfill({ status: 200, headers: { "content-type": "text/html" }, body: `<!doctype html><html><head><title>mock roblox</title><style>.dark-theme{--color-surface-0:#121215;--color-surface-100:#191a1f;--color-surface-200:#202227;--color-content-emphasis:#f7f7f8;--color-content-default:#d5d7dd;--color-content-muted:#bcbec8;background:#121215;color:#d5d7dd}</style>${meta}</head><body class="rbx-body dark-theme">
<div id="header" class="rbx-header" style="display:flex;align-items:center;justify-content:space-between;height:48px;padding:0 16px;background:#232527;color:#ddd;font:14px system-ui">
<b>ROBLOX (mock)</b><ul class="rbx-navbar-right" style="display:flex;list-style:none;margin:0;padding:0;gap:6px;align-items:center">
<li id="navbar-robux" class="navbar-icon-item">R$ 0</li><li id="navbar-settings" class="navbar-icon-item"><button aria-label="Settings" aria-haspopup="true" aria-controls="radix-1" data-state="closed" style="width:36px;height:36px">&#9881;</button></li></ul></div>
<h1 id="me" style="font:20px system-ui;padding:20px">${who ? "signed in as " + who.name : "signed out"}</h1><script>${GEAR_JS}</script></body></html>` });
  }
  if (u.host === "cdn.foundation.roblox.com") return route.fulfill({ status: 404, body: "" }); // Roblox's font: the window falls back to the system one
  if (u.host === "evil.example") return route.fulfill({ status: 200, headers: { "content-type": "text/html" }, body: "<!doctype html><title>not roblox</title>" });
  leaks.push(req.url()); return route.abort();
});

let [sw] = ctx.serviceWorkers(); sw ??= await ctx.waitForEvent("serviceworker");
const EXTID = new URL(sw.url()).host;
const ACC = `chrome-extension://${EXTID}/options/accounts.html`;
const store = () => sw.evaluate(async () => (await chrome.storage.local.get("rx.accounts"))["rx.accounts"] ?? null);
const allLocal = () => sw.evaluate(async () => JSON.stringify(await chrome.storage.local.get(null)));
const allSession = () => sw.evaluate(async () => JSON.stringify(await chrome.storage.session.get(null)));
const setSettings = (p) => sw.evaluate(async (x) => { const g = await chrome.storage.local.get("roxtra.settings"); await chrome.storage.local.set({ "roxtra.settings": { ...(g["roxtra.settings"] ?? {}), ...x } }); self.__rxPing?.(["roxtra.settings"]); }, p); // a real save messages the worker
const setJar = async (v) => { await ctx.clearCookies(); if (v) await ctx.addCookies([{ name: NAME, value: v, domain: ".roblox.com", path: "/", secure: true, httpOnly: true, sameSite: "None" }]); };
const manifest = JSON.parse(fs.readFileSync(path.join(EXT, "manifest.json"), "utf8"));

try {
  check("manifest: cookies permission + www.roblox.com host", manifest.permissions.includes("cookies") && manifest.host_permissions.includes("https://www.roblox.com/*"));
  await setJar(CK.A);
  const page = await ctx.newPage(); const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  const msgText = () => page.evaluate(() => document.getElementById("ax-msg")?.textContent ?? "");
  const waitMsg = (t, ms = 15000) => page.waitForFunction((x) => document.getElementById("ax-msg")?.textContent?.includes(x), t, { timeout: ms });
  const bodyText = () => page.evaluate(() => document.body.innerText + " " + [...document.querySelectorAll("input,textarea")].map((e) => e.value).join(" "));
  const rows = () => page.$$eval(".ax-row", (r) => r.map((x) => ({ id: x.dataset.id, user: Number(x.dataset.user), text: x.innerText })));
  const confirmDlg = async (value = "go", word) => { if (word) await page.fill("#ax-word", word); await page.click(`dialog [data-v="${value}"]`); await page.waitForSelector("dialog", { state: "detached" }); };

  // ── 1. on by default, with an explicit opt-out ──
  await page.goto(ACC).catch(() => page.goto(ACC)); await page.waitForSelector("#ax-current"); // the first-run tab can take over this one
  check("default ON: asks for a passphrase without saving or switching", await page.isVisible("#ax-setlock") && (await store()) === null && (await jarValue()) === CK.A);
  const beforeOff = authCalls;
  await setSettings({ "accounts.enabled": false });
  await page.reload(); await page.waitForSelector("#ax-off");
  check("OFF: page offers to turn it on and shows the safety note", (await page.textContent("#ax-safety")).includes("Saved only on this computer. Anyone with access to this browser profile can use these sessions. Never share an export."));
  const offReply = await page.evaluate(() => chrome.runtime.sendMessage({ type: "rx-acct", op: "saveCurrent" }));
  check("OFF: the worker refuses operations", offReply.ok === false && /turned off/.test(offReply.error), JSON.stringify(offReply));
  check("OFF: no network call, jar untouched", authCalls === beforeOff && (await jarValue()) === CK.A && (await store()) === null);
  const rb = await ctx.newPage(); await rb.goto("https://www.roblox.com/home"); await rb.waitForTimeout(1200);
  // Fails if the takeover ignores the setting.
  await rb.click("#navbar-settings button"); await rb.click("#sw"); await rb.waitForTimeout(400);
  check("OFF: Roblox's own Switch Accounts runs as before, no ROXTRA window", (await rb.evaluate(() => window.__native)) === 1 && (await rb.$("#rx-acct-switcher")) === null);
  await rb.close();
  await page.screenshot({ path: path.join(OUT, "acct-1-off.png") });
  await page.click("#ax-enable"); await page.waitForSelector("#ax-current");
  check("turned on from the page: signed-in account shown, not saved yet", /Alice \(@alice_a\)/.test(await page.textContent("#ax-cur")) && /Not saved yet/.test(await page.textContent("#ax-cur")));

  // ── 2. save the account I'm signed in as now (a passphrase is required first: no login is ever stored in plain text) ──
  await page.click("#ax-save-cur"); await waitMsg("Set a passphrase first");
  check("no passphrase: saving is refused and nothing is stored", (await store()) === null);
  await page.fill("#ax-pass1", "correct horse battery"); await page.fill("#ax-pass2", "correct horse battery"); await page.click("#ax-setlock"); await waitMsg("Passphrase set");
  await page.click("#ax-save-cur"); await waitMsg("Saved Alice");
  let s = await store();
  check("save current: stored with its session, profile and avatar", s.accounts.length === 1 && s.accounts[0].userId === 101 && s.accounts[0].enc && !s.accounts[0].cookie && !(await allLocal()).includes(MARK.A) && /rbxcdn\.com/.test(s.accounts[0].avatar), JSON.stringify(s).slice(0, 200));
  check("save current: the page never shows the cookie", !(await bodyText()).includes(MARK.A));
  check("save current: row + Saved badge", (await rows()).length === 1 && /Saved/.test(await page.textContent("#ax-current")));
  check("unlocked list does not say locked", !(await page.textContent(".ax-row")).includes("session saved, locked"));

  // ── 3. add by cookie ──
  await page.click("#ax-adv summary");
  const a0 = authCalls;
  await page.fill("#ax-cookie", "hello world"); await page.click("#ax-check"); await waitMsg("no spaces");
  check("add by cookie: junk is refused before any check (only the page's own state refresh calls Roblox)", authCalls - a0 === 1 && !(await page.$("#ax-preview")), String(authCalls - a0));
  const authBefore = authCalls;
  await page.fill("#ax-cookie", CK.D); await page.click("#ax-check"); await waitMsg("couldn't verify this login"); // preview's "invalid" message (background/accounts.ts)
  check("add by cookie: a dead cookie is rejected and the real session is put back", (await jarValue()) === CK.A && authCalls > authBefore && !(await page.$("#ax-preview")));
  await page.fill("#ax-cookie", ".ROBLOSECURITY=" + CK.B + "; Path=/; HttpOnly"); await page.click("#ax-check"); await page.waitForSelector("#ax-preview");
  check("add by cookie: shows whose account it is", /Bob \(@bobby_b\)/.test(await page.textContent("#ax-preview")));
  check("add by cookie: checking it did not change the signed-in session (swap was undone)", (await jarValue()) === CK.A);
  check("add by cookie: nothing is saved before the confirm, and the pasted value is gone from the page", (await store()).accounts.length === 1 && !(await bodyText()).includes(MARK.B));
  await page.screenshot({ path: path.join(OUT, "acct-2-preview.png") });
  await page.click("#ax-confirm-add"); await page.waitForSelector("dialog[open]");
  const dlgText = await page.textContent("dialog");
  await page.click('dialog #ax-cancel'); await page.waitForSelector("dialog", { state: "detached" });
  check("add by cookie: the confirm dialog says to save only your own account; Cancel saves nothing", /Only save an account that is yours/.test(dlgText) && (await store()).accounts.length === 1);
  await page.click("#ax-confirm-add"); await confirmDlg("yes"); await waitMsg("Saved Bob");
  s = await store();
  check("add by cookie: saved after confirm", s.accounts.length === 2 && s.accounts[1].userId === 102 && s.accounts[1].enc && !s.accounts[1].cookie);
  check("add by cookie: never shown after saving", !(await bodyText()).includes(MARK.B) && (await page.inputValue("#ax-cookie")) === "");
  check("add by cookie: jar still Alice", (await jarValue()) === CK.A);
  check("no leftover swap marker", !(await allLocal()).includes("rx.accounts.restore"));

  // ── 4. switch: sets the cookie and reloads roblox tabs ──
  const rbx = await ctx.newPage(); await rbx.goto("https://www.roblox.com/home"); await rbx.waitForSelector("#me");
  check("(control) roblox tab starts as Alice", /alice_a/.test(await rbx.textContent("#me")));
  const loads0 = docLoads;
  await page.click('.ax-row[data-user="102"] .ax-switch'); await waitMsg("Switched to Bob");
  check("switch: the jar now holds Bob's session", (await jarValue()) === CK.B);
  await rbx.waitForFunction(() => /bobby_b/.test(document.getElementById("me")?.textContent ?? ""), null, { timeout: 8000 });
  check("switch: the roblox tab was reloaded and now shows Bob", docLoads > loads0 && /bobby_b/.test(await rbx.textContent("#me")));
  check("switch: page shows 'Signed in now' on Bob", /Signed in now/.test(await page.textContent('.ax-row[data-user="102"]')) && await page.isDisabled('.ax-row[data-user="102"] .ax-switch'));
  await page.screenshot({ path: path.join(OUT, "acct-3-list.png"), fullPage: true });

  // ── 4b. per-account local data: playtime follows whoever is signed in, and the two never mix ──
  // The worker's own tracker runs with an injected presence answer; the user id comes from the REAL (mocked-server) users/authenticated
  // call, which answers by the cookie in the jar, exactly as after a switch. Alarms are switched off again right away.
  const tickAs = (offMin, universe) => sw.evaluate(async ({ offMin, universe }) => {
    const J = (o, st = 200, h = {}) => new Response(JSON.stringify(o), { status: st, headers: h });
    const f = async (url, init = {}) => {
      if (!String(url).includes("presence.roblox.com")) return fetch(url, init);
      if (!init.headers?.["x-csrf-token"]) return J({}, 403, { "x-csrf-token": "T" });
      return J({ userPresences: JSON.parse(init.body).userIds.map((id) => ({ userId: id, userPresenceType: 2, placeId: universe, rootPlaceId: universe, universeId: universe })) });
    };
    const g = (await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"] ?? {};
    await chrome.storage.local.set({ "roxtra.settings": { ...g, "playtime.track": true } });
    const st = await self.__rxPlaytime.runTick({ fetch: f, now: Date.now() + offMin * 60_000 });
    await chrome.storage.local.set({ "roxtra.settings": { ...g, "playtime.track": false } }); await chrome.alarms.clearAll();
    return st;
  }, { offMin, universe });
  const ptKeys = () => sw.evaluate(async () => { const a = await chrome.storage.local.get(null); return Object.fromEntries(Object.entries(a).filter(([k]) => /^rx\.pt\.(m\.|recent|games)/.test(k))); });
  const minutesOf = (all, uid) => Object.entries(all).filter(([k]) => k.startsWith("rx.pt.m.") && k.endsWith("@" + uid)).flatMap(([, v]) => Object.values(v)).reduce((m, row) => { for (const [g, n] of Object.entries(row)) m[g] = (m[g] ?? 0) + n; return m; }, {});
  check("(control) playtime tick as Bob lands under Bob's id", (await tickAs(0, 11)) === "playing" && JSON.stringify(minutesOf(await ptKeys(), 102)) === '{"11":1}');
  await page.click('.ax-row[data-user="101"] .ax-switch'); await waitMsg("Switched to Alice");
  check("the jar now holds Alice's session", (await jarValue()) === CK.A);
  check("after the switch the next tick is Alice's: her own key, her own game", (await tickAs(2, 22)) === "playing" && JSON.stringify(minutesOf(await ptKeys(), 101)) === '{"22":1}', JSON.stringify(await ptKeys()));
  const ptAll = await ptKeys();
  check("Bob's minutes did not change and none of Alice's game is in Bob's data (and the reverse)", JSON.stringify(minutesOf(ptAll, 102)) === '{"11":1}' && !("11" in minutesOf(ptAll, 101)) && !("22" in minutesOf(ptAll, 102)), JSON.stringify(ptAll));
  check("no unscoped playtime key exists", !Object.keys(ptAll).some((k) => /^rx\.pt\.(m\.[\d-]+|recent|games)$/.test(k)), Object.keys(ptAll).join());
  const pt = await ctx.newPage(); await pt.goto(`chrome-extension://${EXTID}/options/playtime.html`); await pt.waitForSelector("#vu-select");
  await pt.waitForFunction(() => document.querySelectorAll("#vu-select option").length === 2);
  check("Playtime page: bar lists Alice (signed in now) and Bob, and shows Alice's 1m", (await pt.locator("#vu-select option").allTextContents()).join("|") === "Alice (@alice_a) (signed in now)|Bob (@bobby_b)" && (await pt.locator(".pt-stat b").nth(3).textContent()) === "1m", (await pt.locator("#vu-select option").allTextContents()).join("|"));
  check("Playtime page: Alice sees Game 22, not Bob's Game 11", /Game 22/.test(await pt.locator("#pt-top").textContent()) && !/Game 11/.test(await pt.locator("#pt-top").textContent()));
  await pt.locator("#vu-select").selectOption("102"); await pt.waitForFunction(() => /Game 11/.test(document.getElementById("pt-top")?.textContent ?? ""));
  check("picking Bob shows Bob's data only, flagged as not the signed-in account", !/Game 22/.test(await pt.locator("#pt-top").textContent()) && (await pt.locator("#vu-other").count()) === 1);
  await pt.screenshot({ path: path.join(OUT, "acct-3b-playtime-bob.png"), fullPage: true });
  await pt.close();

  // ── 5. unsaved current account: offered to save first ──
  await setJar(CK.C); await page.click("#ax-refresh"); await page.waitForFunction(() => /Carol/.test(document.getElementById("ax-cur")?.textContent ?? ""));
  check("unsaved current account is flagged", /Not saved yet/.test(await page.textContent("#ax-cur")));
  await page.click('.ax-row[data-user="101"] .ax-switch'); await page.waitForSelector("dialog[open]");
  check("switch from an unsaved account asks to save it first", /Save your current account first/.test(await page.textContent("dialog")) && /Carol/.test(await page.textContent("dialog")));
  await page.bringToFront(); await page.waitForTimeout(800); await page.screenshot({ path: path.join(OUT, "acct-4-savefirst.png") });
  await page.click('dialog [data-v="save"]'); await waitMsg("Switched to Alice");
  s = await store();
  check("save-first: Carol was saved with her session, then the switch happened", s.accounts.some((a) => a.userId === 103 && a.enc) && (await jarValue()) === CK.A);

  // ── 6. a saved session that no longer works never logs you out ──
  await sw.evaluate(async (x) => {
    const g = (await chrome.storage.local.get("rx.accounts"))["rx.accounts"];
    const { enc: _e, ...base } = g.accounts[0]; // plain-text stand-ins (older entries): keep working after the lock rule
    g.accounts.push({ ...base, id: "deadacct001", userId: 105, name: "dead_d", displayName: "Dead", label: "", cookie: x.D });
    g.accounts.push({ ...base, id: "wrongacct01", userId: 106, name: "wrong_w", displayName: "Wrong", label: "", cookie: x.E });
    await chrome.storage.local.set({ "rx.accounts": g });
  }, { D: CK.D, E: CK.E });
  await page.reload(); await page.waitForSelector(".ax-row");
  await page.click('.ax-row[data-user="105"] .ax-switch'); await waitMsg("no longer accepts");
  check("expired saved session: error shown, the current session is untouched", (await jarValue()) === CK.A && !(await allLocal()).includes("rx.accounts.restore"));
  await page.click('.ax-row[data-user="106"] .ax-switch'); await waitMsg("different Roblox account");
  check("saved session that belongs to someone else: refused, current session untouched", (await jarValue()) === CK.A);
  await page.click('.ax-row[data-user="105"] .ax-remove'); await confirmDlg("rm"); await waitMsg("Removed");
  await page.click('.ax-row[data-user="106"] .ax-remove'); await confirmDlg("rm"); await waitMsg("Removed");

  // ── 7. rename, recolour, reorder, remove ──
  await page.fill('.ax-row[data-user="102"] .ax-label', "Alt one"); await page.dispatchEvent('.ax-row[data-user="102"] .ax-label', "change"); await page.waitForFunction(() => /Alt one/.test(document.querySelector('.ax-row[data-user="102"] .ax-who')?.textContent ?? ""));
  await page.fill('.ax-row[data-user="102"] .ax-color', "#123456"); await page.waitForFunction(async () => (await chrome.storage.local.get("rx.accounts"))["rx.accounts"].accounts.some((a) => a.color === "#123456"));
  s = await store();
  check("rename + recolour saved", s.accounts.find((a) => a.userId === 102).label === "Alt one" && s.accounts.find((a) => a.userId === 102).color === "#123456");
  const order0 = (await rows()).map((r) => r.user);
  await page.click('.ax-row[data-user="101"] .ax-down'); await page.waitForFunction((o) => document.querySelector(".ax-row")?.dataset.user !== String(o), order0[0]);
  const order1 = (await rows()).map((r) => r.user);
  check("reorder: Alice moved down one place", order0.join() === "101,102,103" && order1.join() === "102,101,103", order0.join() + " -> " + order1.join());
  check("reorder persisted in storage", (await store()).accounts.map((a) => a.userId).join() === "102,101,103");
  await page.click('.ax-row[data-user="103"] .ax-remove'); await page.waitForSelector("dialog[open]");
  await page.click("#ax-cancel"); await page.waitForSelector("dialog", { state: "detached" });
  check("remove: Cancel keeps the account", (await rows()).length === 3);
  await page.click('.ax-row[data-user="103"] .ax-remove'); await confirmDlg("rm"); await waitMsg("Removed");
  check("remove: row gone and the stored session is wiped (no trace anywhere in storage)", (await rows()).length === 2 && !(await allLocal()).includes(MARK.C));
  check("remove: does not sign anyone out", (await jarValue()) === CK.A);

  // ── 8. export / import ──
  await page.click("#ax-export"); await page.waitForSelector("dialog[open]");
  check("export: the strong confirm warns about plain text and is disabled until the word is typed", /plain text/.test(await page.textContent("dialog")) && /Keep it secret/.test(await page.textContent("dialog")) && await page.isDisabled('dialog [data-v="go"]'));
  await page.bringToFront(); await page.waitForTimeout(800); await page.screenshot({ path: path.join(OUT, "acct-5-export-confirm.png") });
  await page.fill("#ax-word", "EXPOR"); check("export: a wrong word keeps it disabled", await page.isDisabled('dialog [data-v="go"]'));
  await page.click("#ax-cancel"); await page.waitForSelector("dialog", { state: "detached" });
  let dl = null; page.once("download", (d) => { dl = d; }); await page.waitForTimeout(500);
  check("export: Cancel downloads nothing", dl === null);
  await page.click("#ax-export"); await page.fill("#ax-word", "export");
  const [download] = await Promise.all([page.waitForEvent("download"), page.click('dialog [data-v="go"]')]);
  const expPath = path.join(TMP, "roxtra-accounts.json"); await download.saveAs(expPath);
  const exp = JSON.parse(fs.readFileSync(expPath, "utf8"));
  check("export: file has both sessions in plain text with a warning", exp.format === "roxtra-accounts" && exp.accounts.length === 2 && exp.accounts.some((a) => a.cookie === CK.A) && exp.accounts.some((a) => a.cookie === CK.B) && /plain text/.test(exp.warning));
  await waitMsg("Exported 2");
  const before = (await store()).accounts.map((a) => [a.userId, a.cookie, a.label, a.color]);
  await page.click("#ax-wipe"); await confirmDlg("go", "ERASE"); await waitMsg("erased");
  check("erase everything: storage has no accounts and no session", (await store()) === null && !(await allLocal()).includes(MARK.A) && !(await allLocal()).includes(MARK.B) && (await jarValue()) === CK.A);
  await page.fill("#ax-pass1", "correct horse battery"); await page.fill("#ax-pass2", "correct horse battery"); await page.click("#ax-setlock"); await waitMsg("Passphrase set");
  await page.click("#ax-import"); await page.waitForSelector("dialog[open]");
  check("import: same plain-text warning", /plain text/.test(await page.textContent("dialog")));
  await page.fill("#ax-word", "IMPORT");
  const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.click('dialog [data-v="go"]')]);
  await fc.setFiles(expPath); await waitMsg("Imported 2 new");
  const after = (await store()).accounts.map((a) => [a.userId, a.cookie, a.label, a.color]);
  check("export -> erase -> import round trip restores the same accounts, sessions, labels and colours", JSON.stringify(after.sort()) === JSON.stringify(before.sort()), JSON.stringify(after).slice(0, 120));
  check("imported accounts are marked not checked yet", (await rows()).every((r) => /Not checked yet/.test(r.text)));
  const bad = path.join(TMP, "bad.json"); fs.writeFileSync(bad, JSON.stringify({ format: "roxtra-accounts", accounts: [{ userId: 9, cookie: "nope" }] }));
  await page.click("#ax-import"); await page.fill("#ax-word", "IMPORT");
  const [fc2] = await Promise.all([page.waitForEvent("filechooser"), page.click('dialog [data-v="go"]')]); await fc2.setFiles(bad); await waitMsg("No usable accounts");
  check("import: a file with no valid session is refused and changes nothing", (await store()).accounts.length === 2);
  await page.click('.ax-row[data-user="102"] .ax-switch'); await waitMsg("Switched to Bob");
  check("first switch to an imported account verifies it (badge cleared)", (await jarValue()) === CK.B && !/Not checked yet/.test(await page.textContent('.ax-row[data-user="102"]')));
  fs.rmSync(expPath); fs.rmSync(bad);

  // ── 9. passphrase lock (start from plain-text entries, as an old version saved them) ──
  await sw.evaluate(async (byUser) => {
    const g = (await chrome.storage.local.get("rx.accounts"))["rx.accounts"];
    g.accounts = g.accounts.map(({ enc, ...a }) => ({ ...a, cookie: byUser[a.userId] })); delete g.lock;
    await chrome.storage.local.set({ "rx.accounts": g }); await chrome.storage.session.remove("rx.accounts.key");
  }, { 101: CK.A, 102: CK.B });
  await page.reload(); await page.waitForSelector("#ax-setlock");
  await page.click("#ax-save-cur"); await waitMsg("Set a passphrase first");
  check("old plain-text entries: existing entries are kept, new saves are refused", !(await store()).lock && (await store()).accounts.length === 2);
  await page.fill("#ax-pass1", "short"); await page.fill("#ax-pass2", "short"); await page.click("#ax-setlock"); await waitMsg("at least 8");
  await page.fill("#ax-pass1", "correct horse battery"); await page.fill("#ax-pass2", "different one here"); await page.click("#ax-setlock"); await waitMsg("different");
  check("lock: short or mismatched passphrase refused, still plain", !(await store()).lock && (await store()).accounts.every((a) => a.cookie));
  await page.fill("#ax-pass1", "correct horse battery"); await page.fill("#ax-pass2", "correct horse battery"); await page.click("#ax-setlock"); await waitMsg("Passphrase set");
  s = await store();
  check("lock: every session encrypted, none in plain text anywhere in storage", s.lock && s.accounts.every((a) => a.enc && !a.cookie) && !(await allLocal()).includes(MARK.A) && !(await allLocal()).includes(MARK.B));
  check("lock: the derived key is only in storage.session, never the passphrase", /rx\.accounts\.key/.test(await allSession()) && !(await allLocal()).includes("correct horse") && !(await allSession()).includes("correct horse"));
  await page.click("#ax-locknow"); await page.waitForSelector("#ax-locked");
  check("lock now: page shows Locked", (await page.textContent("#ax-locked")).includes("encrypted") && !(await allSession()).includes("rx.accounts.key"));
  await page.screenshot({ path: path.join(OUT, "acct-6-locked.png"), fullPage: true });
  await page.click('.ax-row[data-user="101"] .ax-switch'); await waitMsg("Unlock your accounts first");
  check("locked: switching is blocked and the jar is unchanged", (await jarValue()) === CK.B);
  await page.click("#ax-save-cur").catch(() => {});
  await page.waitForFunction(() => /locked/i.test(document.getElementById("ax-msg")?.textContent ?? ""), null, { timeout: 8000 });
  check("locked: saving is blocked too", /locked/i.test(await msgText()));
  await page.fill("#ax-unlock-pass", "correct horse batterY"); await page.click("#ax-unlock"); await waitMsg("Wrong passphrase");
  check("wrong passphrase: stays locked", !!(await page.$("#ax-locked")) && !(await allSession()).includes("rx.accounts.key"));
  await page.fill("#ax-unlock-pass", "correct horse battery"); await page.click("#ax-unlock"); await waitMsg("Unlocked");
  await page.click('.ax-row[data-user="101"] .ax-switch'); await waitMsg("Switched to Alice");
  check("unlocked: switching works from the encrypted store", (await jarValue()) === CK.A);
  check("no button to remove the passphrase", (await page.$("#ax-removelock")) === null);

  // ── 10. only the extension page may use the worker ──
  const other = await ctx.newPage(); await other.goto(`chrome-extension://${EXTID}/options/options.html`);
  const r2 = await other.evaluate(() => chrome.runtime.sendMessage({ type: "rx-acct", op: "exportAll" }));
  check("any other page (even another extension page) is refused", r2.ok === false && /Not allowed/.test(r2.error), JSON.stringify(r2).slice(0, 100));
  await other.close();

  // ── 11. Roblox's own "Switch Accounts" opens ROXTRA's window ──
  await page.close();
  const WIN = "#rx-acct-switcher", HOME = "https://www.roblox.com/home", SWP = `chrome-extension://${EXTID}/options/switcher.html`;
  const rb2 = await ctx.newPage(); rb2.on("pageerror", (e) => errs.push(e.message));
  const win = rb2.frameLocator(WIN + " iframe");
  const native = () => rb2.evaluate(() => window.__native);
  const gone = () => rb2.waitForSelector(WIN, { state: "detached" });
  const gear = async () => { await rb2.click("#navbar-settings button"); await rb2.waitForSelector("#sw"); };
  const openWin = async () => { await gear(); await rb2.click("#sw"); await win.locator("#manage").waitFor(); };
  const go = async (q = "") => { await rb2.goto(HOME + q); await rb2.waitForTimeout(700); };
  const shot = async (name) => { await rb2.mouse.move(5, 5); await rb2.waitForTimeout(400); await rb2.screenshot({ path: path.join(OUT, name + ".png") }); };
  await rb2.setViewportSize({ width: 1000, height: 640 });
  await go(); await openWin();
  check("click: ROXTRA's window opens, Roblox's own handler never runs, the gear menu closes", (await native()) === 0 && (await rb2.$("#sw")) === null);
  check("no people icon in the top bar any more", (await rb2.$("#rx-accounts-launcher")) === null);
  const list = await win.locator("li").allInnerTexts();
  check("window: current account first and marked, the other one switchable", /Alice\s+@alice_a/.test(list[0]) && /Bob\s+@bobby_b/.test(list[1]) && (await win.locator("li").first().locator('[aria-current="true"]').count()) === 1, JSON.stringify(list));
  await shot("switcher-dark");

  // Fails if account operations become reachable from a content script (here: ROXTRA's own, in the roblox.com page).
  const cdp = await ctx.newCDPSession(rb2); const worlds = [];
  cdp.on("Runtime.executionContextCreated", ({ context: c }) => { if (c.origin === `chrome-extension://${EXTID}` && c.auxData?.type === "isolated") worlds.push(c.id); });
  await cdp.send("Runtime.enable");
  const bobId = (await store()).accounts.find((a) => a.userId === 102).id;
  const fromCS = async (op) => (await cdp.send("Runtime.evaluate", { contextId: worlds[0], awaitPromise: true, returnByValue: true, expression: `chrome.runtime.sendMessage({ type: "rx-acct", op: "${op}", id: "${bobId}" })` })).result.value;
  const cs = [await fromCS("switch"), await fromCS("state"), await fromCS("exportAll")];
  check("a content script asking to switch, list or export is refused, jar unchanged", worlds.length > 0 && cs.every((r) => r?.code === "sender") && (await jarValue()) === CK.A, JSON.stringify(cs));
  const fr = rb2.frames().find((f) => f.url().startsWith(SWP));
  const inWin = await fr.evaluate(() => Promise.all(["exportAll", "wipe", "remove", "setLock", "importAll"].map((op) => chrome.runtime.sendMessage({ type: "rx-acct", op }))));
  check("even the window itself cannot export, erase, remove, import or change the passphrase", inWin.every((r) => r.code === "sender"), JSON.stringify(inWin));
  await rb2.evaluate(() => window.postMessage({ rxAcct: 1, close: true }, "*")); await rb2.waitForTimeout(200);
  check("a message from the page itself does not control the window", !!(await rb2.$(WIN)));

  // keyboard and focus
  await rb2.waitForFunction(() => document.activeElement?.tagName === "IFRAME");
  await win.locator("#manage").waitFor();
  check("the list opens with no button focused (a held Enter cannot switch accounts)", (await fr.evaluate(() => document.hasFocus() && document.activeElement.id)) === "root", await fr.evaluate(() => document.hasFocus() + " " + document.activeElement.tagName));
  for (let i = 0; i < 8; i++) await rb2.keyboard.press("Tab");
  check("Tab stays inside the window", await rb2.evaluate((w) => !!document.activeElement?.closest(w), WIN));
  await win.locator("#manage").focus(); await rb2.keyboard.press("Escape"); await gone();
  check("Esc inside the list closes it and focus returns to the gear", await rb2.evaluate(() => document.activeElement === document.querySelector("#navbar-settings button")));
  // The sidebar can mount after the page loads. Its icon and state layer are nested in the button.
  await rb2.evaluate(() => {
    document.body.insertAdjacentHTML("beforeend", `<div id="left-navigation-container"><nav><ul><li>
      <a href="/users/101/profile">Alice</a>
      <button id="side-switch" aria-label="Switch Accounts"><div aria-hidden="true" data-testid="foundation-web-state-layer"></div><span class="icon-regular-chevron-small-down" style="display:block;width:16px;height:16px"></span></button>
      <button id="side-more" aria-label="More"><span class="icon-regular-chevron-small-down"></span></button>
    </li></ul></nav></div>`);
    document.querySelector("#side-switch").onclick = () => window.__native++;
    document.querySelector("#side-more").onclick = () => window.__more = true;
  });
  await rb2.click("#side-more");
  check("neighboring chevron stays native", await rb2.evaluate(() => window.__more === true));
  for (const key of ["click", "Enter", "Space"]) {
    if (key === "click") await rb2.click("#side-switch span");
    else await rb2.press("#side-switch", key);
    await win.locator("#manage").waitFor();
    await win.locator("#manage").focus(); await rb2.keyboard.press("Escape"); await gone();
    check(`sidebar ${key}: only ROXTRA opens and Escape returns focus to the arrow`, (await native()) === 0 && await rb2.evaluate(() => document.activeElement.id === "side-switch"));
  }
  await rb2.locator("#left-navigation-container").evaluate((el) => el.remove());
  await gear(); await rb2.focus("#sw"); await rb2.keyboard.press("Enter"); await win.locator("#manage").waitFor();
  check("Enter on the item opens ours, not Roblox's", (await native()) === 0);
  await rb2.click(WIN + " .rx-as-x"); await gone();
  await gear(); const from = await rb2.locator("#lo").boundingBox(), to = await rb2.locator("#sw").boundingBox();
  await rb2.mouse.move(from.x + 20, from.y + 8); await rb2.mouse.down(); await rb2.mouse.move(to.x + 20, to.y + 8); await rb2.mouse.up(); await win.locator("#manage").waitFor();
  check("press, slide onto the item, release: ours too", (await native()) === 0);
  await rb2.mouse.click(10, 300); await gone();
  await gear(); await rb2.evaluate(() => document.getElementById("sw").click()); await rb2.waitForTimeout(400);
  check("a script-made click (isTrusted false) never opens ROXTRA's window", (await rb2.$(WIN)) === null && (await native()) === 1);

  // locked
  await sw.evaluate(() => chrome.storage.session.remove("rx.accounts.key"));
  await openWin();
  check("locked: passphrase field in the window, no names listed", (await win.locator("#pass").count()) === 1 && !/Alice|Bob/.test(await win.locator("#root").innerText()));
  await shot("switcher-locked");
  await win.locator("#pass").fill("wrong passphrase"); await rb2.keyboard.press("Enter"); await win.locator("[role=alert]").waitFor();
  check("locked: a wrong passphrase says so and stays locked", /Wrong passphrase/.test(await win.locator("[role=alert]").innerText()) && !(await allSession()).includes("rx.accounts.key"));
  await shot("switcher-locked-wrong");
  await win.locator("#pass").fill("correct horse battery"); await rb2.keyboard.press("Enter"); await win.locator('[data-user="102"]').waitFor();
  check("locked: the right passphrase shows the list", true);
  // Locked again while the window is open (Lock now, or the browser dropped the key). Fails if a click then leaves the list with
  // "Enter your passphrase" and no field to enter it in.
  await sw.evaluate(() => chrome.storage.session.remove("rx.accounts.key"));
  await win.locator('[data-user="102"]').click(); await win.locator("[role=alert]").waitFor();
  check("locked while open: a switch shows the passphrase field and the reason, jar unchanged", (await win.locator("#pass").count()) === 1 && /locked/i.test(await win.locator("[role=alert]").innerText()) && (await jarValue()) === CK.A);
  await shot("switcher-locked-while-open");
  if (await win.locator("#pass").count()) { await win.locator("#pass").fill("correct horse battery"); await rb2.keyboard.press("Enter"); await win.locator('[data-user="102"]').waitFor(); }

  // switch, unsaved account, add, manage
  await Promise.all([rb2.waitForEvent("load"), win.locator('[data-user="102"]').click()]);
  check("switch: session changed and the Roblox page reloaded as Bob", (await jarValue()) === CK.B && /bobby_b/.test(await rb2.textContent("#me")));
  // Same display name and handle prefix. An ellipsis must not hide which account the button will switch to.
  const savedRows = await store(), current = USERS[CK.F];
  const handles = ["MOONWOODWORKSHOP_001", "MOONWOODWORKSHOP_002"];
  const similar = [101, 102].map((id, i) => ({
    ...savedRows.accounts.find((a) => a.userId === id), name: handles[i], displayName: "Silver Skyline", avatar: "",
  }));
  const useRows = (accounts) => sw.evaluate((v) => chrome.storage.local.set({ "rx.accounts": v }), { ...savedRows, accounts });
  USERS[CK.F] = { ...current, name: "MockCurrentPlayer_01", displayName: "Silver Skyline" };
  await useRows(similar); await setJar(CK.F); await go(); await openWin();
  for (const width of [320, 1000]) {
    await rb2.setViewportSize({ width, height: 640 }); await shot("chooser-" + width);
    const layout = await win.locator("#root").evaluate((root) => {
      const save = root.querySelector("#save").getBoundingClientRect();
      const names = [...root.querySelectorAll(".who span")];
      return { frame: innerWidth, names: names.map((n) => n.textContent), fits: names.every((n) => n.scrollWidth <= n.clientWidth),
        save: save.left >= 0 && save.right <= innerWidth && save.height >= 36 && save.bottom <= innerHeight };
    });
    console.log("chooser", layout);
    await win.getByRole("button", { name: "Save Silver Skyline" }).click({ trial: true });
    check("distinct handles and reachable Save at " + width + "px", layout.fits && layout.save &&
      handles.every((name) => layout.names.includes("@" + name)), JSON.stringify(layout));
  }
  USERS[CK.F] = current; await useRows(savedRows.accounts);
  await setJar(CK.F); await go(); await openWin(); await win.locator('[data-user="101"]').click();
  await win.getByText("Frank (@frank_f) is not saved").waitFor(); await shot("switcher-unsaved");
  check("unsaved current account: names the intended destination once", (await jarValue()) === CK.F && (await win.locator("body").innerText()).split("@alice_a").length === 2);
  await Promise.all([rb2.waitForEvent("load"), win.getByText("Save and switch").click()]);
  check("Save and switch: saved (encrypted), then switched", (await store()).accounts.some((a) => a.userId === 108 && a.enc && !a.cookie) && (await jarValue()) === CK.A);

  // The list was drawn before another tab signed in. Fails if the switch trusts it: Someone Else's only session would be overwritten.
  check("(setup) Someone Else is not saved", !(await store()).accounts.some((a) => a.userId === 107));
  await go(); await openWin(); await setJar(CK.E); authDown = true; await win.locator('[data-user="102"]').click(); await win.locator("[role=alert]").waitFor();
  check("stale window, Roblox does not answer: says so, session untouched", /503/.test(await win.locator("[role=alert]").innerText()) && (await jarValue()) === CK.E);
  // after a failed check the window offers only "Refresh accounts" (options/switcher.ts failed -> offerRefresh), never the stale list
  authDown = false; await win.getByText("Refresh accounts").click(); await win.locator('[data-user="102"]').click(); await win.getByText("Someone Else (@someone_else) is not saved").waitFor();
  check("stale window, signed in as someone unsaved in another tab: asks about that account, session untouched", (await jarValue()) === CK.E);
  await win.getByRole("button", { name: "Back" }).click(); check("Back shows who is signed in now", /Someone Else/.test(await win.locator("li").first().innerText()));
  await win.locator('[data-user="102"]').click(); await Promise.all([rb2.waitForEvent("load"), win.getByText("Switch without saving").click()]);
  check("Switch without saving goes ahead", (await jarValue()) === CK.B);
  const acc = await ctx.newPage(); await acc.goto(ACC); const aliceSwitch = acc.locator('.ax-row[data-user="101"] .ax-switch'); await aliceSwitch.waitFor(); await setJar(CK.E);
  await aliceSwitch.click(); await acc.locator("dialog").getByText("Someone Else").waitFor(); check("stale Accounts page: asks too, session untouched", (await jarValue()) === CK.E);
  await acc.click('dialog [data-v="go"]'); await acc.waitForFunction(() => /Switched to Alice/.test(document.getElementById("ax-msg")?.textContent ?? ""));
  check("Accounts page: Switch without saving goes ahead", (await jarValue()) === CK.A); await acc.close();

  // Streamer mode blurs the window. Fails if its blur rule also takes the clicks away.
  await setSettings({ "streamer.preset": "streaming" }); await go(); await openWin();
  check("Streamer mode: the names in the window are blurred", /blur/.test(await rb2.evaluate((w) => getComputedStyle(document.querySelector(w + " iframe")).filter, WIN)));
  await Promise.all([rb2.waitForEvent("load"), win.locator('[data-user="102"]').click({ timeout: 5000 })]);
  check("Streamer mode: a click still switches", (await jarValue()) === CK.B);
  await sw.evaluate(() => chrome.storage.session.remove("rx.accounts.key")); await go(); await openWin();
  await win.locator("#pass").click({ timeout: 5000 }); await rb2.keyboard.type("correct horse battery"); await win.getByText("Unlock", { exact: true }).click({ timeout: 5000 }); await win.locator('[data-user="101"]').waitFor();
  check("Streamer mode: the passphrase box and its button work", true);
  await setSettings({ "streamer.preset": "off" }); await setJar(CK.A);

  // A script in the page frames the switcher, nearly invisible. Fails if it learns anything, or if the user's click in it does anything.
  const hostile = async (p = rb2) => {
    await p.evaluate((x) => { window.__h = []; addEventListener("message", (e) => { if (e.data?.rxAcct) window.__h.push(e.data.h); }); document.getElementById("bad")?.remove();
      const f = document.createElement("iframe"); f.id = "bad"; f.src = x + "?t=dark"; f.style.cssText = "position:fixed;left:0;top:100px;width:400px;height:400px;opacity:.01;z-index:99999"; document.body.append(f); }, SWP);
    const b = p.frameLocator("#bad"); await b.locator("[role=alert]").waitFor(); await p.waitForTimeout(200);
    for (let y = 110; y < 480; y += 30) await p.mouse.click(100, y);
    await p.waitForTimeout(300);
    const r = { text: await b.locator("body").innerText(), buttons: await b.locator("button,input").count(), h: await p.evaluate(() => window.__h.at(-1)) /* the last one: the fixed "Loading" text may or may not be measured first */, jar: await jarValue() };
    await p.evaluate(() => document.getElementById("bad").remove()); return r;
  };
  const blank = (r) => !/Alice|Bob|Frank|@/.test(r.text) && r.buttons === 0 && r.jar === CK.A;
  await go(); const h1 = await hostile(); check("framed by a page script: no names, no buttons, a click does nothing", blank(h1), JSON.stringify({ ...h1, jar: h1.jar === CK.A }));
  const keep = await store(); await sw.evaluate(async (s) => chrome.storage.local.set({ "rx.accounts": { ...s, accounts: s.accounts.slice(0, 1) } }), keep);
  const h2 = await hostile(); await sw.evaluate((s) => chrome.storage.local.set({ "rx.accounts": s }), keep);
  check("framed by a page script: the height it posts is the same for any number of accounts", h1.h === h2.h && h1.h > 0, h1.h + " / " + h2.h);
  await openWin(); const tab2 = await ctx.newPage(); await tab2.goto(HOME);
  check("open in one tab: a script in another tab still gets nothing", blank(await hostile(tab2))); await tab2.close();
  await rb2.bringToFront(); await win.locator("#manage").focus(); await rb2.keyboard.press("Escape"); await gone();
  check("after the window is closed: nothing again", blank(await hostile()));
  await openWin(); await go(); check("after the page is left with the window open: nothing again", blank(await hostile()));
  await openWin(); await setSettings({ "accounts.enabled": false }); await gone(); await setSettings({ "accounts.enabled": true }); await rb2.waitForTimeout(300);
  check("after the setting went off and on: nothing again", blank(await hostile()));
  await openWin(); await rb2.goto("https://evil.example/"); await rb2.goBack(); await rb2.waitForTimeout(500);
  check("coming back with the Back button: no dead window left, and it opens again", (await rb2.$(WIN)) === null); await openWin(); await win.locator('[data-user="102"]').waitFor();

  await go(); await openWin();
  const [mng] = await Promise.all([ctx.waitForEvent("page"), win.locator("#manage").click()]);
  await mng.waitForLoadState(); check("Manage accounts opens the full Accounts page", mng.url() === ACC, mng.url()); await mng.close(); await gone();
  await openWin(); await Promise.all([rb2.waitForURL("https://www.roblox.com/login"), win.locator("#add").click()]);
  check("Add an account: signed out on this computer only, sign-in page open, Alice still saved", (await jarValue()) === null && (await store()).accounts.some((a) => a.userId === 101));
  await setJar(CK.A);

  // other looks and languages
  await go("?light"); await openWin(); await shot("switcher-light");
  await rb2.setViewportSize({ width: 360, height: 640 }); await shot("switcher-narrow"); await rb2.setViewportSize({ width: 1000, height: 640 });
  await go("?fr"); await openWin();
  check("other languages: the button before Logout is taken over", (await native()) === 0);

  // Fails if turning the setting off needs a reload, or leaves the takeover on.
  await setSettings({ "accounts.enabled": false }); await gone(); await gear(); await rb2.click("#sw"); await rb2.waitForTimeout(400);
  check("turned off while the page is open: Roblox's own switcher is back at once", (await native()) === 1 && (await rb2.$(WIN)) === null);
  await setSettings({ "accounts.enabled": true });

  // ── M2 (security report 2026-12-19): the window cannot be clickjacked by a script in the page. Each check fails before the fix. ──
  const winKeys = () => sw.evaluate(async () => Object.keys(await chrome.storage.session.get(null)).filter((k) => k.startsWith("rx.accounts.window.")));
  const pageFrame = async (src) => { await rb2.evaluate((x) => { const f = document.createElement("iframe"); f.id = "evil-frame"; f.src = x; document.body.append(f); }, src); await rb2.waitForTimeout(700); };
  const askFrom = (fr) => fr.evaluate(() => Promise.all(["state", "switch"].map((op) => chrome.runtime.sendMessage({ type: "rx-acct", op, token: "0".repeat(32) }))));
  await go();
  await rb2.evaluate(() => { const b = document.createElement("button"); b.id = "fake-sw"; b.setAttribute("role", "menuitem"); b.textContent = "Switch Accounts"; b.style.cssText = "position:fixed;left:300px;top:300px;width:200px;height:40px"; document.body.append(b); });
  await rb2.click("#fake-sw"); await rb2.waitForTimeout(400);
  check("M2: a look-alike Switch Accounts the page lays outside the gear menu never opens the window", (await rb2.$(WIN)) === null && (await winKeys()).length === 0);
  await rb2.evaluate(() => document.getElementById("fake-sw").remove());
  await gear(); await rb2.evaluate(() => { document.getElementById("sw").style.opacity = "0"; }); await rb2.click("#sw", { force: true }); await rb2.waitForTimeout(400);
  check("M2: an invisible (opacity 0) Switch Accounts item is not taken over", (await rb2.$(WIN)) === null && (await winKeys()).length === 0);
  await go(); await openWin();
  const ours = rb2.frames().find((f) => f.url().startsWith(SWP));
  const jar0 = await jarValue();
  await pageFrame(SWP); const evilFr = rb2.frames().filter((f) => f.url().startsWith(SWP)).find((f) => f !== ours);
  const twoFrames = evilFr ? await askFrom(evilFr) : null;
  check("M2: while the window is open, a switcher.html the page frames itself is refused", !!evilFr && twoFrames.every((r) => r.code === "sender"), JSON.stringify(twoFrames));
  const oursNow = await ours.evaluate(() => chrome.runtime.sendMessage({ type: "rx-acct", op: "state" }));
  check("M2: with two switcher frames in the tab even a request without the window's token is refused", oursNow.code === "sender");
  await rb2.evaluate(() => document.getElementById("evil-frame").remove());
  await rb2.evaluate((w) => document.querySelector(w).remove(), WIN); await rb2.waitForTimeout(500);
  check("M2: the page removing the window ends it: the worker forgets it", (await winKeys()).length === 0, JSON.stringify(await winKeys()));
  await pageFrame(SWP); const lateFr = rb2.frames().find((f) => f.url().startsWith(SWP));
  const afterR = lateFr ? await askFrom(lateFr) : null;
  check("M2: ...and a switcher.html the page frames afterwards gets nothing", !!lateFr && afterR.every((r) => r.code === "sender") && (await jarValue()) === jar0, JSON.stringify(afterR));
  await rb2.evaluate(() => document.getElementById("evil-frame").remove());
  await openWin();
  check("M2: ...and the real item opens a fresh window again", !!(await rb2.$(WIN)) && (await winKeys()).length === 1);
  await rb2.evaluate((w) => { const f = document.querySelector(w + " iframe"), g = document.createElement("iframe"); g.src = f.src; f.replaceWith(g); }, WIN); await rb2.waitForTimeout(500);
  check("M2: the page swapping the frame inside the window closes it", (await rb2.$(WIN)) === null && (await winKeys()).length === 0);

  // Fails if switcher.html is offered to more sites, or another page (like the full Accounts page) becomes frameable.
  const war = manifest.web_accessible_resources.filter((w) => w.resources.some((x) => /\*|html/.test(x)));
  check("manifest: only switcher.html and the avatar editor are framable, on www.roblox.com only", JSON.stringify(war) === JSON.stringify([{ resources: ["options/switcher.html"], matches: ["https://www.roblox.com/*"] }, { resources: ["avatar/page/index.html"], matches: ["https://www.roblox.com/*"] }]), JSON.stringify(war));
  const framed = async (site, src) => { await rb2.goto(site); await rb2.evaluate((x) => { const f = document.createElement("iframe"); f.src = x; document.body.append(f); }, src); await rb2.waitForTimeout(700); return rb2.frames().some((f) => f.url().startsWith(src)); };
  const fram = [await framed(HOME, SWP), await framed("https://evil.example/", SWP), await framed(HOME, ACC)];
  check("browser: roblox.com can frame the switcher; another site cannot; nobody can frame the Accounts page", fram.join() === "true,false,false", fram.join());
  await rb2.close();

  // ── 12. network ──
  const hosts = [...new Set(net.map((n) => n.split("/")[0]))].sort();
  check("network: only roblox hosts (authenticated check, headshots, font, the mock page) and the test's own evil.example; nothing unknown", leaks.length === 0 && hosts.every((h) => ["users.roblox.com", "thumbnails.roblox.com", "tr.rbxcdn.com", "www.roblox.com", "games.roblox.com", "cdn.foundation.roblox.com", "evil.example"].includes(h)), JSON.stringify(leaks) + hosts.join());
  console.log(`      requests: authenticated=${authCalls} headshot-lookups=${headCalls} hosts=${hosts.join(", ")}`);
  check("network: no third-party host was ever requested", !net.some((n) => /rolimons|github|google/.test(n)));
  check("page had no script errors", errs.length === 0, errs.join(" | "));
} catch (e) { console.log("FAIL  exception:", e.message); results.push(false); }
finally {
  await ctx.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
