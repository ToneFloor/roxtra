// ROXTRA's side of Roblox's settings page: saving beside our own page, one search for both sides, Roblox's router and its redrawn menu, the keyboard, narrow
// windows, links, and our item in the gear menu. ALL MOCK: /my/account and the gear menu need a login, so both pages are mocked (page.route) with markup
// copied from docs/port/specs/live-selectors.md ("/my/account" and "Gear menu"). Not proven in a real logged-in browser: see the report for the live checklist.
// What loads before it is opened, a covered panel, half-typed Roblox text and the look of both sides: settings-ui/panel.browser.mjs.
// Run: node build.mjs --test && RX_OUT=dist-test node test/e2e-rxsettings.mjs   (SHOTS=<dir> for screenshots)
import path from "node:path"; import fs from "node:fs";
import { launchTempContext, makeTempProfile } from "./temp-profile.mjs";
import { TABS } from "./settings-ui/account.mock.mjs";
import { SECTIONS, SETTINGS as OPTIONS, closeImport, closeInstallTab, go, isOn, putFile, report, row, sayReset, search, show, sleep, still, sw as swOf, undo, until } from "./settings-ui/page.mjs";

const EXT = path.resolve(process.env.RX_OUT ?? "dist", "chrome");
const OUT = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(OUT, { recursive: true });
const files = makeTempProfile("rx-rxs-files-"); // the export; removed with the profile
const ctx = await launchTempContext("rx-rxs-", { channel: "chromium", headless: true, viewport: { width: 1280, height: 1000 },
  args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
ctx.setDefaultTimeout(10_000); // one step that stops costs 10 seconds, not 30
const { check, part, end } = report();
const cors = { "access-control-allow-origin": "https://www.roblox.com", "access-control-allow-credentials": "true", "access-control-allow-headers": "content-type,x-csrf-token", "access-control-allow-methods": "GET,POST,OPTIONS" };

// ───────── the mock Roblox pages ─────────
const THEME_CSS = `
body{margin:0;font:14px/1.4 system-ui,sans-serif;background:var(--color-surface-0);color:var(--color-content-default)}
.dark-theme{--color-surface-0:#121316;--color-surface-100:#1d1f23;--color-surface-300:#2e3036;--color-content-default:#dcdde1;--color-content-emphasis:#fff;--color-common-heavy-divider:#5b5e68;--color-system-emphasis:#3f6bff}
.light-theme{--color-surface-0:#f2f4f5;--color-surface-100:#fff;--color-surface-300:#dfe2e6;--color-content-default:#393b3d;--color-content-emphasis:#000;--color-common-heavy-divider:#b8bcc2;--color-system-emphasis:#335fff}
#navbar{height:48px;background:var(--color-surface-100);display:flex;align-items:center;justify-content:flex-end;padding:0 16px}
#navbar ul,.menu-vertical{list-style:none;margin:0;padding:0}
#navbar-settings button{width:40px;height:32px;border:0;border-radius:6px;background:var(--color-surface-300);color:inherit}
#content{max-width:1000px;margin:0 auto}
.settings-left-navigation{display:flex;align-items:flex-start;width:100%}
.tab-content{flex:1;min-width:0}
.foundation-web-menu{width:240px;background:var(--color-surface-100);border:1px solid var(--color-common-heavy-divider);border-radius:10px;padding:8px}
.foundation-web-menu-item{display:flex;position:relative;padding:10px 14px;color:var(--color-content-default);text-decoration:none;border:0;background:none;width:100%;font:14px system-ui;border-radius:6px;cursor:pointer}
.foundation-web-menu-item:hover,.foundation-web-menu-item:focus{background:var(--color-surface-300)}
.foundation-web-menu-item:focus-visible{outline:2px solid var(--color-system-emphasis)}
[data-radix-popper-content-wrapper]{position:fixed;top:52px;right:16px;z-index:50}
`;
const ITEM_CLS = "relative clip group/interactable focus-visible:outline-focus disabled:outline-none foundation-web-menu-item flex items-center content-default text-truncate-split focus-visible:hover:outline-none cursor-pointer stroke-none bg-none text-align-x-left width-full text-body-large padding-x-large padding-y-medium gap-x-large radius-medium";
const LAYER = `<div aria-hidden="true" data-testid="foundation-web-state-layer" class="absolute inset-[0] transition-colors"></div>`;
const NAVBAR = (odd) => `<div id="navbar"><ul><li id="navbar-settings" class="navbar-icon-item"><button class="btn-navigation-nav-settings-md" aria-label="Settings" aria-haspopup="true" aria-controls="radix-7" data-state="closed"><span id="settings-icon"><span id="nav-settings" class="icon-regular-gear">&#9881;</span></span></button></li></ul></div>
<script>(() => {
  const btn = document.querySelector("#navbar-settings button"); const odd = ${JSON.stringify(!!odd)};
  const item = (tag, label, href) => tag === "a" ? '<a role="menuitem" href="' + href + '" class="${ITEM_CLS}" tabindex="0" data-orientation="vertical" data-radix-collection-item>${LAYER.replace(/"/g, '\\"')}<span>' + label + '</span></a>'
    : '<button role="menuitem" class="${ITEM_CLS}" tabindex="-1" data-orientation="vertical" data-radix-collection-item>${LAYER.replace(/"/g, '\\"')}<span>' + label + '</span></button>';
  let wrap = null;
  const close = () => { wrap?.remove(); wrap = null; btn.setAttribute("data-state", "closed"); };
  const open = () => setTimeout(() => {   // Radix renders the portal a moment after the click
    wrap = document.createElement("div"); wrap.setAttribute("data-radix-popper-content-wrapper", "");
    wrap.innerHTML = '<div id="radix-7" role="dialog" aria-label="Settings" data-state="open" class="foundation-web-portal-zindex"><div role="menu" class="foundation-web-menu bg-surface-100 stroke-standard stroke-default shadow-transient-high radius-large nav-foundation-menu"><div role="group" class="padding-small">'
      + (odd ? item("a", "Other", "https://www.roblox.com/other") : item("a", "Settings", "https://www.roblox.com/my/account"))
      + item("a", "Quick Sign In", "https://www.roblox.com/crossdevicelogin/ConfirmCode") + item("a", "Help", "https://www.roblox.com/help") + item("b", "Switch Accounts") + item("b", "Logout") + '</div></div></div>';
    document.body.append(wrap); btn.setAttribute("data-state", "open");
    // stand-in for Radix's own roving focus: it only knows the items it rendered
    const known = [...wrap.querySelectorAll("[role=menuitem]")];
    wrap.querySelector("[role=menu]").addEventListener("keydown", (e) => {
      const i = known.indexOf(document.activeElement); window.__radixKeys = (window.__radixKeys || 0) + 1;
      if (e.key === "ArrowDown") known[(i + 1) % known.length].focus(); else if (e.key === "ArrowUp") known[(i - 1 + known.length) % known.length].focus(); else if (e.key === "Escape") close();
    });
    wrap.addEventListener("click", (e) => { const it = e.target.closest("[role=menuitem]"); if (it && known.includes(it)) close(); });
    known[0].focus();
  }, 60);
  btn.addEventListener("click", () => (wrap ? close() : open()));
})();</script>`;
const accountHtml = () => `<!doctype html><html><head><meta charset="utf-8"><meta name="user-data" data-userid="4242" data-name="pawtester" data-displayname="Paw Tester"><title>Settings</title><style>${THEME_CSS}</style></head>
<body class="rbx-body theme-default dark-theme">${NAVBAR(false)}
<div id="content"><div id="user-account" class="row page-content">
<div id="react-user-account-base"><h1>Settings</h1><div id="settings-container"><div class="mobile-navigation-dropdown"></div>
<div class="settings-left-navigation"><ul class="menu-vertical" role="tablist"></ul><div class="tab-content rbx-tab-content"></div></div></div></div></div></div>
<script>(() => {
  window.__nav = []; navigation.addEventListener("navigate", (e) => window.__nav.push(e.destination.url));   // every same-document navigation, whoever makes it
  const TABS = ${JSON.stringify(TABS)};
  const known = (t) => TABS.some((x) => x[0] === t), tabOf = () => (/^#!\\/([a-z-]+)/.exec(location.hash) || [])[1] || "";
  const ul = () => document.querySelector("ul.menu-vertical"), box = () => document.querySelector("div.tab-content.rbx-tab-content");
  function tabs() { const u = ul(); u.innerHTML = TABS.map(([id, l]) => '<li id="' + id + '" role="tab" class="menu-option"><a class="menu-option-content" href="#!/' + id + '"><span class="font-caption-header">' + l + '</span><span class="rbx-tab-subtitle"></span></a></li>').join(""); paint(); }
  function paint() { const cur = known(tabOf()) ? tabOf() : (window.__cur || "info"); window.__cur = cur;
    ul().querySelectorAll("li a").forEach((a) => { const on = a.getAttribute("href") === "#!/" + cur; a.className = "menu-option-content" + (on ? " active" : ""); if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    const t = TABS.find((x) => x[0] === cur); box().innerHTML = '<div class="setting-section"><span class="text-title-large">' + t[1] + '</span><div class="form-group settings-text-field-container"><span class="text-body-medium">Roblox owned content for ' + cur + '</span><button class="account-change-settings-button">Change</button></div></div>'; }
  if (!location.hash) history.replaceState(null, "", "#!/info");
  if (location.hash && !known(tabOf())) history.replaceState(null, "", "#!/info"); // the REAL router: any unknown hash -> first tab, at load
  tabs();
  addEventListener("hashchange", () => {
    if (!known(tabOf())) setTimeout(() => { location.hash = "#!/info"; }, 15);   // ...and on every hashchange
    else if (known(tabOf())) paint();
  });
  // helpers the test calls to imitate React re-rendering
  window.__mock = { replaceList() { const old = ul(), n = document.createElement("ul"); n.className = old.className; n.setAttribute("role", "tablist"); old.replaceWith(n); tabs(); }, resetItems() { tabs(); } };
})();</script></body></html>`;
const plainHtml = (odd) => `<!doctype html><html><head><meta charset="utf-8"><title>Terms</title><style>${THEME_CSS}</style></head><body class="rbx-body theme-default light-theme">${NAVBAR(odd)}<main class="page-content"><h1>Some other Roblox page</h1></main></body></html>`;

let oddMenu = false;
const moduleRequests = [], leaks = [];
/** The header comes in the page's pack, which the browser puts there itself: no request to see. The panel must not be in it. */
const packed = fs.readFileSync(path.join(EXT, fs.readdirSync(EXT).find((d) => /^f\d/.test(d)), "pack-account.js"), "utf8"), inPack = (name) => packed.includes(`"${name}":`);
ctx.on("request", (r) => { if (/settings-ui-panel\.js/.test(r.url())) moduleRequests.push(r.url()); });
// Account info asks these two about your own account, each only while its setting is on. The settings ask Roblox nothing: anything else is a leak.
const factCalls = [], FACTS = { "account.firstAccount": "https://apis.roblox.com/player-hydration-service/v1/players/signed",
  "account.trustedCreator": "https://itemconfiguration.roblox.com/v1/permissions/action-allowed-for-item-type?trustedCreatorCheck=true&action=1&assetType=61" };
await ctx.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, (r) => {
  const req = r.request(), url = req.url();
  if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
  const fact = Object.keys(FACTS).find((k) => url === FACTS[k]);
  if (fact) factCalls.push(fact); else leaks.push(url);
  return r.abort(); // no answer, so nothing is kept and a later visit asks again
});
await ctx.route("https://www.roblox.com/**", (r) => {
  const req = r.request(), u = new URL(req.url());
  if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
  if (req.resourceType() === "document") return r.fulfill({ status: 200, contentType: "text/html", body: u.pathname.startsWith("/my/account") ? accountHtml() : plainHtml(oddMenu) });
  return r.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ data: [] }) });
});

