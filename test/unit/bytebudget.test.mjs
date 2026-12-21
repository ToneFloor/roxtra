// Guard the minified JS and CSS injected on each route. A missing bundle must not look like savings.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PAGES, pageBytes } from "../../scripts/page-bytes.mjs";

// Include the two remaining manifest groups in this test's page sample.
PAGES.buyhelpers = "https://www.roblox.com/game-pass/123";
PAGES.banned = "https://www.roblox.com/banned-users/123";
PAGES.messages = "https://www.roblox.com/my/messages";
PAGES.privateserver = "https://www.roblox.com/private-server/configure?privateServerId=123";

const catalogRoutes = new Map();
for (const prefix of ["", "/fr", "/pt-br"]) {
  const root = `${prefix}/catalog`;
  for (const suffix of ["", "/", "?Category=1", "/?Category=1", "/?Keyword=/catalog/123"]) catalogRoutes.set(root + suffix, "catalog");
  for (const suffix of [..."0123456789", "7?return=/catalog", "123/Name?Category=1"]) catalogRoutes.set(root + "/" + suffix, "item");
}
for (const route of catalogRoutes.keys()) PAGES[route] = "https://www.roblox.com" + route;

// Chrome, 2026-12-17. Raw bytes including the three universal files. Allow 5% growth. (avatar: 151997 before the Avatar Studio became a lazy module)
// 2026-12-21 rovalra wave 2: core.js carries 14 new setting defaults + their account-action ids (home, discover, friends, transactions);
// home/discover also carry the lazyWhen line for content/privatequick-ui.js (games lane).
// 2026-12-21 rovalra wave 2 (66 RoValra ports merged): re-measured from the merged build. core.js +1.3 KB = ~60 new setting
// defaults; each page bundle at most +1.5 KB of lazyWhen loaders (the features are lazy modules). Pages also carry main's growth since 2026-12-17.
const MEASURED = {
  home: ["page-home", 139073], game: ["page-game", 195925], profile: ["page-profile", 136799],
  item: ["page-item", 147544], bundle: ["page-bundle", 142927], catalog: ["page-catalog", 143003], // +120 (2026-12-19): item RAP tip reads marketplace-sales resale-data (economy's froze 2025-01-31) and the sell calculator only on Limiteds; +368: Quick buy gate (src/content/quickBuyGate.ts, 2026-12-17); +400: security review 2026-12-19 (api.ts host guard: credentials + CSRF only to *.roblox.com)
  avatar: ["page-avatar", 58130], // 58130 (2026-12-20): avatar.studio hook (the ROXTRA Avatar Editor, RoAvatar-based, is the extension page avatar/page/ + lazy content/avatar-app.js) + main merges; +100 (2026-12-19): avatar.quick hook (quick tools under the preview; UI is the lazy content/avatar-grid.js) + its default in core; +440 (2026-12-19): avatar-main.js 403-gated CSRF retry + rejected-fetch refresh + main universal growth; +5960 (2026-12-19): content/avatar-main.js, the page-world list fixer (PATCH v4/avatar + set-wearing-assets, click-matched) for Equip multiple accessories (6.5 KB, must be at document_start to see Roblox's first avatar read; the grid click hook it replaces is gone from page-avatar.js); +458 (2026-12-19): Equip multiple accessories click hook + "Advanced" button finder (~1.1 KB; logic is the lazy content/avatar-grid.js); core/idle had already used ~1.7 KB of the 5% since 48142; 2026-12-19 ROXTRA avatar editor: +~230 hook (content/avatar-aved.js is lazy), the Advanced button finder moved into lazy content/avatar-grid.js (-~560)
  account: ["page-account", 70695], discover: ["page-discover", 127312],
  friends: ["friends", 146563], inventory: ["inventory", 76687], communities: ["groupextras", 89055], // +280 (2026-12-20, RoValra ports): friends carries core.js, which grew by 12 new setting defaults + the hide.* attribute (the sheet itself is the lazy content/hide.css); security review 2026-12-19: api.ts host guard (credentials + CSRF only to *.roblox.com); friends +434 (2026-12-19): neutral pending card while a banned-friend lookup runs, "On this page" label on the filter chips
  trades: ["trades", 118513], transactions: ["transactions", 86229], // +170 (2026-12-20, RoValra ports): core.js carries 12 new setting defaults + the hide.* attribute; security review 2026-12-19: api.ts host guard (credentials + CSRF only to *.roblox.com)
  buyhelpers: ["buyhelpers", 72947], banned: ["banned", 63538],
  // bundle 142927, catalog 143003 (2026-12-20, both bundle itemextras.ts): File row learns the asset kind (Template / Audio / Image / Texture / Mesh buttons, shared/assetkind.ts) + the icon tools next to the cart (~3 KB, shared/itemfile.ts)
  messages: ["page-misc", 45736], privateserver: ["page-misc", 45736], // 45736 (2026-12-21, look.*): page-misc is unchanged, core.js grew by the wave 2 and look.* defaults + the looks import; 2026-12-19: loader only (525 B); the views are lazy modules
};
// Extra scripts a route injects besides its page bundle. avatar-main.js is the ONLY page-world (world: "MAIN") script and the only other
// document_start one: it must wrap fetch/XHR before Roblox's editor reads the avatar (src/content/avatarMain.ts).
const MAIN_JS = "content/avatar-main.js";
// communityearly.js (2026-12-20, groups.layout): the community page's saved section order/hiding as CSS, at document_start on
// /communities and /groups only, so the section order is right on the first paint without growing core.js for every page.
const COMMUNITY_EARLY = "content/communityearly.js";
const EXTRA = { avatar: [MAIN_JS], communities: [COMMUNITY_EARLY] };
function budget(label, bytes, measured) {
  const max = Math.round(measured * 1.05);
  assert.ok(bytes > 0 && bytes <= max, `${label} injects ${bytes} bytes (max ${max})`);
}

