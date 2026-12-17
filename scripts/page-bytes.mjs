// Bytes each page injects: the content scripts (and CSS) whose manifest patterns match a sample URL, summed from a built dist folder.
// node scripts/page-bytes.mjs [dist/chrome]   (also used by test/unit/bytebudget.test.mjs)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PAGES = {
  home: "https://www.roblox.com/home",
  game: "https://www.roblox.com/games/1818/Classic-Crossroads",
  profile: "https://www.roblox.com/users/1/profile",
  item: "https://www.roblox.com/catalog/1365767/Valkyrie-Helm",
  bundle: "https://www.roblox.com/bundles/192/Man",
  catalog: "https://www.roblox.com/catalog?Category=1",
  trades: "https://www.roblox.com/trades",
  avatar: "https://www.roblox.com/my/avatar",
  friends: "https://www.roblox.com/users/friends",
  inventory: "https://www.roblox.com/users/1/inventory",
  communities: "https://www.roblox.com/communities/1/x",
  account: "https://www.roblox.com/my/account",
  discover: "https://www.roblox.com/charts",
  transactions: "https://www.roblox.com/transactions",
  other: "https://www.roblox.com/upgrades/robux",
};

// match patterns and include_globs both read as globs over the whole URL here ("*" any run, "?" one character in globs)
const glob = (g, q) => new RegExp("^" + g.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, q ? "." : "\\?") + "$");
const runs = (cs, url) => cs.matches.some((m) => glob(m, false).test(url))
  && (!cs.include_globs || cs.include_globs.some((g) => glob(g, true).test(url)))
  && !cs.exclude_globs?.some((g) => glob(g, true).test(url));

// always-on = what an unmatched page gets; page totals include it
export function pageBytes(dir) {
  const man = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
  const size = (f) => fs.statSync(path.join(dir, f)).size;
  const out = {};
  for (const [name, url] of Object.entries(PAGES)) {
    const files = man.content_scripts.filter((cs) => runs(cs, url)).flatMap((cs) => [...(cs.js ?? []), ...(cs.css ?? [])]);
    out[name] = { bytes: files.reduce((n, f) => n + size(f), 0), files };
  }
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const r = pageBytes(process.argv[2] ?? "dist/chrome");
  for (const [k, v] of Object.entries(r)) console.log(`${k.padEnd(13)} ${(v.bytes / 1024).toFixed(1).padStart(6)} KB  ${v.files.length} files`);
}
