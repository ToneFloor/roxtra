// node build.mjs [chrome|firefox|all] [--watch]
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { makeIcon } from "./scripts/icons.mjs";

const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
const targets = process.argv[2] && !process.argv[2].startsWith("--") && process.argv[2] !== "all" ? [process.argv[2]] : ["chrome", "firefox"];
const watch = process.argv.includes("--watch");
const SITE = "https://www.roblox.com/*";

const manifest = (target) => ({
  manifest_version: 3,
  name: "Roxtra",
  version: pkg.version,
  description: "Free, fast Roblox website upgrades: see what players are wearing without joining, themes, and speed tweaks.",
  icons: { 16: "icons/16.png", 32: "icons/32.png", 48: "icons/48.png", 128: "icons/128.png" },
  permissions: ["storage", "webNavigation", "alarms"],
  // playtime: presence/users for the 1-minute poll, games/thumbnails for names and icons on the Playtime page
  host_permissions: ["https://presence.roblox.com/*", "https://users.roblox.com/*", "https://games.roblox.com/*", "https://thumbnails.roblox.com/*"],
  action: { default_title: "Roxtra settings", default_icon: { 16: "icons/16.png", 32: "icons/32.png" } },
  options_ui: { page: "options/options.html", open_in_tab: true },
  content_scripts: [
    { matches: [SITE], js: ["content/global.js"], run_at: "document_start" },
    { matches: [SITE], js: ["content/peek.js"], run_at: "document_idle" },
    { matches: [SITE], js: ["content/layout.js"], run_at: "document_start" },
    { matches: ["https://www.roblox.com/games/*"], js: ["content/servers.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/games/*"], js: ["content/gameextras.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/games/*"], js: ["content/playtime.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/catalog/*"], js: ["content/item.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/catalog/*", "https://www.roblox.com/bundles/*", "https://www.roblox.com/catalog", "https://www.roblox.com/catalog?*"], js: ["content/itemextras.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/users/*/profile*"], js: ["content/profile.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/users/*/profile*"], js: ["content/profileextras.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/trades*"], js: ["content/trades.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/banned-users/*", "https://www.roblox.com/request-error*"], js: ["content/banned.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/transactions*"], js: ["content/transactions.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/users/friends*", "https://www.roblox.com/users/*/friends*"], js: ["content/friends.js"], run_at: "document_idle" },
    { matches: ["https://www.roblox.com/communities*", "https://www.roblox.com/groups*"], js: ["content/groupextras.js"], run_at: "document_idle" },
  ],
  ...(target === "firefox"
    ? { background: { scripts: ["background.js"] }, browser_specific_settings: { gecko: { id: "roxtra@localhost", strict_min_version: "128.0" } } }
    : { background: { service_worker: "background.js" } }),
});

const entries = {
  "content/global": "src/content/global.ts",
  "content/peek": "src/content/peek.ts",
  "content/layout": "src/content/layout.ts",
  "content/profile": "src/content/profile.ts",
  "content/profileextras": "src/content/profileextras.ts",
  "content/servers": "src/content/servers.ts",
  "content/gameextras": "src/content/gameextras.ts",
  "content/item": "src/content/item.ts",
  "content/itemextras": "src/content/itemextras.ts",
  "content/trades": "src/content/trades.ts",
  "content/banned": "src/content/banned.ts",
  "content/transactions": "src/content/transactions.ts",
  "content/friends": "src/content/friends.ts",
  "content/groupextras": "src/content/groupextras.ts",
  "options/options": "src/options/options.ts",
  "options/playtime": "src/options/playtime.ts",
  "content/playtime": "src/content/playtime.ts",
  background: "src/background/background.ts",
};

for (const target of targets) {
  const out = path.join(process.env.RX_OUT ?? "dist", target);
  fs.rmSync(out, { recursive: true, force: true });
  fs.mkdirSync(path.join(out, "icons"), { recursive: true });
  fs.mkdirSync(path.join(out, "options"), { recursive: true });
  fs.writeFileSync(path.join(out, "manifest.json"), JSON.stringify(manifest(target), null, 2));
  for (const s of [16, 32, 48, 128]) fs.writeFileSync(path.join(out, "icons", `${s}.png`), makeIcon(s));
  fs.copyFileSync("src/options/options.html", path.join(out, "options/options.html"));
  fs.copyFileSync("src/options/options.css", path.join(out, "options/options.css"));
  fs.copyFileSync("src/options/playtime.html", path.join(out, "options/playtime.html"));

  const ctx = await esbuild.context({
    entryPoints: entries, outdir: out, bundle: true, format: "iife", target: "es2022",
    minify: !watch, sourcemap: false, legalComments: "none", logLevel: "info",
  });
  if (watch) await ctx.watch(); else { await ctx.rebuild(); await ctx.dispose(); }
}
console.log(`built: ${targets.join(", ")}`);
