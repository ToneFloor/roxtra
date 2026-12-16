// node build.mjs [chrome|firefox|all] [--watch]
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { makeIcon } from "./scripts/icons.mjs";
import { genDefaults } from "./scripts/gen-defaults.mjs";

// the server-region lookup's one network rule (src/shared/regionRule.ts): bundled once, written to rules/region.json, listed in the manifest
const { REGION_RULE, REGION_RULESET } = await import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: ["src/shared/regionRule.ts"], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));

// ROXTRA theme tokens (src/shared/theme.ts): written once to content/theme.css, injected by the manifest with core (every page),
// linked by the extension pages that draw ROXTRA UI. Feature bundles keep only class names and var(--rx-*) references.
const { THEME_CSS } = await import("data:text/javascript;base64," + Buffer.from((await esbuild.build({ entryPoints: ["src/shared/theme.ts"], bundle: true, format: "esm", write: false })).outputFiles[0].text).toString("base64"));

const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
const targets = process.argv[2] && !process.argv[2].startsWith("--") && process.argv[2] !== "all" ? [process.argv[2]] : ["chrome", "firefox"];
const watch = process.argv.includes("--watch");
const SITE = "https://www.roblox.com/*";
// Roblox sometimes prefixes the path with a language (/de/games/1, /pt-br/home). A match pattern has no one-character wildcard, so its
// "/*/<path>" twin also covers deeper pages; include_globs ("?" = one character) keeps only the plain path and the language forms.
const withLocale = (cs) => {
  if (cs.matches.includes(SITE)) return cs;
  const under = (dir) => cs.matches.map((m) => m.replace("https://www.roblox.com/", `https://www.roblox.com/${dir}/`));
  return { ...cs, matches: [...cs.matches, ...under("*")], include_globs: [...cs.matches, ...under("??"), ...under("??-??")] };
};

