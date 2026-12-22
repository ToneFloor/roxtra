// Packs: what a page starts with by itself, in one script instead of one per feature and shared file. The manifest puts them on the page right
// after the core: pack-all everywhere, pack-<page> on its page. What waits until its place is near the screen is in pack-<page>-near, which the
// core fetches when the first of them is due. Every file in a pack also exists on its own, for a pack that will not load.
import { selfStarters } from "./budget.mjs";

/** { all: { files }, game: { files }, "game-near": { files, starts }, ... }. No page gets a file twice. `starts`: the features that fetch the pack.
 *  `later`: { page: its features that are off until the user changes a setting }. */
export function makePacks({ features, settings, listed, later, needs }) {
  const files = (list, had) => [...new Set(list.flatMap((f) => [...needs(f.name), f.name]))].filter((n) => !had.includes(n));
  const packs = { all: { files: [...(listed.includes("all") ? ["page-all"] : []), ...files(selfStarters(features, settings, "all"), [])] } };
  for (const page of listed) if (page !== "all") {
    const own = files(selfStarters(features, settings, page), packs.all.files), late = selfStarters(features, settings, page, "near"), near = files(late, [...packs.all.files, ...own]);
    packs[page] = { files: [`page-${page}`, ...own] };
    if (near.length > 1) packs[page + "-near"] = { files: near, starts: late.map((f) => f.name) };
  }
  // the second list, with the code of what starts at once: a theme must be there before the first paint, so one fetch, not two in a row
  for (const [page, list] of Object.entries(later)) packs["later-" + page] = { files: [`later-${page}`, ...files(list.filter((f) => f.when === "now"), [...packs.all.files, ...(page === "all" ? [] : packs[page].files)])] };
  return packs;
}
/** One pack as a script. `code(name)`: `export default(function($){...});` */
export const packCode = (name, files, near, code) => `__rx.pack(${JSON.stringify(name)},{${files.map((f) => `${JSON.stringify(f)}:${code(f).replace(/^export default ?/, "").replace(/;\s*$/, "")}`).join(",")}}${near.length ? "," + JSON.stringify(near) : ""});\n`;

/** Where the browser puts a page's pack: its exact addresses, with and without a language in front. */
export const packMatches = (globs) => [...new Set(globs.map((g) => g.replace(/[#*]+/g, "*")).flatMap((g) => g.endsWith("*") ? [g] : [g, g + "?*"]).flatMap((g) => [`https://www.roblox.com${g}`, `https://www.roblox.com/*${g}`]))];
