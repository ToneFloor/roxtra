// ROXTRA settings inside Roblox: the tab on /my/account and the gear-menu item. ALL MOCK: /my/account and the gear menu need a
// login, so both pages are mocked (page.route) with markup copied from docs/port/specs/live-selectors.md ("/my/account" and
// "Gear menu"). Not proven in a real logged-in browser: see the report for the live checklist.
// Run: node build.mjs --test && RX_OUT=dist-test node test/e2e-rxsettings.mjs   (SHOTS=<dir> for screenshots)
import path from "node:path"; import fs from "node:fs";
import { launchTempContext, makeTempProfile } from "./temp-profile.mjs";
import { SETTINGS as OPTIONS, closeImport, closeInstallTab, go, isOn, putFile, report, sayReset, search, sleep, slider, still, sw as swOf, tab, undo, until } from "./settings-ui/page.mjs";

const eligible = OPTIONS.filter(o => o.id !== "adv.customCss" && o.risk !== "acts-on-account");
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
.dark-theme{--color-surface-0:#121316;--color-surface-100:#1d1f23;--color-surface-200:#24262b;--color-surface-300:#2e3036;--color-content-default:#dcdde1;--color-content-emphasis:#fff;--color-content-link:#6fa3ff;--color-common-divider:#34363c;--color-common-heavy-divider:#5b5e68;--color-system-emphasis:#3f6bff;--color-system-warning:#f0a020;--color-selection-start:#3a4f9a}
.light-theme{--color-surface-0:#f2f4f5;--color-surface-100:#fff;--color-surface-200:#e7e9ec;--color-surface-300:#dfe2e6;--color-content-default:#393b3d;--color-content-emphasis:#000;--color-content-link:#0b57d0;--color-common-divider:#e3e5e8;--color-common-heavy-divider:#b8bcc2;--color-system-emphasis:#335fff;--color-system-warning:#b86e00;--color-selection-start:#c9d8ff}
#navbar{height:48px;background:var(--color-surface-100);display:flex;align-items:center;justify-content:flex-end;padding:0 16px}
#navbar ul{list-style:none;margin:0;padding:0}
#navbar-settings button{width:40px;height:32px;border:0;border-radius:6px;background:var(--color-surface-300);color:inherit}
#content{max-width:1000px;margin:0 auto}
#settings-container{display:block}
.settings-left-navigation{display:flex;align-items:flex-start;width:100%}
.menu-vertical{list-style:none;margin:0;padding:0;width:200px;flex:none;background:var(--color-surface-100);border-radius:8px}
.menu-option-content{display:block;padding:10px 14px;color:var(--color-content-default);text-decoration:none;border-left:3px solid transparent}
.menu-option-content.active{background:var(--color-surface-300);border-left-color:var(--color-system-emphasis);color:var(--color-content-emphasis)}
.tab-content{flex:1;min-width:0}
.setting-section{background:var(--color-surface-100);border-radius:8px;padding:16px;margin-bottom:12px}
.text-title-large{font-size:20px;font-weight:700}.text-body-medium{font-size:14px}.font-caption-header{font-size:14px;font-weight:600}
.btn-control-md,.btn-primary-md{border:0;border-radius:6px;padding:7px 14px;font:600 14px system-ui;background:var(--color-surface-300);color:var(--color-content-emphasis);cursor:pointer}
.btn-primary-md{background:var(--color-system-emphasis);color:#fff}
.form-control{background:var(--color-surface-0);color:var(--color-content-default);border:1px solid var(--color-common-heavy-divider);border-radius:6px;padding:7px 10px;font:14px system-ui}
.foundation-web-menu{width:240px;background:var(--color-surface-100);border:1px solid var(--color-common-heavy-divider);border-radius:10px;padding:8px}
.foundation-web-menu-item{display:flex;position:relative;padding:10px 14px;color:var(--color-content-default);text-decoration:none;border:0;background:none;width:100%;font:14px system-ui;border-radius:6px;cursor:pointer}
.foundation-web-menu-item:hover,.foundation-web-menu-item:focus{background:var(--color-surface-300)}
.foundation-web-menu-item:focus-visible{outline:2px solid var(--color-system-emphasis)}
[data-radix-popper-content-wrapper]{position:fixed;top:52px;right:16px;z-index:50}
`;
const TABS = [["info", "Account info"], ["security", "Security"], ["privacy", "Privacy & content restrictions"], ["notifications", "Notifications"], ["billing", "Payment methods"], ["robux", "My Robux"], ["subscriptions", "Subscriptions"], ["parental-controls", "Parental Controls"], ["app-permissions", "App Permissions"], ["browser-preferences", "Browser Preferences"]];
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
  window.__renders = 0;
  function tabs() { const u = ul(); u.innerHTML = TABS.map(([id, l]) => '<li id="' + id + '" role="tab" class="menu-option"><a class="menu-option-content" href="#!/' + id + '"><span class="font-caption-header">' + l + '</span><span class="rbx-tab-subtitle"></span></a></li>').join(""); window.__renders++; paint(); }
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
const moduleRequests = [];
/** The header comes in the page's pack, which the browser puts there itself: no request to see. The panel must not be in it. */
const packed = fs.readFileSync(path.join(EXT, fs.readdirSync(EXT).find((d) => /^f\d/.test(d)), "pack-account.js"), "utf8"), inPack = (name) => packed.includes(`"${name}":`);
/** The browser may ask for one file twice in a load: what counts is which files were asked for. */
const kinds = (list) => new Set(list.map((u) => new URL(u).pathname)).size;
const leaks = [];
ctx.on("request", (r) => {
  if (/settings-ui-panel\.js/.test(r.url())) moduleRequests.push(r.url());
});
// The settings previews read the signed-in account's own avatar, a game it played and its community (read-only GETs; one catalog POST
// for prices). These are the ONLY other Roblox hosts the settings may reach: each is answered here, anything else is a leak.
// Account info asks these two about your own account, each only while its setting is on.
const factCalls = [], FACTS = { "account.firstAccount": "https://apis.roblox.com/player-hydration-service/v1/players/signed",
  "account.trustedCreator": "https://itemconfiguration.roblox.com/v1/permissions/action-allowed-for-item-type?trustedCreatorCheck=true&action=1&assetType=61" };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/jfY5tQAAAABJRU5ErkJggg==", "base64");
const ME = 4242, previewCalls = [];
const PREVIEW_API = [
  [/^https:\/\/users\.roblox\.com\/v1\/users\/authenticated$/, () => ({ id: ME, name: "pawtester", displayName: "Paw Tester" })],
  [/^https:\/\/avatar\.roblox\.com\/v2\/avatar\/users\/4242\/avatar$/, () => ({ playerAvatarType: "R15",
    bodyColor3s: { headColor3: "F8D96D", torsoColor3: "0D69AC", rightArmColor3: "F8D96D", leftArmColor3: "F8D96D", rightLegColor3: "287F47", leftLegColor3: "287F47" },
    assets: [{ id: 101, name: "Test Cap", assetType: { id: 8 } }, { id: 102, name: "Test Shirt", assetType: { id: 11 } }, { id: 103, name: "Idle anim", assetType: { id: 51 } }] })],
  [/^https:\/\/catalog\.roblox\.com\/v1\/catalog\/items\/details$/, () => ({ data: [{ id: 101, name: "Test Cap", price: 75 }, { id: 102, name: "Test Shirt", price: 5 }] })],
  [/^https:\/\/games\.roblox\.com\/v2\/users\/4242\/favorite\/games/, () => ({ data: [{ id: 9001 }] })],
  [/^https:\/\/games\.roblox\.com\/v1\/games\?universeIds=9001$/, () => ({ data: [{ id: 9001, name: "Test Obby", playing: 1234, visits: 5600000, favoritedCount: 42000, maxPlayers: 30, updated: new Date(Date.now() - 3 * 3600e3).toISOString() }] })],
  [/^https:\/\/games\.roblox\.com\/v1\/games\/votes\?universeIds=9001$/, () => ({ data: [{ id: 9001, upVotes: 90, downVotes: 10 }] })],
  [/^https:\/\/groups\.roblox\.com\/v2\/users\/4242\/groups\/roles$/, () => ({ data: [{ group: { id: 76, name: "Some Club", memberCount: 9 }, role: { rank: 1 } }, { group: { id: 77, name: "Test Builders", memberCount: 3400 }, role: { rank: 255 } }] })],
  [/^https:\/\/badges\.roblox\.com\/v1\/universes\/9001\/badges/, () => ({ data: [{ id: 501, name: "Welcome", statistics: { winRatePercentage: 0.008 } }, { id: 502, name: "Finish line", statistics: { winRatePercentage: 0.0004 } }] })],
  [/^https:\/\/badges\.roblox\.com\/v1\/users\/4242\/badges\/awarded-dates/, () => ({ data: [{ badgeId: 501, awardedDate: "2026-11-02T10:00:00Z" }] })],
  [/^https:\/\/thumbnails\.roblox\.com\/v1\/([a-z/-]+)\?\w+=([\d,]+)/, (m) => ({ data: m[2].split(",").map((id) => ({ targetId: +id, state: "Completed", imageUrl: `https://tr.rbxcdn.com/mock/${m[1].replace(/\//g, "-")}-${id}.png` })) })],
];
await ctx.route(/^https:\/\/(?!www\.)[a-z0-9-]+\.(roblox|rbxcdn)\.com\//, (r) => {
  const req = r.request(), url = req.url();
  if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
  if (url.startsWith("https://tr.rbxcdn.com/mock/")) return r.fulfill({ status: 200, contentType: "image/png", body: PNG });
  for (const [re, answer] of PREVIEW_API) {
    const m = url.match(re);
    if (m && (req.method() === "GET" || /catalog/.test(url))) { previewCalls.push(url); return r.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(answer(m)) }); }
  }
  const fact = Object.keys(FACTS).find((k) => url === FACTS[k]);
  if (fact) { factCalls.push(fact); return r.abort(); } // no answer, so nothing is kept and a later visit asks again
  leaks.push(url); r.abort();
});
await ctx.route("https://www.roblox.com/**", (r) => {
  const req = r.request(), u = new URL(req.url());
  if (req.method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
  if (req.resourceType() === "document") {
    if (u.pathname.startsWith("/my/account")) return r.fulfill({ status: 200, contentType: "text/html", body: accountHtml() });
    return r.fulfill({ status: 200, contentType: "text/html", body: plainHtml(oddMenu) });
  }
  return r.fulfill({ status: 200, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify({ data: [] }) });
});

let [sw] = ctx.serviceWorkers(); sw ??= await ctx.waitForEvent("serviceworker", { timeout: 60_000 });
const id = new URL(sw.url()).host;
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
  const rows = page.locator("#roxtra-panel .row[data-id]");
  const visible = () => page.locator("#roxtra-panel .row[data-id]:visible").evaluateAll(rs => rs.map(r => r.dataset.id));
  const dock = page.locator("#roxtra-panel .example-dock");
  /** One example is drawn: the one before it has faded out. */
  const one = async (text) => { await dock.getByText(text).first().waitFor({ timeout: 8000 }); await until(() => dock.locator(".sample").count(), (n) => n === 1); };
  /** Use a row without changing it: its Details button. The example follows. */
  const look = (id) => page.click(`#roxtra-panel [data-id="${id}"] .more-b`);
  const sw1 = swOf(page, "peek.enabled"); // a real click (the panel ignores script-made ones)
  const press = async (l) => { await l.waitFor(); await still(l.page()); await l.click(); }; // what still fades in takes no press
  const named = (p, name) => p.getByRole("button", { name, exact: true });
  const openOptions = async () => {
    opt = await ctx.newPage(); opt.on("pageerror", (e) => oerr.push(e.message));
    await opt.goto(`chrome-extension://${id}/options/options.html`); await opt.waitForSelector("#shell.ready");
  };
  const optionsOpen = async () => { if (!opt || opt.isClosed()) { await openOptions(); await page.bringToFront(); } };
  // After a part that stopped: nothing stored, no lock or reply held back, and the page as it is after opening Roxtra's settings.
  const tidy = async () => {
    if (opt && !opt.isClosed()) { await opt.goto("about:blank"); await opt.goto(`chrome-extension://${id}/options/options.html`); await opt.waitForSelector("#shell.ready"); }
    await sw.evaluate(() => chrome.storage.local.remove(["roxtra.settings", "roxtra.themePack", "roxtra.themeCss"]));
    await page.bringToFront(); await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto("about:blank"); await page.goto(ACCOUNT, { waitUntil: "domcontentloaded" });
    await page.click("#roxtra"); await page.locator("#roxtra-panel #shell.all").waitFor();
    await go(page, "#nav-quick");
    originalShell = await page.locator("#roxtra-panel #shell").elementHandle();
  };
  await page.goto(ACCOUNT, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#roxtra", { timeout: 8000 });
  snap0 = await snapRbx(page);
  await part("the switch before it is used", async () => {
    st = await state(page);
    check("one switcher, original Roblox menu intact", st.tabs === 1 && st.icons === TABS.length && st.a === "false");
    check("inactive at load: Roblox content visible, panel hidden, Roblox's own tab still active", st.contentHidden === false && st.panelVisible === false && st.rbxActive === 1 && snap0.includes("menu-option-content active|page"), JSON.stringify(st));
    check("only the header loads before opening Roxtra", inPack("settings-ui/header") && !inPack("settings-ui/panel") && moduleRequests.length === 0 && (await page.locator("#roxtra-panel #shell").count()) === 0, moduleRequests.join());
    await page.screenshot({ path: path.join(OUT, "rxs-account-closed-dark.png") });

    // several hashchanges and clicks never add a second tab
    await page.evaluate(() => { for (const h of ["#!/security", "#!/info"]) location.hash = h; }); await sleep(450);
    check("tab still exactly once after route changes", (await state(page)).tabs === 1);
  }, tidy);

  await part("opening and switching back", async () => {
    // ─ activation ─
    const draft = await page.evaluateHandle(() => {
      const input = document.createElement("input");
      document.querySelector(".rbx-tab-content .form-group").append(input);
      input.value = "unsaved";
      return input;
    });
    await page.click("#roxtra"); await page.waitForSelector("#roxtra-panel #shell.ready .row", { state: "attached", timeout: 8000 });
    st = await state(page);
    check("activation selects Roxtra and keeps the native tab active in its own menu", st.a === "true" && st.rbxActive === 1, JSON.stringify(st));
    check("activation: Roblox content hidden (not removed or emptied), panel shown", st.contentHidden === true && st.contentText.length > 10 && st.panelVisible, JSON.stringify(st));
    check("switching to Roxtra preserves the actual Roblox field and its unsaved value",
      await draft.evaluate(input => input.isConnected && input.value === "unsaved"));
    await page.click("#roblox");
    check("switching back reveals the same unfinished field", await draft.isVisible() && await draft.inputValue() === "unsaved");
    await page.click("#roxtra");
    check("the lazy module was requested exactly once, on open", kinds(moduleRequests) === 1, moduleRequests.join());
    originalShell = await page.locator("#roxtra-panel #shell").elementHandle();
  }, tidy);

  await part("previews with the account's own things", async () => {
    const quick = await visible();
    await page.locator("#roxtra-panel .example-dock").getByText("@pawtester").waitFor({ timeout: 8000 });
    await page.locator(".example-dock img").first().evaluate(img => img.decode());
    check("six quick controls and a real preview", quick.length === 6 && quick.includes("peek.enabled") && quick.includes("theme.amoled")
      && await page.locator(".example-dock img").first().evaluate(img => img.naturalWidth > 0));
    // ─ previews use the signed-in account's own avatar and items; extra people are placeholders ─
    await one("@pawtester");
    const card = await dock.locator(".outfit").evaluate((c) => ({ text: c.innerText, imgs: [...c.querySelectorAll("img")].map((i) => i.getAttribute("src")),
      dots: [...c.querySelectorAll(".body-colors i")].map((i) => getComputedStyle(i).backgroundColor) }));
    check("hover card preview: the account's own name, full-body picture, worn items, R15, body colours and item count",
      card.text.includes("Paw Tester") && card.text.includes("@pawtester") && card.text.includes("R15") && card.text.includes("3 items total")
      && card.imgs[0] === "https://tr.rbxcdn.com/mock/users-avatar-4242.png" && card.imgs.includes("https://tr.rbxcdn.com/mock/assets-101.png")
      && card.imgs.includes("https://tr.rbxcdn.com/mock/assets-102.png") && card.imgs.length === 3 && card.dots[1] === "rgb(13, 105, 172)"
      && !/Milo|miloblocks/.test(card.text), JSON.stringify(card));
    await go(page, "#nav-g-Games"); await tab(page, "Public servers");
    await look("servers.enabled");
    await one("of 30 players");
    const srv = await dock.locator(".s-server img").evaluateAll((is) => is.map((i) => [i.alt, i.getAttribute("src").slice(0, 19)]));
    check("server browser preview: the played game's server size, other players are blank placeholders", srv.length > 0 && srv.every(([, src]) => src === "data:image/svg+xml,")
      && srv[0][0] === "John Doe", JSON.stringify(srv));
    await tab(page, "Discover");
    await look("discover.tileButtons");
    await one("Test Obby");
    const tile = await dock.locator(".sample").evaluate((c) => ({ text: c.innerText, src: c.querySelector(".s-tile>img").getAttribute("src") }));
    check("game tile preview: a real game picture, name and rating", tile.src === "https://tr.rbxcdn.com/mock/games-icons-9001.png" && tile.text.includes("90%"), JSON.stringify(tile));
    await tab(page, "Badges");
    await look("games.badges");
    await one("Finish line");
    const bd = await dock.locator(".sample").innerText();
    check("badges preview: the game's real badges, rarity and what the account owns", bd.includes("Welcome") && bd.includes("<0.1%") && bd.includes("0.8%") && bd.includes("You have 1 of 2"), bd);
    await go(page, "#nav-g-Home");
    await look("home.usernames");
    await one("@bob");
    const fr = await dock.locator(".sample").innerText();
    check("friends preview: placeholder people only", fr.includes("John Doe") && fr.includes("@bob") && !fr.includes("pawtester") && !/Milo|Kit|Ash/.test(fr), fr);
    await go(page, "#nav-g-Avatar");
    await look("peek.groups");
    await one("Test Builders");
    const grp = await dock.locator(".sample").evaluate((c) => ({ text: c.innerText, src: c.querySelector("img").getAttribute("src") }));
    check("community card preview: the account's own community, its emblem and member count", grp.text.includes("By @pawtester") && grp.text.includes("3.4K members")
      && grp.src === "https://tr.rbxcdn.com/mock/groups-icons-77.png", JSON.stringify(grp));
    await look("profile.prices");
    await one("R$ 80");
    const wear = await dock.locator(".sample").innerText();
    check("wearing preview: the account's worn items with their real prices and total", wear.includes("R$ 75") && wear.includes("R$ 5") && wear.includes("R$ 80"), wear);
    const marks = await page.evaluate(() => [...document.getElementById("roxtra-panel").shadowRoot.querySelectorAll("#bar svg.rb path")].map((p) => p.getAttribute("d")));
    check("the Roblox switch and the title use Roblox's own logo mark", marks.length === 2 && marks.every((d) => d === "M11.676 0 0 44.166 43.577 56l11.676-44.166zm20.409 35.827-12.177-3.308 3.264-12.342 12.182 3.308z"), JSON.stringify(marks));
    check("previews only asked Roblox read-only account data it shows", previewCalls.length > 0 && previewCalls.every((u) => !/friends\.roblox|presence/.test(u)), previewCalls.join(" "));
    await page.screenshot({ path: path.join(OUT, "rxs-previews-real.png") });
  }, tidy);

  await part("two settings pages at once", async () => {
    await go(page, "#nav-quick");
    await search(page, "hover"); await page.locator('[data-id="peek.enabled"] mark').first().waitFor();
    const shown = await visible();
    check("search highlights a match and removes non-matches", shown.includes("peek.enabled") && !shown.includes("theme.amoled"));
    await sw1.click(); await until(async () => (await getS())["peek.enabled"], (v) => v === false);
    check("a setting toggled in the embedded UI is saved", (await getS())["peek.enabled"] === false);
    await openOptions(); await until(() => isOn(opt, "peek.enabled"), (on) => !on);
    check("...and the standalone options page shows it", !await isOn(opt, "peek.enabled"));
    await page.bringToFront(); await sw1.click(); await until(() => isOn(opt, "peek.enabled"));
    check("...and changes in the other direction arrive live (embedded -> open options page)", await isOn(opt, "peek.enabled"));
    await opt.bringToFront(); await still(opt); await swOf(opt, "theme.amoled").click(); await until(() => isOn(page, "theme.amoled"));
    await page.bringToFront();
    check("...and options page -> embedded UI live", await isOn(page, "theme.amoled"));
  }, tidy);

  await part("two edits at the same moment", async () => {
    await optionsOpen();
    await putS({ "peek.enabled": true, "theme.amoled": true });
    await until(() => isOn(page, "peek.enabled")); await until(() => isOn(opt, "theme.amoled"));
    // Hold the extension lock. Both pages must queue before either can change storage.
    await opt.evaluate(() => new Promise(held => {
      void navigator.locks.request("roxtra.settings", () => new Promise(release => { window.release = release; held(); }));
    }));
    await opt.bringToFront(); await swOf(opt, "theme.amoled").click();
    await page.bringToFront(); await sw1.click();
    // Playwright treats an async predicate as truthy even when it resolves to false.
    let queued = 0;
    for (let i = 0; i < 100 && queued < 2; i++) {
      queued = await opt.evaluate(async () => (await navigator.locks.query()).pending.filter(l => l.name === "roxtra.settings").length);
      if (queued < 2) await sleep(25);
    }
    await opt.evaluate(() => window.release());
    let saved;
    for (let i = 0; i < 100; i++) {
      saved = await getS();
      if (saved["peek.enabled"] === false && saved["theme.amoled"] === false) break;
      await sleep(25);
    }
    check("overlapping edits on the two settings pages both persist", queued === 2 && saved["peek.enabled"] === false && saved["theme.amoled"] === false);
  }, tidy);

  await part("a save reply that comes late", async () => {
    await optionsOpen();
    await putS({ "peek.enabled": false });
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
    await search(page, "");
    await go(page, "#nav-g-Home");
    await tab(page, "Appearance");
    check("Appearance shows the shared controls", await page.locator('[data-id="theme.amoled"]').isVisible());
    await press(named(page, "Paste a pack"));
    const css = ".game-card-name { font-weight: 700 }";
    await page.locator("#rx-themepacks textarea").fill(JSON.stringify({ roxtraTheme: 1, name: "Sample", mode: "both", colors: { accent: "#4433aa" }, css }));
    await press(named(page, "Look at this pack"));
    const applyPack = named(page, "Apply");
    await applyPack.waitFor();
    const cssOff = !await page.locator("#rx-themepacks").getByRole("checkbox").count() && await page.getByText(/stays off here/).isVisible();
    await applyPack.evaluate(btn => btn.click());
    await sleep(700); // any write from that click would be done
    check("a script cannot approve an embedded theme", !(await getPack())["roxtra.themePack"]);
    await press(applyPack);
    const remove = named(page, "Take off");
    await remove.waitFor();
    const pack = await getPack();
    check("an imported theme can apply its colors here, never its extra CSS", cssOff
      && pack["roxtra.themePack"].allowCss === false && pack["roxtra.themeCss"].css.includes("#4433aa")
      && !pack["roxtra.themeCss"].css.includes(css));
    await press(remove);
    await remove.waitFor({ state: "hidden" });
    await until(async () => !(await getPack())["roxtra.themePack"]);
  }, tidy);

  await part("a theme draft", async () => {
    await optionsOpen();
    await go(page, "#nav-g-Home");
    await tab(page, "Appearance");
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
    await go(opt, "#nav-g-Home");
    await tab(opt, "Appearance");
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

  await part("the button to the full page", async () => {
    await optionsOpen();
    await page.bringToFront();
    const optionsActive = () => opt.evaluate(async () => (await chrome.tabs.getCurrent()).active).catch(() => false); // it may be loading again
    const wasActive = await optionsActive();
    await page.click("#full-options");
    for (let i = 0; i < 80 && !await optionsActive(); i++) await sleep(25);
    check("Full Roxtra settings activates the extension options page", !wasActive && await optionsActive());
    await page.bringToFront();
  }, tidy);

  await part("every setting is reachable", async () => {
    await opt?.close(); await page.bringToFront();
    check("children disabled when parent off and background badges rendered", await (async () => {
      await go(page, "#nav-g-Avatar");
      await page.locator("#roxtra-panel #shell.all").waitFor();
      if (!await isOn(page, "peek.enabled")) return false;
      await sw1.click(); await until(() => slider(page, "peek.delay").isDisabled());
      const dis = await slider(page, "peek.delay").isDisabled();
      await sw1.click(); await until(() => slider(page, "peek.delay").isEnabled());
      return dis && !await slider(page, "peek.delay").isDisabled() && (await page.locator("#roxtra-panel .row .bgd").count()) > 0;
    })());
    // Only the extension page may offer account actions and Custom CSS.
    const ids = await rows.evaluateAll(rs => rs.map(r => r.dataset.id));
    check("M1: embedded panel offers no account actions or Custom CSS", ids.length === eligible.length && eligible.every(o => ids.includes(o.id)));
    const seen = new Set();
    for (const category of await page.locator('#nav button[id^="nav-g-"]').all()) {
      await category.click();
      for (const tab of await page.locator("#tabs button").all()) {
        await tab.click();
        for (const id of await visible()) seen.add(id);
      }
    }
    check("all eligible settings reachable without search", eligible.every(o => seen.has(o.id)), "reached=" + seen.size);
  }, tidy);

  await part("search context and a preset", async () => {
    await search(page, "dry run");
    await page.locator('#roxtra-panel .row[data-id="trades.insights"].ctx').waitFor();
    check("embedded search shows a child with its parent for context", await page.locator('#roxtra-panel .row[data-id="trades.rules"]').isVisible());
    await search(page, "");
    await go(page, "#nav-manage-settings");
    await page.click("#preset-minimal"); await until(async () => (await getS())["trades.insights"], (v) => v === false);
    const sMin = await getS();
    check("preset Minimal works embedded, keeps the in-Roblox switch on, Undo restores", sMin["trades.insights"] === false && sMin["settings.inRoblox"] !== false && await (async () => { await undo(page); await until(async () => (await getS())["trades.insights"], (v) => v !== false); return (await getS())["trades.insights"] !== false; })());
  }, tidy);

  await part("a page script changes nothing", async () => {
    await go(page, "#nav-manage-settings");
    await putS({ "peek.delay": 700, "theme.roundness": "round" });
    await until(() => page.locator("#g-Avatar .gres").isEnabled());
    // M1: a script in the roblox.com page shares this DOM. None of its events may change a setting.
    {
      await search(page, "hover");
      const s0 = JSON.stringify(await getS());
      const res = await page.evaluate(async () => {
        // the test build opens the closed roots: a real page script does not even get this far
        const find = (root, s) => { const hit = root.querySelector(s); if (hit) return hit; for (const e of root.querySelectorAll("*")) { const inner = e.shadowRoot && find(e.shadowRoot, s); if (inner) return inner; } return null; };
        const q = s => find(document.getElementById("roxtra-panel").shadowRoot, s), any = s => find(document, s);
        const wait = ms => new Promise(r => setTimeout(r, ms)), out = {};
        const box = q('.row[data-id="peek.enabled"] [role=switch]'), was = box.getAttribute("aria-checked");
        box.click(); out.clickReverted = box.getAttribute("aria-checked") === was; // a script-made click is ignored
        box.setAttribute("aria-checked", String(was !== "true")); // or a flipped switch plus every event it could listen to
        for (const e of [new Event("change", { bubbles: true, composed: true }), new MouseEvent("click", { bubbles: true, composed: true, detail: 1 }), new KeyboardEvent("keydown", { key: " ", bubbles: true, composed: true })]) box.dispatchEvent(e);
        box.setAttribute("aria-checked", was);
        const sel = q('.row[data-id="theme.roundness"] [aria-haspopup=listbox]');
        sel.click(); sel.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, composed: true }));
        await wait(50); out.list = !!any("[role=option]"); any("[role=option]:last-of-type")?.click();
        const rng = q('.row[data-id="peek.delay"] input[type=range]');
        rng.value = "900"; for (const type of ["input", "change"]) rng.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
        q("#preset-minimal").click(); q("#preset-recommended").click();
        q("#reset").click();
        q("#g-Avatar .gres:enabled").click();
        const dt = new DataTransfer(); dt.items.add(new File([JSON.stringify({ "peek.enabled": false, "peek.delay": 100, "games.psConfirm": false })], "x.json", { type: "application/json" }));
        const f = q("#file"); f.files = dt.files; f.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
        await wait(800);
        out.asked = !!any("dialog[role=alertdialog]"); // not even the question before a reset
        out.imp = !!any("#imp[open]");
        return out;
      });
      await sleep(300);
      check("M1: script-made click/change/preset/reset/import events in the embedded panel save nothing", JSON.stringify(await getS()) === s0 && res.clickReverted && !res.list && !res.asked && !res.imp, JSON.stringify(res));
      await search(page, "");
    }
  }, tidy);

  await part("export, reset and import", async () => {
    await go(page, "#nav-manage-settings");
    await putS({ "peek.delay": 700, "theme.roundness": "round" }); await sleep(200);
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#export")]);
    const expPath = path.join(files, "exp.json"); await dl.saveAs(expPath);
    const exported = JSON.parse(fs.readFileSync(expPath, "utf8"));
    check("embedded export contains the settings", exported["peek.delay"] === 700 && exported["theme.roundness"] === "round");
    await putS({ "catalog.quickBuy": false }); await sleep(200);
    await page.click("#reset"); await sayReset(page); await until(async () => (await getS())["peek.delay"], (v) => v === undefined);
    const afterReset = await getS();
    check("embedded reset removes overrides and keeps options-only settings",
      eligible.every(o => !Object.hasOwn(afterReset, o.id)) && afterReset["catalog.quickBuy"] === false);
    await putS({ "catalog.quickBuy": true });
    fs.writeFileSync(expPath, JSON.stringify({ ...exported, "catalog.quickBuy": false, "adv.customCss": "/* ignored */" }));
    await putFile(page, expPath);
    await page.waitForSelector("#imp[open]");
    const restored = await getS();
    check("embedded import restores ordinary settings and leaves restricted ones alone", restored["peek.delay"] === 700
      && restored["catalog.quickBuy"] === true && !restored["adv.customCss"] && (await page.locator("#imp-body").textContent()).includes("All settings"));
    await closeImport(page);
  }, tidy);

  await part("one search for Roblox's settings and ours", async () => {
    await go(page, "#nav-quick");
    await page.evaluate(() => scrollTo(0, 0));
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
    check("one search covers both sources", (await visible()).length > 0 && (await page.locator("#site-results h2").allTextContents()).join() === "Roblox,ROXTRA");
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
    await page.locator('[data-id="servers.enabled"] mark').first().waitFor();
    await page.press("#q", "Escape");
    check("clearing a search begun on Roblox returns to the same form", !(await state(page)).contentHidden && (await state(page)).hash === "#!/privacy");
    await page.click('a[href="#!/info"]'); await sleep(200);
    check("restoring the original tab preserves its attributes", (await snapRbx(page)) === snap0);
    check("switching views keeps the original settings panel", await originalShell.evaluate(el => el.isConnected));
  }, tidy);

  await part("Roblox draws its page again", async () => {
    // ─ Roblox re-renders ─
    await page.click("#roxtra"); await sleep(300);
    await page.evaluate(() => window.__mock.replaceList()); await sleep(350);
    st = await state(page);
    check("replacing the menu keeps Roxtra active and the native selection intact", st.tabs === 1 && st.icons === TABS.length && st.a === "true" && st.rbxActive === 1 && st.contentHidden === true, JSON.stringify(st));
    await page.evaluate(() => window.__mock.resetItems()); await sleep(350);
    st = await state(page);
    check("rebuilding the list keeps the switcher and all section icons", st.tabs === 1 && st.icons === TABS.length && st.a === "true" && st.rbxActive === 1, JSON.stringify(st));
    await page.evaluate(() => { location.hash = "#!/notifications"; });
    await page.locator('a.active[href="#!/notifications"]').waitFor({ state: "attached" });
    check("the hidden native view follows Roblox routing while Roxtra stays open", (await state(page)).contentHidden && (await state(page)).contentText.includes("notifications"));
    await page.click('#roblox');
    await page.click('a[href="#!/security"]'); await sleep(400);
    await page.evaluate(() => window.__mock.replaceList()); await sleep(350);
    st = await state(page);
    check("replacing the list preserves the active Roblox page", st.tabs === 1 && st.a === "false" && st.rbxActive === 1 && st.contentHidden === false, JSON.stringify(st));
    check("no page errors on /my/account", errs.length === 0, errs.join(" | "));
  }, tidy);

  await part("keyboard", async () => {
    // ─ keyboard ─
    if ((await state(page)).a === "true") await page.click("#roblox");
    await page.focus("#roblox"); await page.keyboard.press("Tab"); await page.keyboard.press("Enter");
    check("keyboard switches from Roblox to Roxtra", (await state(page)).panelVisible);
    await page.focus("#q"); await page.keyboard.press("Tab");
    check("search leads into Quick settings", await page.locator('#nav-quick:focus').count() === 1);
    const black = swOf(page, "theme.amoled");
    await still(page);
    await black.focus(); const was = await isOn(page, "theme.amoled"); await page.keyboard.press("Space"); await until(async () => !!(await getS())["theme.amoled"], (v) => v === !was);
    check("Space switches and saves", (await isOn(page, "theme.amoled")) !== was && (await getS())["theme.amoled"] === !was);
    await page.keyboard.press("Space"); await sleep(250);
  }, tidy);

  await part("narrow and mobile", async () => {
    if (!(await state(page)).panelVisible) await page.click("#roxtra");
    await go(page, "#nav-quick");
    // The site sidebar can leave a wide browser with only a narrow column.
    await page.locator("#content").evaluate(e => { e.style.maxWidth = "750px"; });
    await page.locator("#browse").waitFor();
    await page.locator(".example-dock").waitFor({ state: "hidden" });
    await still(page);
    await page.click('[data-id="peek.enabled"] .peek-b');
    const sample = page.locator('[data-id="peek.enabled"] .peek-in img').first();
    await sample.evaluate(img => img.decode());
    check("a narrow Roblox column switches to Browse and inline previews", await sample.isVisible() && !await page.locator("#nav").isVisible()
      && await page.locator("#q").isVisible() && await page.locator("#shell").evaluate(e => e.scrollWidth <= e.clientWidth));
    await page.locator("#content").evaluate(e => { e.style.maxWidth = ""; });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.click("#browse"); await still(page); await go(page, "#nav-g-Games");
    await tab(page, "Public servers");
    check("mobile shows search and one scrolling row of tabs", await page.locator("#q").isVisible()
      && await page.locator("#tabs").evaluate(t => t.scrollWidth > t.clientWidth && new Set([...t.querySelectorAll("button")].map(b => b.offsetTop)).size === 1)
      && await page.locator('[data-id="servers.enabled"]').isVisible() && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.click("#roblox"); await page.click("#browse"); await still(page); await page.click('a[href="#!/privacy"]');
    check("mobile Roblox navigation closes on selection", !(await page.locator("ul.menu-vertical").isVisible()) && !(await state(page)).contentHidden);
    await page.setViewportSize({ width: 1280, height: 1000 });
  }, tidy);

  // ─ deep links: the router rewrites any unknown hash to #!/info, so the link is a query parameter ─
  const hashNavs = (p) => p.evaluate(() => window.__nav.filter((u) => /#!\/roxtra/.test(u)).length);
  const deep = await ctx.newPage(); const derr = []; deep.on("pageerror", (e) => derr.push(e.message));
  const deepTidy = async () => { await deep.goto("about:blank"); await deep.goto(ACCOUNT, { waitUntil: "domcontentloaded" }); await deep.waitForSelector("#roxtra"); };
  await part("a link that opens the settings", async () => {
    await deep.goto(ACCOUNT + "?roxtra=settings", { waitUntil: "domcontentloaded" }); await deep.waitForSelector("#roxtra-panel #shell.ready .row", { state: "attached", timeout: 8000 }); await sleep(900);
    st = await state(deep);
    check("deep link /my/account?roxtra=settings opens Roxtra settings (Info active in Roblox's router)", st.a === "true" && st.rbxActive === 1 && st.panelVisible && st.hash === "#!/info", JSON.stringify(st));
    check("deep link: Roblox's Info content is hidden (not removed) while ROXTRA is active", st.contentHidden === true && st.contentText.includes("info"), JSON.stringify(st));
    check("deep link: the query parameter is removed again (a reload does not reopen it)", (await deep.evaluate(() => location.search)) === "");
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
    // ─ settings.inRoblox off/on ─
    await putS({ "settings.inRoblox": false }); await sleep(500);
    st = await state(page);
    check("disabling the integration restores Roblox settings", st.tabs === 0 && st.contentHidden === false && st.rbxActive === 1, JSON.stringify(st));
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
  await part("gear menu: our item", async () => {
    await g.goto("https://www.roblox.com/info/terms", { waitUntil: "load" }); await sleep(600);
    check("gear menu does not exist before the click (nothing inserted, nothing observing)", (await g.locator("#radix-7").count()) === 0);
    await g.click("#navbar-settings button"); await g.waitForSelector("#radix-7 [data-rx-gear]", { timeout: 4000 });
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
    await g.click("#navbar-settings button"); await g.waitForSelector("#radix-7 [data-rx-gear]", { timeout: 4000 });
    check("gear: reopening inserts it once (not twice)", (await g.locator("#radix-7 [data-rx-gear]").count()) === 1);
  });

  await part("gear menu: our item opens the settings", async () => {
    await g.goto("https://www.roblox.com/info/terms", { waitUntil: "load" });
    await g.click("#navbar-settings button"); await g.waitForSelector("#radix-7 [data-rx-gear]", { timeout: 4000 });
    // activate with the keyboard from the menu on another page: loads /my/account?roxtra=settings
    await g.evaluate(() => document.querySelector("#radix-7 [data-rx-gear]").focus());
    await g.keyboard.press("Enter");
    await g.waitForSelector("#roxtra-panel #shell.ready .row", { state: "attached", timeout: 8000 }); await sleep(600);
    st = await state(g);
    check("gear item (keyboard Enter) from another page -> /my/account?roxtra=settings opens Roxtra settings", st.a === "true" && st.panelVisible && st.rbxActive === 1, JSON.stringify(st));
    // the same page: ROXTRA closed by choosing a Roblox tab, then the gear item opens it IN PLACE (no reload) and closes the menu
    await g.click("#roblox"); await g.click('a[href="#!/security"]');
    await g.locator("#roxtra-panel #view").waitFor({ state: "hidden" });
    await g.evaluate(() => { window.__marker = 42; });
    await g.click("#navbar-settings button"); await g.waitForSelector("#radix-7 [data-rx-gear]", { timeout: 4000 });
    await g.click('#radix-7 [data-rx-gear]'); await sleep(600);
    check("on /my/account the gear item opens ROXTRA in place (no reload), closes the menu, no hash write", (await g.locator("#radix-7").count()) === 0 && (await state(g)).panelVisible && (await g.evaluate(() => window.__marker)) === 42 && (await hashNavs(g)) === 0);
  });

  await part("gear menu: Space on our item", async () => {
    await g.goto("https://www.roblox.com/info/terms", { waitUntil: "load" });
    await g.click("#navbar-settings button"); await g.waitForSelector("#radix-7 [data-rx-gear]", { timeout: 4000 });
    await g.evaluate(() => document.querySelector("#radix-7 [data-rx-gear]").focus());
    await g.keyboard.press("Space"); await g.waitForSelector("#roxtra-panel #shell.ready .row", { state: "attached", timeout: 8000 }); await sleep(500);
    check("gear keyboard: Space on the item follows the link and opens the tab", (await state(g)).panelVisible);
  });

  // ── Layout item on (the default): Settings | ROXTRA settings | Layout | rest. Same order, focus and independence checks ──
  const openGear = async () => { await g.goto("https://www.roblox.com/info/terms", { waitUntil: "load" }); await sleep(300); await g.hover("#navbar-settings button"); await sleep(600); /* our part loads now */ await g.click("#navbar-settings button"); await g.waitForSelector("#radix-7 [data-rx-gear], #radix-7 [data-rx-gear-layout], #radix-7 [role=menuitem]", { timeout: 4000 }); await sleep(500); };
  const REST = "Quick Sign In|Help|Switch Accounts|Logout";
  await part("gear menu: with the Layout item", async () => {
    await putS({ "settings.inRoblox": true, "settings.gearItem": true, "layout.editor": true }); await sleep(200);
    await openGear();
    const lOn = (await items()).join("|");
    check("gear + Layout on: Settings, ROXTRA settings, Layout, then the rest, one Layout item", lOn === `Settings|ROXTRA settings|Layout|${REST}` && (await g.locator("#radix-7 [data-rx-gear-layout]").count()) === 1 && (await g.locator("#radix-7 [data-rx-gear]").count()) === 1, lOn);
    await g.evaluate(() => { window.__radixKeys = 0; document.querySelector("#radix-7 [role=menuitem]").focus(); });
    const seq = []; for (const k of ["ArrowDown", "ArrowDown", "ArrowDown", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp", "Home", "End", "ArrowDown"]) { await g.keyboard.press(k); seq.push(await focused()); }
    check("gear + Layout keyboard: Down passes ROXTRA, Layout, Quick Sign In; Up back; wraps; Home/End/wrap",
      seq.join("|") === "ROXTRA settings|Layout|Quick Sign In|Layout|ROXTRA settings|Settings|Logout|Settings|Logout|Settings", seq.join("|"));
    check("gear + Layout keyboard: Roblox's own handler did not also move focus", (await g.evaluate(() => window.__radixKeys)) === 0);
    await g.keyboard.press("Escape").catch(() => {}); await sleep(200);
  });

  await part("gear menu: each switch by itself", async () => {
    await putS({ "settings.gearItem": false, "layout.editor": true }); await sleep(200); await openGear();
    const lOnly = (await items()).join("|");
    check("settings.gearItem off + Layout on: Layout directly after Settings, no ROXTRA item", lOnly === `Settings|Layout|${REST}` && (await g.locator("#radix-7 [data-rx-gear]").count()) === 0, lOnly);
    await putS({ "settings.gearItem": true, "settings.inRoblox": false, "layout.editor": true }); await sleep(200); await openGear();
    const lNoIn = (await items()).join("|");
    check("settings.inRoblox off + Layout on: Layout stays, ROXTRA item gone", lNoIn === `Settings|Layout|${REST}` && (await g.locator("#radix-7 [data-rx-gear]").count()) === 0, lNoIn);
    await putS({ "settings.inRoblox": true, "settings.gearItem": true, "layout.editor": false }); await sleep(200); await openGear();
    const rOnly = (await items()).join("|");
    check("Layout off + gearItem on: ROXTRA item only, no Layout item", rOnly === `Settings|ROXTRA settings|${REST}` && (await g.locator("#radix-7 [data-rx-gear-layout]").count()) === 0, rOnly);
  });

  await part("gear menu: off, and a menu of another shape", async () => {
    await g.goto("https://www.roblox.com/info/terms", { waitUntil: "load" }); await sleep(300);
    await putS({ "settings.gearItem": false }); await sleep(200);
    await g.click("#navbar-settings button"); await g.waitForSelector("#radix-7", { timeout: 3000 }); await sleep(500);
    check("settings.gearItem off: menu opens, no Roxtra item", (await g.locator("#radix-7 [data-rx-gear]").count()) === 0 && (await items()).length === 5);
    await putS({ "settings.gearItem": true, "settings.inRoblox": false }); await sleep(200);
    await g.click("#navbar-settings button"); await sleep(300); await g.click("#navbar-settings button"); await g.waitForSelector("#radix-7", { timeout: 3000 }); await sleep(500);
    check("settings.inRoblox off: no gear item either", (await g.locator("#radix-7 [data-rx-gear]").count()) === 0);
    await putS({ "settings.inRoblox": true });
    oddMenu = true;
    await g.goto("https://www.roblox.com/info/terms", { waitUntil: "load" }); await sleep(300);
    await g.click("#navbar-settings button"); await g.waitForSelector("#radix-7", { timeout: 3000 }); await sleep(600);
    check("menu without a Settings item: nothing inserted, nothing breaks", (await g.locator("#radix-7 [data-rx-gear]").count()) === 0 && (await items()).length === 5 && gerr.length === 0, gerr.join("|"));
  });

  oddMenu = false;
  check("no unexpected requests to monitored Roblox or CDN subdomains", leaks.length === 0, leaks.join(" "));
  check("no errors on the options page", oerr.length === 0, oerr.join("|"));
} catch (e) { check("the script itself", false, e.stack ?? e.message); }
finally { await ctx.close(); }
process.exit(end());