const manifest = (target) => ({
  manifest_version: 3,
  name: "Roxtra",
  version: pkg.version,
  description: "ROXTRA: private Roblox website upgrades. Everything stays on this device.",
  icons: { 16: "icons/16.png", 32: "icons/32.png", 48: "icons/48.png", 128: "icons/128.png" },
  // cookies: only for the local account switcher (src/background/accounts.ts), which stays inert until its setting is on
  // contextMenus + clipboardWrite: the right-click "Copy ID / Copy clean link" items (src/background/contextmenu.ts, content/copyhelper.ts)
  permissions: ["storage", "webNavigation", "alarms", "notifications", "cookies", "contextMenus", "clipboardWrite", "declarativeNetRequestWithHostAccess"],
  // declarativeNetRequestWithHostAccess + the gamejoin host below: only the server-region rule (src/shared/regionRule.ts), which sets the Roblox app User-Agent on Roxtra's own tagged lookups and on nothing else
  // playtime: presence/users for the 1-minute poll, games/thumbnails for names and icons on the Playtime page
  host_permissions: ["https://presence.roblox.com/*", "https://users.roblox.com/*", "https://games.roblox.com/*", "https://thumbnails.roblox.com/*", "https://api.rolimons.com/*", "https://trades.roblox.com/*", "https://catalog.roblox.com/*", "https://friends.roblox.com/*", "https://devforum.roblox.com/*", "https://www.roblox.com/*", "https://gamejoin.roblox.com/*"],
  declarative_net_request: { rule_resources: [REGION_RULESET] },
  action: { default_title: "Roxtra", default_popup: "options/popup.html", default_icon: { 16: "icons/16.png", 32: "icons/32.png" } },
  options_ui: { page: "options/options.html", open_in_tab: true },
  // the 3D viewer and the Power Search window are ES modules the content scripts import() on demand (shared/view3dLoader.ts, content/powersearch.ts)
  web_accessible_resources: [{ resources: ["content/view3d.js", "content/powersearch-ui.js", "content/settings-ui.js", "content/robuxconv-ui.js", "content/outfitrotator-ui.js", "content/creator-ui.js", "content/explorer-ui.js", "content/layout-ui.js", "content/accounts-ui.js", "content/peek-ui.js"], matches: [SITE] },
    { resources: ["options/switcher.html"], matches: ["https://www.roblox.com/*"] }], // the Switch Accounts window, framed on roblox.com only; accounts.html is never web-accessible
  content_scripts: [
    // always-on: core = global + streamer + layout (start), coreidle = peek gate + Power Search hook + lazy gate for robuxconv / outfit rotator (idle); see src/content/core*.ts
    { matches: [SITE], js: ["content/core.js"], css: ["content/theme.css"], run_at: "document_start" },
    { matches: [SITE], js: ["content/coreidle.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/games/*"], js: ["content/servers.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/games/*"], js: ["content/gameextras.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/games/*", "https://www.roblox.com/catalog/*", "https://www.roblox.com/bundles/*", "https://www.roblox.com/game-pass/*", "https://www.roblox.com/library/*", "https://www.roblox.com/charts*", "https://www.roblox.com/discover*", "https://www.roblox.com/home*"], js: ["content/buyhelpers.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/games/*"], js: ["content/playtime.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/catalog/*"], js: ["content/item.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/catalog/*", "https://www.roblox.com/bundles/*", "https://www.roblox.com/catalog", "https://www.roblox.com/catalog?*"], js: ["content/itemextras.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/catalog/*", "https://www.roblox.com/bundles/*", "https://www.roblox.com/catalog", "https://www.roblox.com/catalog?*", "https://www.roblox.com/my/avatar*"], js: ["content/plus.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/users/*/profile*"], js: ["content/profile.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/users/*/profile*"], js: ["content/profileextras.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/users/*/profile*"], js: ["content/usertags.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/users/*/profile*"], js: ["content/queuejoin.js"], run_at: "document_idle" },
    // BTRoblox-style extras, one part per page: compact badge stats, profile inventory, Home player counts (src/content/btr*.ts; the catalog and item parts live in itemextras.ts)
    { matches: ["https://www.roblox.com/games/*"], js: ["content/btrbadges.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/users/*/profile*"], js: ["content/btrprofile.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/home*"], js: ["content/btrhome.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/trades*"], js: ["content/trades.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/banned-users/*", "https://www.roblox.com/request-error*"], js: ["content/banned.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/transactions*"], js: ["content/transactions.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/users/friends*", "https://www.roblox.com/users/*/friends*"], js: ["content/friends.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/users/*/profile*"], js: ["content/friendactions.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/communities*", "https://www.roblox.com/groups*"], js: ["content/groupextras.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/users/*/inventory*", "https://www.roblox.com/users/*/favorites*"], js: ["content/inventory.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/home*"], js: ["content/home.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/catalog/*"], js: ["content/item3d.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/charts*", "https://www.roblox.com/discover*"], js: ["content/discover.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/catalog", "https://www.roblox.com/catalog?*"], js: ["content/catalogblock.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/games/*"], js: ["content/gamestore.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/my/avatar*"], js: ["content/avatareditor.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/games/*"], js: ["content/outfitpergame.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/my/account*"], js: ["content/accountsettings.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/my/account*"], js: ["content/unblock.js"], run_at: "document_idle" },
    // Creator dashboard hook (tiny; the dashboard is content/creator-ui.js, imported on open)
    { matches: ["https://www.roblox.com/my/account*"], js: ["content/creator.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/catalog/*", "https://www.roblox.com/bundles/*"], js: ["content/watch.js"], run_at: "document_idle" },
  ].map(withLocale),
  ...(target === "firefox"
    ? { background: { scripts: ["background.js"] }, browser_specific_settings: { gecko: { id: "roxtra@localhost", strict_min_version: "128.0" } } }
    : { background: { service_worker: "background.js" } }),
});