function checkBudget(dir) {
  const { content_scripts } = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
  const pages = pageBytes(dir);
  for (const [route, expected] of catalogRoutes) assert.deepEqual(pages[route], pages[expected], route);
  const start = "content/core.js", theme = "content/theme.css", idle = "content/coreidle.js";
  const universal = [start, theme, idle];
  assert.deepEqual(pages.other.files, universal);
  const size = (file) => fs.statSync(path.join(dir, file)).size;
  budget("document_start JS", size(start), 24227);
  budget("document_start CSS", size(theme), 7373);
  budget("document_idle JS on every page", size(idle), 14320); // +298 (2026-12-19, security M1/M2): Switch Accounts only inside the open gear menu and only when visible; gear item opens settings through an isolated-world hook

  const expected = [...universal];
  for (const [route, [name, bytes]] of Object.entries(MEASURED)) {
    const file = `content/${name}.js`;
    for (const f of [file, ...(EXTRA[route] ?? [])]) if (!expected.includes(f)) expected.push(f); // one bundle may serve several sampled routes (page-misc)
    assert.deepEqual(pages[route].files, [...universal, file, ...(EXTRA[route] ?? [])], route);
    assert.ok(size(file) > 0, file + " is empty");
    budget(route, pages[route].bytes, bytes);
  }

  // Catch extra injections outside sampled URLs and moves to an earlier phase.
  expected.push("content/createstore.js"); // create.roblox.com only (Creator Store / creations Download, createStore.ts); never on www.roblox.com
  const injected = content_scripts.flatMap(cs => [...(cs.js ?? []), ...(cs.css ?? [])]);
  assert.deepEqual(injected.sort(), expected.sort());
  const itemGlobs = content_scripts.find(cs => cs.js[0] === "content/page-item.js").include_globs;
  for (const cs of content_scripts) {
    const [file] = cs.js;
    assert.deepEqual(cs.js, [file]);
    assert.equal(cs.run_at, file === start || file === MAIN_JS || file === COMMUNITY_EARLY ? "document_start" : "document_idle", file);
    assert.equal(cs.world, file === MAIN_JS ? "MAIN" : undefined, file);
    if (file === start) assert.deepEqual(cs.css, [theme]);
    if (file === start || file === idle) {
      assert.deepEqual(cs.matches, ["https://www.roblox.com/*"]);
      assert.equal(cs.include_globs, undefined, file);
    }
    // Only the Catalog list excludes numeric item URLs.
    assert.equal(cs.exclude_matches, undefined, file);
    assert.deepEqual(cs.exclude_globs, file === "content/page-catalog.js" ? itemGlobs : undefined, file);
  }
  console.log(`bytebudget: ${path.basename(dir)} ok, always-on ${pages.other.bytes} bytes, game ${pages.game.bytes}`);
}

const out = fs.mkdtempSync(path.join(os.tmpdir(), "rx-budget-"));
try {
  execFileSync(process.execPath, ["build.mjs"], { env: { ...process.env, RX_OUT: out }, stdio: "pipe" });
  for (const target of ["chrome", "firefox"]) checkBudget(path.join(out, target));
} finally {
  fs.rmSync(out, { recursive: true, force: true });
}
