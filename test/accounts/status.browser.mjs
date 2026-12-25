// Account info rows, the login reminder, and appearing offline or In Studio: node build.mjs --test && RX_OUT=dist-test node test/accounts/status.browser.mjs
// Breaks if: the theme or your status changes without the confirm, the rule that hides you stops anything but the one address or stays after the
// switch is off, a private row is readable in streamer mode, the reminder moves the login form, or "More about this account" is not last after
// Roblox draws late or again.
import assert from "node:assert/strict";
import { openBrowser } from "../browser.mjs";
import { barPage } from "../look/bar.mjs";
import { closeWelcome, press, until } from "../look/page.mjs";

const SHOTS = process.env.SHOTS ?? "test/shots/topbar", THEME = "https://accountsettings.roblox.com/v1/themes/User/10", PULSE = "https://apis.roblox.com/user-heartbeats-api/pulse";
const b = await openBrowser({ settings: { "peek.enabled": false, "account.themeSwitcher": true } });
const patched = [], pulses = [], set = { theme: "Dark", kind: 1, patch: 200 };
const routes = {
  "https://users.roblox.com/v1/users/authenticated": { id: 10, name: "mika" }, "https://users.roblox.com/v1/users": { data: [] },
  "https://apis.roblox.com/player-hydration-service/v1/players/signed": { playerInfo: { isOriginalUser: false, originalAccountCreationTimestampMs: "1262304000000" } },
  "https://itemconfiguration.roblox.com/v1/permissions/*": { isActionAllowed: true },
  [THEME]: (q) => { if (q.method() === "GET") return { json: { themeType: set.theme } }; patched.push(JSON.parse(q.postData())); if (set.patch === 200) set.theme = patched.at(-1).themeType; return { status: set.patch, json: {} }; },
  "https://presence.roblox.com/v1/presence/users": () => ({ json: { userPresences: [{ userId: 10, userPresenceType: set.kind }] } }),
  [PULSE]: (q) => { pulses.push(JSON.parse(q.postData())); return { json: {} }; },
  "https://*": () => ({ json: { data: [] } }),
};
const names = [], step = async (name, run) => { try { await run(); console.log(`ok   ${name}`); } catch (e) { names.push(name); console.log(`FAIL ${name}\n     ${String(e?.stack ?? e).split("\n").slice(0, 8).join("\n     ")}`); } };
const shot = async (p, name) => { if (SHOTS) { await p.waitForTimeout(400); await p.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const yes = async (p, name) => { const l = p.getByRole("button", { name, exact: true }); await until(() => l.isEnabled(), true, "awake"); await l.click(); };
const ACCOUNT = (mode) => barPage({ mode, content: `<div id="user-account"><div id="react-user-account-base"><h1>Settings</h1><div id="settings-container"><div class="settings-left-navigation"><ul class="menu-vertical" role="tablist"><li id="info" role="tab" class="menu-option"><a class="menu-option-content active" href="#!/info">Account info</a></li><li id="privacy" role="tab" class="menu-option"><a class="menu-option-content" href="#!/privacy">Privacy</a></li></ul><div class="tab-content rbx-tab-content" style="width:640px"><div role="tabpanel" class="tab-pane active"><h2>Account Info</h2><p>Display Name: Mika</p></div></div></div></div></div></div>` });
// the page's own request, as Roblox's script sends it, and one that must never be touched: a game launch
const send = (p, url) => p.evaluate((u) => fetch(u, { method: "POST", credentials: "include", headers: { "content-type": "application/json" }, body: "{}" }).then((r) => r.status, () => "blocked"), url);
try {
  await closeWelcome(b.ctx);
  // the yes belongs to a login: a made-up one, and the worker's own question who that is
  await b.ctx.addCookies([{ name: ".ROBLOSECURITY", value: "fake-login", domain: ".roblox.com", path: "/", secure: true, httpOnly: true }]);
  await b.ctx.route("https://users.roblox.com/v1/users/authenticated", (r) => r.fulfill({ json: { id: 10, name: "mika" }, headers: { "access-control-allow-origin": "*" } }));
  let p = await b.page("/my/account#!/info", ACCOUNT("dark"), routes);
  const info = () => p.locator("#rx-account-info"), row = (t) => info().locator(".row", { hasText: t });
  await step("Account info: three rows, on that tab only", async () => {
    await row("Theme").waitFor(); await row("First account").waitFor(); await row("Trusted Creator").waitFor();
    assert.match(await row("First account").innerText(), /No · first one made/); assert.match(await row("Trusted Creator").innerText(), /Yes/);
    await until(() => info().locator(".row b:first-child").allInnerTexts().then((l) => l.filter((x) => /First|Trusted|Theme/.test(x)).length), 3, "each once");
    await shot(p, "account-dark");
    await p.evaluate(() => { location.hash = "#!/privacy"; }); await until(() => info().isVisible(), false, "another tab");
    await p.evaluate(() => { location.hash = "#!/info"; }); await until(() => info().isVisible(), true, "back");
    await b.set({ "streamer.preset": "streaming" });
    await until(() => row("First account").locator("> :last-child").evaluate((e) => getComputedStyle(e).filter), /blur|opacity\(0\)/, "masked");
    await b.set({ "streamer.preset": "off" });
  });
  await step("last in the tab, also when Roblox draws late or again, and one card", async () => {
    const tab = ".rbx-tab-content", last = () => p.locator(tab).evaluate((t) => { const own = t.querySelector(".tab-pane"), us = t.querySelector("#rx-account-info"); return !!own && t.lastElementChild === us && us.getBoundingClientRect().top >= own.getBoundingClientRect().bottom; });
    const again = (wait) => p.evaluate(async ([sel, ms]) => { const t = document.querySelector(sel); for (const e of t.querySelectorAll(".tab-pane")) e.remove(); await new Promise((r) => setTimeout(r, ms)); const n = document.createElement("div"); n.className = "tab-pane active"; n.style.height = "300px"; t.append(n); }, [tab, wait]);
    await until(last, true, "last"); await again(0); await until(last, true, "drawn again"); await again(400); await until(last, true, "drawn again, late");
    await p.evaluate((sel) => { const t = document.querySelector(sel), n = t.cloneNode(false); t.replaceWith(n); }, tab);
    await p.waitForTimeout(300); assert.equal(await info().count(), 0, "not alone in an empty tab");
    await p.evaluate((sel) => { document.querySelector(sel).innerHTML = '<div class="tab-pane active" style="height:300px"></div>'; }, tab); await until(last, true, "a new, empty tab first");
    const names = await info().locator(".row b:first-child").allInnerTexts(); assert.deepEqual(names.filter((x) => /First|Trusted|Theme/.test(x)), ["First account", "Trusted Creator Program", "Theme"]);
    const css = (l, ...k) => l.evaluate((e, ks) => ks.map((x) => getComputedStyle(e)[x]), k);
    assert.deepEqual(await css(info().locator(".card"), "borderTopLeftRadius", "borderTopWidth"), ["12px", "1px"]); assert.deepEqual(await css(row("First account"), "paddingTop", "paddingLeft"), ["16px", "20px"]);
  });
  await step("theme: asks, Cancel changes nothing, a refusal leaves it as it was, yes saves once", async () => {
    const light = info().getByRole("radio", { name: "Light" }).or(info().getByRole("button", { name: "Light" })).first();
    await press(light); await press(p.getByRole("button", { name: "Cancel" })); assert.deepEqual(patched, []);
    set.patch = 400; await press(light); await yes(p, "Use Light"); await p.getByText("Roblox did not accept the change.").waitFor();
    assert.match(await p.evaluate(() => document.body.className), /dark-theme/); assert.equal(patched.splice(0).length, 1);
    set.patch = 200; await press(light); await yes(p, "Use Light");
    await until(() => p.evaluate(() => document.body.className), /light-theme/, "light now");
    assert.deepEqual(patched.splice(0), [{ themeType: "Light" }]); await shot(p, "account-light");
  });
  await step("a pack made for one mode says so", async () => {
    await b.worker.evaluate(() => chrome.storage.local.set({ "roxtra.themeCss": { css: "/* pack (2) */\n", mode: "dark", name: "Night" } }));
    await p.close(); p = await b.page("/my/account#!/info", ACCOUNT("dark"), routes);
    await row("Your theme pack or look keeps this browser dark").waitFor();
    await b.worker.evaluate(() => chrome.storage.local.remove("roxtra.themeCss"));
  });
  await step("the login page: a reminder in the card, which stays where and as wide as Roblox has it", async () => {
    await p.close();
    // the layers of the real page (looked at signed out, 2026-12-25): a row around the card, so a note beside it pushes the card away
    const LOGIN = barPage({ signedIn: false, content: `<div id="react-login-web-app" class="login-container"><div id="background-image" style="display:flex;justify-content:center;align-items:center;height:700px"><div class="login-content-wrapper" style="display:flex;flex-direction:column"><div id="login-base" class="login-base-container" style="display:flex;align-items:center"><div class="section-content login-section" style="max-width:400px;background:#272930;padding:15px"><h1 class="login-header" style="text-align:center">Login to Roblox</h1><div id="login-form"><input id="login-username" style="width:332px;box-sizing:border-box"></div></div></div></div></div></div>` });
    p = await b.page("/login", LOGIN, routes);
    const note = p.locator('[data-rx-slot="accounts/notice"]');
    await note.getByText("Is this www.roblox.com?").waitFor();
    const [n, card, form, row] = await Promise.all([note, p.locator(".login-section"), p.locator("#login-form"), p.locator("#background-image")].map((x) => x.boundingBox())), all = JSON.stringify([n, card, form, row]);
    assert.ok(Math.abs(card.width - 362) < 1 && Math.abs(card.x + card.width / 2 - row.x - row.width / 2) < 1, `the card is moved or wider: ${all}`);
    assert.ok(Math.abs(n.width - 332) < 1 && n.y > card.y && Math.abs(n.y + n.height - form.y) < 1, `the note isn't between heading and form: ${all}`); assert.ok(Math.abs(n.height - 68) < 1, `more than the space kept free: ${all}`);
    await shot(p, "login-dark");
    await p.close(); p = await b.page("/login", LOGIN.replace('class="login-header"', 'id="login-foundation-heading"'), routes); // the other design Roblox shows
    await p.locator('.login-section > [data-rx-slot="accounts/notice"]').getByText("Is this www.roblox.com?").waitFor();
  });
  await step("appear offline: off sends as always; asked first; then only that one address stops", async () => {
    await p.close(); p = await b.page("/charts", barPage(), routes);
    assert.equal(await send(p, PULSE), 200);
    await b.set({ "presence.offline": true });
    await p.getByText("Appear offline?").waitFor(); assert.equal(await send(p, PULSE), 200, "nothing before the yes");
    await shot(p, "offline-confirm-dark");
    await yes(p, "Appear offline"); await p.getByText("You appear offline on Roblox's website now.").waitFor();
    assert.equal(await send(p, PULSE), "blocked");
    assert.equal(await send(p, "https://gamejoin.roblox.com/v1/join-game"), 200, "a launch is never touched"); assert.equal(await send(p, "https://presence.roblox.com/v1/presence/users"), 200);
    await b.set({ "presence.offline": false });
    await until(() => send(p, PULSE), 200, "back the moment it is off");
    assert.deepEqual(await b.worker.evaluate(async () => [(await chrome.declarativeNetRequest.getSessionRules()).length, (await chrome.declarativeNetRequest.getDynamicRules()).length]), [0, 0]);
  });
  await step("In Studio: asked first, then sent, and not while you play", async () => {
    pulses.length = 0; await b.set({ "presence.studio": true });
    await p.getByText("Appear as In Studio?").waitFor(); assert.equal(pulses.length, 0);
    await yes(p, "Show In Studio");
    await until(() => pulses.length, 1, "one at once"); assert.deepEqual(pulses[0].locationInfo, { studioLocationInfo: { placeId: 0 } });
    set.kind = 2; pulses.length = 0;
    await p.close(); p = await b.page("/charts", barPage(), routes);
    await p.waitForTimeout(2500); assert.equal(pulses.length, 0, "in a game: silent");
    set.kind = 1; await b.set({ "presence.studio": false });
  });
  const bad = b.errors.filter((e) => /TypeError|ReferenceError/i.test(e));
  if (bad.length) { names.push("console"); console.log("FAIL console", bad.slice(0, 5)); }
} finally { await b.close(); }
console.log(names.length ? `${names.length} failed` : "all passed");
process.exitCode = names.length ? 1 : 0;