let [sw] = ctx.serviceWorkers(); sw ??= await ctx.waitForEvent("serviceworker", { timeout: 60_000 });
const OPTIONS_PAGE = `chrome-extension://${new URL(sw.url()).host}/options/options.html`;
await closeInstallTab(ctx);
const putS = (p) => sw.evaluate(async (p) => { const g = (await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"] ?? {}; await chrome.storage.local.set({ "roxtra.settings": { ...g, ...p } }); }, p);
const getS = () => sw.evaluate(async () => (await chrome.storage.local.get("roxtra.settings"))["roxtra.settings"] ?? {});
const getPack = () => sw.evaluate(() => chrome.storage.local.get(["roxtra.themePack", "roxtra.themeCss"]));
await sw.evaluate(() => chrome.storage.local.remove("roxtra.settings"));

const ACCOUNT = "https://www.roblox.com/my/account";
const snapRbx = (p) => p.evaluate(() => [...document.querySelectorAll("ul.menu-vertical li a")].map((a) => a.className + "|" + a.getAttribute("aria-current")).join(";"));
const state = (p) => p.evaluate(() => {
  const ul = document.querySelector("ul.menu-vertical"), c = document.querySelector(".tab-content.rbx-tab-content");
  const root = document.getElementById("roxtra-panel")?.shadowRoot;
  return {
    tabs: document.querySelectorAll("#roxtra-panel").length, a: root?.getElementById("roxtra")?.getAttribute("aria-pressed"),
    rbxActive: ul.querySelectorAll("a.active[aria-current]").length, icons: ul.querySelectorAll(".rx-section-icon").length,
    contentHidden: getComputedStyle(c).display === "none", contentText: c.textContent,
    panelVisible: root?.getElementById("view")?.hidden === false, hash: location.hash,
  };
});

try {
  // ───────────────────────── /my/account ─────────────────────────
  const page = await ctx.newPage(); const errs = [];
  page.on("pageerror", (e) => errs.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  let st, snap0, originalShell, opt; const oerr = [];
  const visible = () => page.locator("#roxtra-panel .row[data-id]:visible").evaluateAll(rs => rs.map(r => r.dataset.id));
  const sw1 = swOf(page, "peek.enabled"); // a real click (the panel ignores script-made ones)
  const press = async (l) => { await l.waitFor(); await still(l.page()); await l.click(); }; // what still fades in takes no press
  const named = (p, name) => p.getByRole("button", { name, exact: true });
  const fade = (v) => page.evaluate((v) => { document.querySelector("#roxtra-panel").style.opacity = v; }, v); // what a page can do to the panel
  const open = async () => { if (!(await state(page)).panelVisible) await page.click("#roxtra"); await page.locator("#roxtra-panel #shell.ready").waitFor(); };
  const optionsOpen = async () => {
    if (opt && !opt.isClosed()) return;
    opt = await ctx.newPage(); opt.on("pageerror", (e) => oerr.push(e.message));
    await opt.goto(OPTIONS_PAGE); await opt.waitForSelector("#shell.ready");
  };
  // After a part that stopped: nothing stored, no lock or reply held back, and the page as it is after opening Roxtra's settings.
  const tidy = async () => {
    if (opt && !opt.isClosed()) { await opt.goto("about:blank"); await opt.goto(OPTIONS_PAGE); await opt.waitForSelector("#shell.ready"); }
    await sw.evaluate(() => chrome.storage.local.remove(["roxtra.settings", "roxtra.themePack", "roxtra.themeCss"]));
    await page.bringToFront(); await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto("about:blank"); await page.goto(ACCOUNT, { waitUntil: "domcontentloaded" });
    await page.locator("#roxtra").waitFor(); await open();
    originalShell = await page.locator("#roxtra-panel #shell").elementHandle();
  };
  await page.goto(ACCOUNT, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#roxtra", { timeout: 8000 });
  snap0 = await snapRbx(page);
  await part("opening it", async () => {
    st = await state(page);
    check("inactive at load: Roblox content visible, panel hidden, Roblox's own tab still active", st.tabs === 1 && st.icons === TABS.length && st.a === "false" && !st.contentHidden && !st.panelVisible && st.rbxActive === 1 && snap0.includes("menu-option-content active|page"), JSON.stringify(st));
    check("only the header loads before opening Roxtra", inPack("settings-ui/header") && !inPack("settings-ui/panel") && !moduleRequests.length && !await page.locator("#roxtra-panel #shell").count(), moduleRequests.join());
    const marks = await page.locator("#roxtra-panel #bar svg.rb path").evaluateAll((all) => all.map((p) => p.getAttribute("d")));
    check("the Roblox switch and the title use Roblox's own logo mark", marks.length === 2 && marks.every((d) => d === "M11.676 0 0 44.166 43.577 56l11.676-44.166zm20.409 35.827-12.177-3.308 3.264-12.342 12.182 3.308z"), JSON.stringify(marks));
    // the element itself: a copy keeps the text and loses what Roblox tied to it
    const field = await page.evaluateHandle(() => { const input = document.createElement("input"); document.querySelector(".rbx-tab-content .form-group").append(input); input.value = "unsaved"; return input; });
    await open();
    st = await state(page);
    check("activation: panel shown, Roblox content hidden (not removed or emptied), its tab still active in its own menu", st.a === "true" && st.panelVisible && st.contentHidden && st.contentText.length > 10 && st.rbxActive === 1, JSON.stringify(st));
    await page.click("#roblox");
    check("switching back reveals the same unfinished field, not a copy", await field.isVisible() && await field.inputValue() === "unsaved");
    await page.click("#roxtra"); await still(page);
    // the browser may ask for one file twice in a load: what counts is which files were asked for
    check("the panel's file was requested once, on open", new Set(moduleRequests.map((u) => new URL(u).pathname)).size === 1, moduleRequests.join());
    originalShell = await page.locator("#roxtra-panel #shell").elementHandle();
  }, tidy);

  await part("two settings pages at once", async () => {
    await optionsOpen(); await page.bringToFront();
    await show(page, "peek.enabled"); await sw1.click(); await until(async () => (await getS())["peek.enabled"], (v) => v === false);
    await opt.bringToFront(); await show(opt, "peek.enabled");
    check("a switch turned off in the panel is off on the standalone page", !await until(() => isOn(opt, "peek.enabled"), (on) => !on));
    await page.bringToFront(); await sw1.click(); await until(() => isOn(opt, "peek.enabled"));
    check("...and changes arrive live (embedded -> open options page)", await isOn(opt, "peek.enabled"));
    await show(page, "theme.amoled");
    await opt.bringToFront(); await show(opt, "theme.amoled"); await swOf(opt, "theme.amoled").click(); await until(() => isOn(page, "theme.amoled"));
    check("...and options page -> embedded UI live", await isOn(page, "theme.amoled"));
  }, tidy);

  await part("two edits at the same moment", async () => {
    await optionsOpen();
    await putS({ "peek.enabled": true, "theme.amoled": true });
    await opt.bringToFront(); await show(opt, "theme.amoled"); await page.bringToFront(); await show(page, "peek.enabled");
    await until(() => isOn(page, "peek.enabled")); await until(() => isOn(opt, "theme.amoled"));
    // Hold the extension lock. Both pages must queue before either can change storage.
    await opt.evaluate(() => new Promise(held => {
      void navigator.locks.request("roxtra.settings", () => new Promise(release => { window.release = release; held(); }));
    }));
    await opt.bringToFront(); await swOf(opt, "theme.amoled").click();
    await page.bringToFront(); await sw1.click();
    const queued = await until(() => opt.evaluate(async () => (await navigator.locks.query()).pending.filter(l => l.name === "roxtra.settings").length), (n) => n === 2);
    await opt.evaluate(() => window.release());
    const saved = await until(getS, (s) => s["peek.enabled"] === false && s["theme.amoled"] === false);
    check("overlapping edits on the two settings pages both persist", queued === 2 && saved["peek.enabled"] === false && saved["theme.amoled"] === false, `${queued} queued`);
  }, tidy);

  await part("a save reply that comes late", async () => {
    await optionsOpen();
    await putS({ "peek.enabled": false });
    await opt.bringToFront(); await show(opt, "peek.enabled"); await page.bringToFront(); await show(page, "peek.enabled");
    await until(() => isOn(page, "peek.enabled"), (on) => !on); await until(() => isOn(opt, "peek.enabled"), (on) => !on);
    // Delay only the worker's reply. The save is done and the lock is free, so the other page can overwrite the same key.
    await opt.evaluate(() => {
      const run = chrome.runtime, real = run.sendMessage, late = async (...args) => {
        const result = await real.apply(run, args);
        if (JSON.stringify(args).includes("rx-save-settings")) {
          run.sendMessage = real;
          await new Promise(resolve => { window.reply = resolve; });
        }
        return result;
      };
      run.sendMessage = late;
      if (run.sendMessage !== late) throw new Error("the reply can't be held");
    });
    await opt.bringToFront(); await swOf(opt, "peek.enabled").click();
    if (!await until(() => opt.evaluate(() => !!window.reply))) throw new Error("no save was sent");
    await until(() => isOn(page, "peek.enabled"));
    await page.bringToFront(); await sw1.click();
    await until(async () => (await getS())["peek.enabled"], (v) => v === false);
    await opt.evaluate(() => window.reply());
    await until(() => isOn(opt, "peek.enabled"), (on) => !on);
    await sleep(200); // and it stays that way once the late reply was read
    check("a late save reply keeps both views on the newer value of the same setting",
      (await getS())["peek.enabled"] === false && !await isOn(page, "peek.enabled") && !await isOn(opt, "peek.enabled"));
    await sw1.click();
  }, tidy);

  await part("a theme pack from a file", async () => {
    await page.bringToFront(); await go(page, "look");
    await press(named(page, "Paste a pack"));
    const css = ".game-card-name { font-weight: 700 }";
    await page.locator("#rx-themepacks textarea").fill(JSON.stringify({ roxtraTheme: 1, name: "Sample", mode: "both", colors: { accent: "#4433aa" }, css }));
    await press(named(page, "Look at this pack"));
    const applyPack = named(page, "Apply"), remove = named(page, "Take off");
    await applyPack.waitFor();
    await applyPack.evaluate(btn => btn.click());
    await sleep(700); // any write from that click would be done
    check("a script cannot approve an embedded theme", !(await getPack())["roxtra.themePack"]);
    await press(applyPack);
    await remove.waitFor();
    const on = async () => { const got = await getPack(), all = got["roxtra.themeCss"].css; return [got["roxtra.themePack"].allowCss, all.includes("#4433aa"), all.includes(css)].join(); };
    check("an imported theme applies its colors here, its extra CSS stays off until its box is ticked", await on() === "false,true,false", await on());
    await press(named(page, "Paste a pack")); await press(named(page, "Look at this pack"));
    await press(page.locator("#rx-themepacks").getByRole("checkbox", { name: /own CSS/ })); await still(page);
    await fade("0.8"); await applyPack.click(); await sleep(700);
    check("a page that fades the panel cannot get that CSS on", await on() === "false,true,false", await on());
    await fade(""); await press(applyPack);
    check("...a press in plain sight does", await until(on, (v) => v === "true,true,true") === "true,true,true", await on());
    await press(remove);
    await remove.waitFor({ state: "hidden" });
    await until(async () => !(await getPack())["roxtra.themePack"]);
  }, tidy);

  await part("a theme draft", async () => {
    await optionsOpen(); await page.bringToFront();
    await go(page, "look");
    const create = named(page, "Create a theme"), remove = named(page, "Take off");
    const name = page.locator("#rx-theme-creator").getByLabel("Name", { exact: true });
    await press(create);
    await name.waitFor(); await still(page);
    await name.fill("Unfinished theme");
    if (await create.isVisible()) await press(create); // the creator takes the panel's place now, so there may be nothing to press twice
    await page.evaluate(() => {
      const old = document.querySelector(".settings-left-navigation"), fresh = document.createElement("div");
      fresh.className = old.className;
      fresh.append(old.querySelector("ul.menu-vertical").cloneNode(false), old.querySelector(".rbx-tab-content").cloneNode(false));
      old.replaceWith(fresh);
      window.__mock.resetItems();
    });
    await page.locator("#shell.ready").waitFor();
    await until(() => name.isVisible());
    check("reopening the creator and replacing the entire layout keep the draft", await name.isVisible() && await name.inputValue() === "Unfinished theme");
    await opt.bringToFront();
    await go(opt, "look");
    await press(named(opt, "Look at Paper"));
    await press(named(opt, "Apply"));
    await until(async () => (await getPack())["roxtra.themePack"]?.pack.name, (n) => n === "Paper");
    await page.bringToFront();
    await press(named(page, "Apply to Roblox"));
    await page.getByText(/active theme changed/).first().waitFor();
    check("an older draft cannot silently overwrite the other page's theme",
      (await getPack())["roxtra.themePack"].pack.name === "Paper" && await name.inputValue() === "Unfinished theme");
    // the draft is closed, after a second press, and the panel shows what the other page put on
    const creator = page.locator("#rx-theme-creator"), leave = creator.getByRole("button", { name: /^(Close|Discard changes)$/ });
    await press(leave);
    await until(async () => !await creator.count() || /discard/i.test(await leave.innerText().catch(() => "")));
    if (await creator.count()) await press(leave);
    await page.locator(".pp-now", { hasText: "Paper" }).waitFor();
    await press(remove);
    await named(opt, "Take off").waitFor({ state: "hidden" });
  }, tidy);

  await part("every setting", async () => {
    await opt?.close(); await page.bringToFront();
    const seen = new Set(), closed = page.locator(".rest-b[aria-expanded=false],.fold[aria-expanded=false]").filter({ visible: true }).first();
    for (const { key } of SECTIONS) {
      await go(page, key);
      while (await closed.count()) await closed.click();
      for (const id of await visible()) seen.add(id);
    }
    check("the panel offers every setting, account actions and custom CSS too", OPTIONS.every(o => seen.has(o.id)), OPTIONS.filter(o => !seen.has(o.id)).map(o => o.id).join());
  }, tidy);

  await part("a preset, and the links to our other pages", async () => {
    await go(page, "manage");
    await page.click("#preset-minimal"); await until(async () => (await getS())["trades.insights"], (v) => v === false);
    const sMin = await getS();
    await undo(page); await until(async () => (await getS())["trades.insights"], (v) => v !== false);
    check("preset Minimal works embedded, keeps the in-Roblox switch on, Undo restores", sMin["trades.insights"] === false && sMin["settings.inRoblox"] !== false && (await getS())["trades.insights"] !== false);
    const [tab] = await Promise.all([ctx.waitForEvent("page"), page.click("#accounts-link")]);
    await tab.waitForURL(/^chrome-extension:/);
    check("a link in the panel opens our own page in a tab in front", /\/options\/accounts\.html$/.test(tab.url()) && await until(() => tab.evaluate(() => document.visibilityState === "visible")), tab.url());
    await tab.close(); await page.bringToFront();
  }, tidy);

  await part("a page script changes nothing", async () => {
    // M1: a script in the roblox.com page shares this DOM. None of its events may change a setting or open anything. Every control is in view when its
    // turn comes: what is hidden, the kit refuses anyway.
    await putS({ "peek.delay": 700, "theme.roundness": "round" });
    const s0 = JSON.stringify(await getS()), odd = [];
    const forge = async (...controls) => odd.push(...await page.evaluate(async (controls) => {
      // the test build opens the closed roots: a real page script does not even get this far
      const find = (root, s) => { const hit = root.querySelector(s); if (hit) return hit; for (const e of root.querySelectorAll("*")) { const inner = e.shadowRoot && find(e.shadowRoot, s); if (inner) return inner; } return null; };
      const said = [], far = { bubbles: true, composed: true };
      for (const s of controls) {
        const el = find(document, s), file = el?.type === "file";
        if (!el || (!file && !el.checkVisibility())) { said.push(`${s} is not in view`); continue; }
        if (el.type === "range") el.value = "900";
        if (el.role === "switch") el.ariaChecked = String(el.ariaChecked !== "true"); // a flipped switch plus every event it could listen to
        if (file) { const dt = new DataTransfer(); dt.items.add(new File([JSON.stringify({ "peek.enabled": false, "peek.delay": 100, "games.psConfirm": false })], "x.json", { type: "application/json" })); el.files = dt.files; }
        else { el.click(); for (const e of [new MouseEvent("click", { ...far, detail: 1 }), ...[" ", "Enter", "ArrowDown"].map((key) => new KeyboardEvent("keydown", { ...far, key }))]) el.dispatchEvent(e); }
        for (const type of ["input", "change"]) el.dispatchEvent(new Event(type, far));
        await new Promise(r => setTimeout(r, 300));
        if (find(document, "[role=option]") || find(document, "dialog[open]")) said.push(`${s} opened something`); // not even the question before a reset
      }
      return said;
    }, controls));
    await show(page, "peek.delay"); await forge('.row[data-id="peek.enabled"] [role=switch]', '.row[data-id="peek.delay"] input[type=range]');
    await show(page, "theme.roundness"); await forge('.row[data-id="theme.roundness"] [aria-haspopup=listbox]');
    await go(page, "manage"); await page.locator("#reset").waitFor(); await forge("#preset-minimal", "#preset-recommended", "#reset", "#file");
    await go(page, "changed"); await forge('.grp[data-group="profiles/quick-look"] .gh .k-btn', '.row[data-id="peek.delay"] .ctl>.k-btn');
    await sleep(800);
    check("M1: script-made click/key/change/preset/reset/import events in the embedded panel save nothing", JSON.stringify(await getS()) === s0 && !odd.length, `${odd.join(", ")} ${JSON.stringify(await getS())}`);
  }, tidy);

  await part("a press on a faded panel", async () => {
    // the switch itself and the box for CSS are panel.browser's: these two buttons can turn an account action back on as well
    for (const [name, button] of [["Reset", '.row[data-id="catalog.quickBuy"] .ctl>.k-btn'], ["Reset group", '.grp[data-group="items/marketplace"] .gh .k-btn']]) {
      await putS({ "catalog.quickBuy": false }); await go(page, "changed"); await press(page.locator(button).first()); // in plain sight it works
      const plain = await until(async () => (await getS())["catalog.quickBuy"], (v) => v !== false);
      await putS({ "catalog.quickBuy": false }); await page.locator(button).first().waitFor(); await still(page);
      await fade("0.8"); await page.locator(button).first().click(); await sleep(700);
      check(`"${name}" on a faded panel turns no account action back on`, plain !== false && (await getS())["catalog.quickBuy"] === false, `in plain sight ${plain}, faded ${(await getS())["catalog.quickBuy"]}`);
      await fade("");
    }
  }, tidy);

  await part("export, reset and import", async () => {
    await go(page, "manage");
    await putS({ "peek.delay": 700, "theme.roundness": "round", "catalog.quickBuy": false }); await sleep(200);
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#export")]);
    const expPath = path.join(files, "exp.json"); await dl.saveAs(expPath);
    const exported = JSON.parse(fs.readFileSync(expPath, "utf8"));
    check("embedded export contains the settings", exported["peek.delay"] === 700 && exported["theme.roundness"] === "round" && exported["catalog.quickBuy"] === false);
    await page.click("#reset"); await sayReset(page);
    check("embedded reset puts everything back, account actions too", !Object.keys(await until(getS, (s) => !Object.keys(s).length)).length);
    fs.writeFileSync(expPath, JSON.stringify({ ...exported, "trades.live": true, "adv.customCss": "/* from a file */" }));
    await putFile(page, expPath);
    await page.waitForSelector("#imp[open]"); await still(page);
    const restored = await getS();
    check("embedded import restores the settings, turns no account action on and leaves CSS to its own press", restored["peek.delay"] === 700 && restored["theme.roundness"] === "round"
      && restored["catalog.quickBuy"] === false && restored["trades.live"] !== true && !restored["adv.customCss"]);
    await page.click("#imp-css");
    check("...which works here too", await until(async () => (await getS())["adv.customCss"]) === "/* from a file */");
    await closeImport(page);
  }, tidy);

  await part("one search for Roblox's settings and ours", async () => {
    await go(page, "start");
    await page.screenshot({ path: path.join(OUT, "rxs-panel-dark.png") });
    await page.evaluate(() => { document.body.classList.replace("dark-theme", "light-theme"); }); await sleep(200);
    await page.screenshot({ path: path.join(OUT, "rxs-panel-light.png") });
    await page.evaluate(() => { document.body.classList.replace("light-theme", "dark-theme"); });

    // Opening a Roblox result must use the actual router and leave the embedded search.
    await page.fill("#q", "2-step");
    await page.locator("#site-results button", { hasText: "Security" }).waitFor();
    check("a single Roblox result counts as a match", parseInt(await page.locator("#status").innerText(), 10) === 1
      && !await page.locator("#root .empty").isVisible() && await page.locator("#site-results h2").count() === 1);
    await page.evaluate(() => document.getElementById("security").remove());
    await page.locator("#site-results").waitFor({ state: "hidden" });
    await page.evaluate(() => window.__mock.replaceList());
    await page.locator("#site-results button", { hasText: "Security" }).waitFor();
    await search(page, "privacy");
    await page.locator("#site-results button", { hasText: "Privacy" }).waitFor();
    check("one search covers both sources", (await visible()).length > 0 && !(await visible()).includes("theme.amoled") && (await page.locator("#site-results h2").allTextContents()).join() === "Roblox,ROXTRA");
    await still(page);
    await page.locator("#site-results button").focus();
    await page.evaluate(() => window.__mock.replaceList());
    await sleep(300); // the results were drawn again from the new menu
    await still(page);
    check("keyboard focus survives a menu replacement", await page.locator("#site-results button:focus").count() === 1);
    await page.keyboard.press("Enter");
    await page.waitForURL("**/account#!/privacy");
    await page.locator('a[href="#!/privacy"][aria-current="page"]').waitFor();
    st = await state(page);
    check("Roblox search result reveals the actual Privacy form", st.a === "false" && st.rbxActive === 1 && !st.contentHidden && st.contentText.includes("privacy"), JSON.stringify(st));
    await page.fill("#q", "server");
    await row(page, "servers.enabled", " mark").first().waitFor();
    await page.press("#q", "Escape");
    st = await state(page);
    check("clearing a search begun on Roblox returns to the same form", !st.contentHidden && st.hash === "#!/privacy");
    await page.click('a[href="#!/info"]'); await sleep(200);
    check("restoring the original tab preserves its attributes", (await snapRbx(page)) === snap0);
    check("switching views keeps the original settings panel", await originalShell.evaluate(el => el.isConnected));
  }, tidy);

  await part("Roblox draws its page again", async () => {
    await open(); await sleep(300);
    // several hashchanges and clicks never add a second switch
    await page.evaluate(() => { for (const h of ["#!/security", "#!/info"]) location.hash = h; }); await sleep(450);
    for (const how of ["replaceList", "resetItems"]) {
      await page.evaluate((how) => window.__mock[how](), how); await sleep(350);
      st = await state(page);
      check(`${how}: Roxtra stays active, with one switcher, all section icons and the native selection`, st.tabs === 1 && st.icons === TABS.length && st.a === "true" && st.rbxActive === 1 && st.contentHidden, JSON.stringify(st));
    }
    await page.evaluate(() => { location.hash = "#!/notifications"; });
    await page.locator('a.active[href="#!/notifications"]').waitFor({ state: "attached" });
    st = await state(page);
    check("the hidden native view follows Roblox routing while Roxtra stays open", st.contentHidden && st.contentText.includes("notifications"));
    await page.click('#roblox');
    await page.click('a[href="#!/security"]'); await sleep(400);
    await page.evaluate(() => window.__mock.replaceList()); await sleep(350);
    st = await state(page);
    check("replacing the list preserves the active Roblox page", st.tabs === 1 && st.a === "false" && st.rbxActive === 1 && !st.contentHidden, JSON.stringify(st));
  }, tidy);

  await part("keyboard", async () => {
    if ((await state(page)).a === "true") await page.click("#roblox");
    await page.focus("#roblox"); await page.keyboard.press("Tab"); await page.keyboard.press("Enter");
    check("keyboard switches from Roblox to Roxtra", (await state(page)).panelVisible);
    await page.focus("#q"); await page.keyboard.press("Tab");
    check("search leads into the list of sections", await page.locator("#nav-start:focus").count() === 1);
    for (const id of ["theme.amoled", "catalog.quickBuy"]) { // the second one changes the account: it takes a press in plain sight, and the keyboard is one
      await show(page, id);
      const was = await isOn(page, id);
      await swOf(page, id).focus(); await page.keyboard.press("Space"); await until(async () => (await getS())[id], (v) => v === !was);
      check(`Space switches ${id} and saves`, await isOn(page, id) === !was && (await getS())[id] === !was);
      await page.keyboard.press("Space"); await sleep(250);
    }
  }, tidy);

  await part("narrow and mobile", async () => {
    await open(); await show(page, "peek.enabled");
    // The site sidebar can leave a wide browser with only a narrow column.
    await page.locator("#content").evaluate(e => { e.style.maxWidth = "750px"; });
    await page.locator("#browse").waitFor();
    await page.locator(".stage").waitFor({ state: "hidden" });
    await still(page);
    await row(page, "peek.enabled", " .info").click();
    const film = row(page, "peek.enabled", " .about video"); await film.waitFor(); await still(page);
    check("a narrow Roblox column switches to Browse, and the clip stands under its row", await until(() => film.evaluate((v) => v.videoWidth > 600)) && !await page.locator("#nav").isVisible()
      && await page.locator("#q").isVisible() && await page.locator("#shell").evaluate(e => e.scrollWidth <= e.clientWidth));
    await page.locator("#content").evaluate(e => { e.style.maxWidth = ""; });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.click("#browse"); await still(page); await show(page, "servers.enabled");
    check("mobile shows search and the section, nothing hangs out at the side", await page.locator("#q").isVisible() && !await page.locator("#nav").isVisible()
      && await row(page, "servers.enabled").isVisible() && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.click("#roblox"); await page.click("#browse"); await still(page); await page.click('a[href="#!/privacy"]');
    check("mobile Roblox navigation closes on selection", !(await page.locator("ul.menu-vertical").isVisible()) && !(await state(page)).contentHidden);
    await page.setViewportSize({ width: 1280, height: 1000 });
  }, tidy);

  // ─ deep links: the router rewrites any unknown hash to #!/info, so the link is a query parameter ─
  const hashNavs = (p) => p.evaluate(() => window.__nav.filter((u) => /#!\/roxtra/.test(u)).length);
  const deep = await ctx.newPage(); const derr = []; deep.on("pageerror", (e) => derr.push(e.message));
  const deepTidy = async () => { await deep.goto("about:blank"); await deep.goto(ACCOUNT, { waitUntil: "domcontentloaded" }); await deep.waitForSelector("#roxtra"); };
  await part("a link that opens the settings", async () => {
    await deep.goto(ACCOUNT + "?roxtra=settings", { waitUntil: "domcontentloaded" }); await deep.waitForSelector("#roxtra-panel #shell.ready", { timeout: 8000 }); await sleep(900);
    st = await state(deep);
    check("deep link opens Roxtra settings, Info stays active in Roblox's router and hidden", st.a === "true" && st.rbxActive === 1 && st.panelVisible && st.hash === "#!/info" && st.contentHidden && st.contentText.includes("info"), JSON.stringify(st));
    const navLog = await deep.evaluate(() => window.__nav);
    check("no hash ping-pong: our code wrote the hash 0 times (navigations: the mock router's own initial #!/info, then our param removal)", (await hashNavs(deep)) === 0 && navLog.length === 2 && !navLog[1].includes("?roxtra"), JSON.stringify(navLog));
    await sleep(2500);
    check("...and nothing further happens over 2.5 s", (await deep.evaluate(() => window.__nav.length)) === 2 && (await state(deep)).panelVisible);
    await deep.reload({ waitUntil: "domcontentloaded" }); await deep.waitForSelector("#roxtra"); await sleep(700);
    check("reload after the deep link: ROXTRA not reopened, Info shown", !(await state(deep)).panelVisible && (await state(deep)).rbxActive === 1);
  }, deepTidy);

  await part("Roblox's router while Roxtra is open", async () => {
    // the tab's own click: the router rewrites whatever hash we would have caused; we do not fight it
    await deep.click("#roblox"); await deep.click('a[href="#!/security"]'); await sleep(400);
    const nv0 = await deep.evaluate(() => window.__nav.length);
    await deep.click("#roxtra"); await sleep(2500);
    st = await state(deep);
    check("selecting Roxtra keeps the URL and hides Security", (await deep.evaluate(() => window.__nav.length)) === nv0 && (await hashNavs(deep)) === 0 && st.a === "true" && st.rbxActive === 1 && st.contentHidden === true && st.panelVisible, JSON.stringify(st));
    // the router rewrites a typed #!/roxtra to #!/info: ROXTRA is still open afterwards, our code does not write back
    await deep.click("#roblox"); await deep.click('a[href="#!/billing"]'); await sleep(400);
    const h0 = await deep.evaluate(() => window.__nav.length);
    await deep.evaluate(() => { location.hash = "#!/roxtra"; }); await sleep(2500);
    st = await state(deep);
    const after = await deep.evaluate((h0) => window.__nav.slice(h0), h0);
    check("typed #!/roxtra: opens, router rewrites it to #!/info, ROXTRA stays open; exactly 2 navigations (typed + router), none from us", st.a === "true" && st.rbxActive === 1 && st.contentHidden === true && st.panelVisible && st.hash === "#!/info" && after.length === 2, JSON.stringify({ st, after }));
    await deep.click("#roblox"); await deep.click('a[href="#!/privacy"]'); await sleep(450);
    st = await state(deep);
    check("switching back to Roblox and choosing Privacy shows the native form", st.a === "false" && st.rbxActive === 1 && st.contentHidden === false && !st.panelVisible && st.hash === "#!/privacy" && st.contentText.includes("privacy"), JSON.stringify(st));
    const started = await deep.evaluate(() => performance.timeOrigin);
    await deep.evaluate(() => document.dispatchEvent(new CustomEvent("roxtra:open-settings", { cancelable: true })));
    await sleep(400);
    check("M1: a scripted settings event cannot open the panel or reload the page",
      !(await state(deep)).panelVisible && await deep.evaluate(() => performance.timeOrigin) === started);
  }, deepTidy);

  check("no page errors on the deep-link page", derr.length === 0, derr.join("|"));
  await deep.close();

  await part("the switch in Roblox turned off and on", async () => {
    await putS({ "settings.inRoblox": false }); await sleep(500);
    const n0 = moduleRequests.length;
    await page.reload({ waitUntil: "domcontentloaded" }); await sleep(900);
    check("disabled integration: no header, and the panel is not loaded", (await page.locator("#roxtra").count()) === 0 && moduleRequests.length === n0);
    await putS({ "settings.inRoblox": true }); await sleep(600);
    check("enabling the integration restores the switcher", (await state(page)).tabs === 1);
  }, tidy);

  await part("facts about the account", async () => {
    const asked = async (on, other) => { await putS({ "account.firstAccount": on, "account.trustedCreator": other }); await sleep(500); factCalls.length = 0;
      await page.goto("about:blank"); await page.goto(ACCOUNT, { waitUntil: "domcontentloaded" }); await page.waitForSelector("#roxtra"); await sleep(1500); return [...new Set(factCalls)].join(); };
    const seen = [await asked(false, false), await asked(true, false), await asked(false, true)];
    check("first account and trusted creator are asked only while their own setting is on", JSON.stringify(seen) === JSON.stringify(["", "account.firstAccount", "account.trustedCreator"]), JSON.stringify(seen));
  }, tidy);

  check("no page errors on /my/account to the end", errs.length === 0, errs.join(" | "));
  await page.close();

  // ───────────────────────── gear menu ─────────────────────────
  await putS({ "settings.inRoblox": true, "settings.gearItem": true, "creator.gearItem": false, "layout.editor": false }); // Layout off here keeps the 6-item menu below; Layout on is its own phase after the keyboard checks. The Creator item is checked in test/e2e-creator.mjs
  const g = await ctx.newPage(); const gerr = []; g.on("pageerror", (e) => gerr.push(e.message));
  const items = () => g.evaluate(() => [...document.querySelectorAll("#radix-7 [role=menuitem]")].map((e) => e.textContent.trim()));
  const focused = () => g.evaluate(() => document.activeElement?.textContent.trim());
  const terms = () => g.goto("https://www.roblox.com/info/terms", { waitUntil: "load" }), gear = () => g.click("#navbar-settings button"), ours = g.locator("#radix-7 [data-rx-gear]"), menu = async () => { await gear(); await ours.waitFor(); };
  await part("gear menu: our item", async () => {
    await terms(); await sleep(600);
    check("gear menu does not exist before the click (nothing inserted, nothing observing)", (await g.locator("#radix-7").count()) === 0);
    await menu();
    const list = await items();
    check("gear: item inserted directly after Settings", list[0] === "Settings" && list[1] === "ROXTRA settings" && list[2] === "Quick Sign In" && list.length === 6, list.join("|"));
    const gi = await g.evaluate(() => { const [s, r] = document.querySelectorAll("#radix-7 [role=menuitem]"); return { href: r.getAttribute("href"), role: r.getAttribute("role"), same: s.className === r.className, layer: !!r.querySelector('[data-testid="foundation-web-state-layer"]'), tag: r.tagName, idDup: r.id, hl: r.hasAttribute("data-highlighted") }; });
    check("gear item: cloned (same classes, state layer), <a role=menuitem> with the deep link", gi.href === "https://www.roblox.com/my/account?roxtra=settings" && gi.role === "menuitem" && gi.same && gi.layer && gi.tag === "A" && !gi.hl, JSON.stringify(gi));
    await g.screenshot({ path: path.join(OUT, "rxs-gear-light.png"), clip: { x: 880, y: 0, width: 400, height: 330 } });
    await g.evaluate(() => { document.body.classList.replace("light-theme", "dark-theme"); }); await sleep(150);
    await g.screenshot({ path: path.join(OUT, "rxs-gear-dark.png"), clip: { x: 880, y: 0, width: 400, height: 330 } });
    // keyboard: focus starts on Settings (Radix); arrows must pass through our item, Home/End/wrap, no double move
    await g.evaluate(() => { window.__radixKeys = 0; document.querySelector("#radix-7 [role=menuitem]").focus(); });
    await g.keyboard.press("ArrowDown"); const k1 = await focused();
    await g.keyboard.press("ArrowDown"); const k2 = await focused();
    await g.keyboard.press("ArrowUp"); await g.keyboard.press("ArrowUp"); const k3 = await focused();
    await g.keyboard.press("ArrowUp"); const k4 = await focused();
    await g.keyboard.press("Home"); const k5 = await focused(); await g.keyboard.press("End"); const k6 = await focused();
    check("gear keyboard: ArrowDown reaches ROXTRA item, then Quick Sign In; ArrowUp back; wraps; Home/End", k1 === "ROXTRA settings" && k2 === "Quick Sign In" && k3 === "Settings" && k4 === "Logout" && k5 === "Settings" && k6 === "Logout", [k1, k2, k3, k4, k5, k6].join("|"));
    check("gear keyboard: Roblox's own handler did not also move focus", (await g.evaluate(() => window.__radixKeys)) === 0);
    await g.keyboard.press("Escape").catch(() => {});
    await sleep(200); check("gear: Escape closes the menu (the DOM node is gone)", (await g.locator("#radix-7").count()) === 0);
    await menu();
    check("gear: reopening inserts it once (not twice)", (await ours.count()) === 1);
  });

  await part("gear menu: our item opens the settings", async () => {
    await terms(); await menu();
    // activate with the keyboard from the menu on another page: loads /my/account?roxtra=settings
    await ours.focus();
    await g.keyboard.press("Enter");
    await g.waitForSelector("#roxtra-panel #shell.ready", { timeout: 8000 }); await sleep(600);
    st = await state(g);
    check("gear item (keyboard Enter) from another page -> /my/account?roxtra=settings opens Roxtra settings", st.a === "true" && st.panelVisible && st.rbxActive === 1, JSON.stringify(st));
    // the same page: ROXTRA closed by choosing a Roblox tab, then the gear item opens it IN PLACE (no reload) and closes the menu
    await g.click("#roblox"); await g.click('a[href="#!/security"]');
    await g.locator("#roxtra-panel #view").waitFor({ state: "hidden" });
    await g.evaluate(() => { window.__marker = 42; });
    await menu(); await ours.click(); await sleep(600);
    check("on /my/account the gear item opens ROXTRA in place (no reload), closes the menu, no hash write", (await g.locator("#radix-7").count()) === 0 && (await state(g)).panelVisible && (await g.evaluate(() => window.__marker)) === 42 && (await hashNavs(g)) === 0);
  });

  await part("gear menu: Space on our item", async () => {
    await terms(); await menu(); await ours.focus();
    await g.keyboard.press("Space"); await g.waitForSelector("#roxtra-panel #shell.ready", { timeout: 8000 }); await sleep(500);
    check("gear keyboard: Space on the item follows the link and opens the tab", (await state(g)).panelVisible);
  });

  // ── Layout item on (the default): Settings | ROXTRA settings | Layout | rest. Same order, focus and independence checks ──
  const openGear = async () => { await terms(); await sleep(300); await g.hover("#navbar-settings button"); await sleep(600); /* our part loads now */ await gear(); await g.waitForSelector("#radix-7 [role=menuitem]", { timeout: 4000 }); await sleep(500); return (await items()).join("|"); };
  const REST = "Quick Sign In|Help|Switch Accounts|Logout";
  await part("gear menu: with the Layout item", async () => {
    await putS({ "layout.editor": true }); await sleep(200);
    const lOn = await openGear();
    check("gear + Layout on: Settings, ROXTRA settings, Layout, then the rest, one Layout item", lOn === `Settings|ROXTRA settings|Layout|${REST}` && (await g.locator("#radix-7 [data-rx-gear-layout]").count()) === 1 && (await ours.count()) === 1, lOn);
    await g.evaluate(() => { window.__radixKeys = 0; document.querySelector("#radix-7 [role=menuitem]").focus(); });
    const seq = []; for (const k of ["ArrowDown", "ArrowDown", "ArrowDown", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "Home", "End", "ArrowDown"]) { await g.keyboard.press(k); seq.push(await focused()); }
    check("gear + Layout keyboard: Down passes ROXTRA, Layout, Quick Sign In; Up back; wraps; Home/End/wrap",
      seq.join("|") === "ROXTRA settings|Layout|Quick Sign In|Layout|ROXTRA settings|Settings|Logout|Settings|Logout|Settings", seq.join("|"));
    check("gear + Layout keyboard: Roblox's own handler did not also move focus", (await g.evaluate(() => window.__radixKeys)) === 0);
  });

  await part("gear menu: each switch by itself", async () => {
    await putS({ "settings.gearItem": false, "layout.editor": true }); await sleep(200);
    const lOnly = await openGear();
    check("settings.gearItem off + Layout on: Layout directly after Settings, no ROXTRA item", lOnly === `Settings|Layout|${REST}` && (await ours.count()) === 0, lOnly);
    await putS({ "settings.gearItem": true, "settings.inRoblox": false, "layout.editor": true }); await sleep(200);
    const lNoIn = await openGear();
    check("settings.inRoblox off + Layout on: Layout stays, ROXTRA item gone", lNoIn === `Settings|Layout|${REST}` && (await ours.count()) === 0, lNoIn);
    await putS({ "settings.inRoblox": true, "settings.gearItem": true, "layout.editor": false }); await sleep(200);
    const rOnly = await openGear();
    check("Layout off + gearItem on: ROXTRA item only, no Layout item", rOnly === `Settings|ROXTRA settings|${REST}` && (await g.locator("#radix-7 [data-rx-gear-layout]").count()) === 0, rOnly);
  });

  await part("gear menu: off, and a menu of another shape", async () => {
    await terms(); await sleep(300);
    await putS({ "settings.gearItem": false }); await sleep(200);
    await gear(); await g.waitForSelector("#radix-7", { timeout: 3000 }); await sleep(500);
    check("settings.gearItem off: menu opens, no Roxtra item", (await ours.count()) === 0 && (await items()).length === 5);
    await putS({ "settings.gearItem": true, "settings.inRoblox": false }); await sleep(200);
    await gear(); await sleep(300); await gear(); await g.waitForSelector("#radix-7", { timeout: 3000 }); await sleep(500);
    check("settings.inRoblox off: no gear item either", (await ours.count()) === 0);
    await putS({ "settings.inRoblox": true });
    oddMenu = true;
    await terms(); await sleep(300);
    await gear(); await g.waitForSelector("#radix-7", { timeout: 3000 }); await sleep(600);
    check("menu without a Settings item: nothing inserted, nothing breaks", (await ours.count()) === 0 && (await items()).length === 5 && gerr.length === 0, gerr.join("|"));
  });

  check("no unexpected requests to monitored Roblox or CDN subdomains", leaks.length === 0, leaks.join(" "));
  check("no errors on the options page", oerr.length === 0, oerr.join("|"));
} catch (e) { check("the script itself", false, e.stack ?? e.message); }
finally { await ctx.close(); }
process.exit(end());
