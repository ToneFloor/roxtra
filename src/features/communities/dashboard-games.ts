// Dashboard, experiences: totals, a table you can sort and filter, and the CSV of what it shows.
import { h } from "../../core";
import { byName, date, many, number, short } from "../../core/format";
import { button, icon } from "../../ui";
import { badge, emptyState, failed, rollingNumber } from "../../ui/flow.shared";
import { searchField } from "../../ui/forms.shared";
import { iExternal } from "../../ui/icons";
import { table } from "../../ui/list.shared";
import type { Column } from "../../ui/api";
import { owned, stats } from "./api";
import type { Desk } from "./dashboard";
import { counted, day, download, known } from "./format";
import { gamesCsv, gameUrl, hubUrl, likeRatio, ratioText, sortGames, totals, unread, type Game, type SortKey } from "./games";
import { picture } from "./picture";

/** A number with its name. null is a dash. */
export const tile = (name: string, value: number | null, format: (n: number) => string = short, exact = value == null ? "Roblox did not say" : number(value)): HTMLElement =>
  h("div", { class: "tile", title: exact }, h("b", null, value == null ? "–" : rollingNumber(value, format).el), h("span", { class: "small muted" }, name));

/** `again`: loads this tab once more. */
export async function games(c: Desk, again: () => void): Promise<HTMLElement> {
  const lost: unknown[] = [], { list, capped, publicOnly } = await owned(c.life, c.owner), all = sortGames(await stats(c.life, list, true, (e) => { lost.push(e); }), "playing");
  if (!all.length) return emptyState({ title: publicOnly ? "No public games" : "No games yet", text: publicOnly ? "Roblox did not list private ones for this account." : "What you make in Roblox Studio shows up here." });
  const t = totals(all), missing = unread(all);
  const notes = [missing && `Roblox gave no numbers for ${many(missing, "game")}, so the totals are too low.`, publicOnly && "Public games only: Roblox did not list private ones for this account.", capped && `Only the first ${all.length} are shown. There are more.`].filter(Boolean);

  let q = "";
  const shown = () => (q ? all.filter((g) => g.name.toLowerCase().includes(q)) : all); // the text as typed: "game 1" is not "Game 21"
  const num = (label: string, width: string, key: "playing" | "visits" | "favorites"): Column<Game> => ({ label, width, num: true, sort: (a, b) => (a[key] ?? -1) - (b[key] ?? -1), cell: (g) => h("span", { title: known(g[key], number) }, known(g[key])) });
  const when = (label: string, key: "created" | "updated"): Column<Game> => ({ label, width: "112px", sort: (a, b) => (a[key] ?? 0) - (b[key] ?? 0), cell: (g) => date(g[key]) || "–" });
  const KEYS: readonly SortKey[] = ["name", "playing", "visits", "favorites", "ratio", "created", "updated"]; // same order as the columns
  const scroller = h("div", { class: "scroll" });
  const grid = table<Game>({ label: "Games", items: all, key: (g) => String(g.universeId), rowHeight: 56, scroller, signal: c.life.signal, columns: [
    { label: "Game", width: "minmax(200px,1fr)", sort: (a, b) => byName(a.name, b.name), cell: (g) => name(c, g) },
    num("Playing", "92px", "playing"), num("Visits", "92px", "visits"), num("Favorites", "116px", "favorites"),
    { label: "Likes", width: "84px", num: true, sort: (a, b) => (likeRatio(a.up, a.down) ?? -1) - (likeRatio(b.up, b.down) ?? -1), cell: (g) => h("span", { title: `${counted(g.up, "like", number)}, ${counted(g.down, "dislike", number)}` }, ratioText(likeRatio(g.up, g.down))) },
    when("Created", "created"), when("Updated", "updated")] });
  grid.el.classList.add("wide");
  scroller.append(grid.el);

  /** In the order the table has now. The table keeps that to itself, but says it in its header for screen readers. */
  const sorted = () => {
    const heads = [...grid.el.querySelectorAll("[role=columnheader]")], i = heads.findIndex((x) => x.hasAttribute("aria-sort")), key = KEYS[i];
    return key ? sortGames(shown(), key, heads[i]?.getAttribute("aria-sort") === "ascending" ? 1 : -1) : shown();
  };
  const save = button({ label: "Download CSV", onPress: () => download(`roxtra-experiences-${c.label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${day(Date.now())}.csv`, gamesCsv(sorted())) });
  const none = h("p", { class: "muted", hidden: true, style: { padding: "16px", textAlign: "center" } }, "No game matches.");
  scroller.append(none);
  const find = searchField({ label: "Filter games", placeholder: "Filter by name", onSearch: (v) => { q = v.trim().toLowerCase(); const now = shown(); grid.items(now); none.hidden = now.length > 0; save.set({ disabled: !now.length }); } });
  return h("div", null, h("div", { class: "tiles" }, tile("Games", t.count, (n) => number(n) + (capped ? "+" : "")), tile("Playing now", t.playing), tile("Visits", t.visits), tile("Favorites", t.favorites), tile("Like ratio", t.ratio, ratioText, `${counted(t.up, "like", number)}, ${counted(t.down, "dislike", number)}`)),
    lost.length > 0 && h("div", { class: "say" }, failed("Couldn't load some numbers.", null, again)), ...notes.map((n) => h("p", { class: "small muted say" }, n as string)), h("div", { class: "bar" }, h("div", { class: "grow" }, find.el), save.el), scroller);
}

function name(c: Desk, g: Game): HTMLElement {
  const url = gameUrl(g.placeId);
  return h("div", { class: "game" }, picture(c.life, "games/icons", g.universeId, g.name, 36), url ? h("a", { href: url, target: "_blank", rel: "noopener", title: g.name }, g.name) : h("b", { title: g.name }, g.name),
    g.active === false && badge("Private"), h("a", { class: "hub", href: hubUrl(g.universeId), target: "_blank", rel: "noopener", title: "Open in Creator Hub", "aria-label": `${g.name} in Creator Hub` }, icon(iExternal, 16)));
}