const entries = {
  "content/core": "src/content/core.ts",
  "content/coreidle": "src/content/coreidle.ts",
  "content/profile": "src/content/profile.ts",
  "content/profileextras": "src/content/profileextras.ts",
  "content/usertags": "src/content/usertags.ts",
  "content/queuejoin": "src/content/queuejoin.ts",
  "content/servers": "src/content/servers.ts",
  "content/gameextras": "src/content/gameextras.ts",
  "content/item": "src/content/item.ts",
  "content/itemextras": "src/content/itemextras.ts",
  "content/plus": "src/content/plus.ts",
  "content/buyhelpers": "src/content/buyhelpers.ts",
  "content/trades": "src/content/trades.ts",
  "content/banned": "src/content/banned.ts",
  "content/transactions": "src/content/transactions.ts",
  "content/friends": "src/content/friends.ts",
  "content/friendactions": "src/content/friendactions.ts",
  "content/groupextras": "src/content/groupextras.ts",
  "content/inventory": "src/content/inventory.ts",
  "content/home": "src/content/home.ts",
  "content/item3d": "src/content/item3d.ts",
  "content/discover": "src/content/discover.ts",
  "content/catalogblock": "src/content/catalogblock.ts",
  "content/gamestore": "src/content/gamestore.ts",
  "content/avatareditor": "src/content/avatareditor.ts",
  "content/outfitpergame": "src/content/outfitpergame.ts",
  "content/accountsettings": "src/content/accountsettings.ts",
  "content/unblock": "src/content/unblock.ts",
  "content/creator": "src/content/creator.ts",
  "options/options": "src/options/options.ts",
  "options/popup": "src/options/popup.ts",
  "options/playtime": "src/options/playtime.ts",
  "options/activity": "src/options/activity.ts",
  "options/accounts": "src/options/accounts.ts",
  "options/switcher": "src/options/switcher.ts",
  "content/watch": "src/content/watch.ts",
  "content/playtime": "src/content/playtime.ts",
  "content/btrbadges": "src/content/btrBadges.ts",
  "content/btrprofile": "src/content/btrProfile.ts",
  "content/btrhome": "src/content/btrHome.ts",
  background: "src/background/background.ts",
};

await genDefaults(); // slim settings defaults, derived from OPTIONS (scripts/gen-defaults.mjs)

for (const target of targets) {
  const out = path.join(process.env.RX_OUT ?? "dist", target);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, "icons"), { recursive: true });
  fs.mkdirSync(path.join(out, "options"), { recursive: true });
  fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify(manifest(target), null, 2));
  fs.mkdirSync(path.join(out, "rules"), { recursive: true });
  fs.writeFileSync(path.join(out, REGION_RULESET.path), JSON.stringify([REGION_RULE], null, 2));
  for (const s of [16, 32, 48, 128]) fs.writeFileSync(path.join(out, "icons", `${s}.png`), makeIcon(s));
  fs.copyFileSync("src/options/options.html", path.join(out, "options/options.html"));
  fs.copyFileSync("src/options/popup.html", path.join(out, "options/popup.html"));
  fs.copyFileSync("src/options/options.css", path.join(out, "options/options.css"));
  fs.copyFileSync("src/options/playtime.html", path.join(out, "options/playtime.html"));
  fs.copyFileSync("src/options/activity.html", path.join(out, "options/activity.html"));
  fs.copyFileSync("src/options/accounts.html", path.join(out, "options/accounts.html"));
  fs.copyFileSync("src/options/switcher.html", path.join(out, "options/switcher.html"));
  fs.mkdirSync(path.join(out, "content"), { recursive: true });
  fs.writeFileSync(path.join(out, "content/theme.css"), THEME_CSS.trim() + "\n");

  const ctx = await esbuild.context({
    entryPoints: entries, outdir: out, bundle: true, format: "iife", target: "es2022",
    minify: !watch, sourcemap: false, legalComments: "none", logLevel: "info",
  });
  if (watch) await ctx.watch(); else { await ctx.rebuild(); await ctx.dispose(); }

  // 3D viewer: a separate ES module (not an iife) because content scripts load it with import(); see shared/view3dLoader.ts
  const ctx3d = await esbuild.context({
    entryPoints: { "content/view3d": "src/content/view3d.ts", "content/powersearch-ui": "src/content/powersearchUi.ts", "content/settings-ui": "src/content/settingsPanel.ts", "content/robuxconv-ui": "src/content/robuxconv.ts", "content/outfitrotator-ui": "src/content/outfitrotator.ts", "content/creator-ui": "src/content/creatorUi.ts", "content/explorer-ui": "src/content/explorer.ts", "content/layout-ui": "src/content/layoutEditor.ts", "content/accounts-ui": "src/content/accountsWindow.ts", "content/peek-ui": "src/content/peek.ts" }, outdir: out, bundle: true, format: "esm", target: "es2022",
    minify: !watch, sourcemap: false, legalComments: "none", logLevel: "info",
  });
  if (watch) await ctx3d.watch(); else { await ctx3d.rebuild(); await ctx3d.dispose(); }
}
console.log(`built: ${targets.join(", ")}`);
