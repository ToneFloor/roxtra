// Every place of the experience: search, sort, version number. Starts when its tab is first shown.
// Adapted from RoValra (GPL-3.0) content/features/games/tab/Subplaces.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { thumb } from "../../core/lookups";
import { batch, read } from "../../core/net";
import { button, mount } from "../../ui";
import { select } from "../../ui/float.shared";
import { card, emptyState, skeleton, swap } from "../../ui/flow.shared";
import { searchField } from "../../ui/forms.shared";
import { list } from "../../ui/list.shared";
import { pages } from "./cursor";
import { gameOf } from "./game.shared";
import { filterPlaces, normalizePlaces, parseIcons, parseVersions, sortPlaces, type Order, type Place, type PlaceSort } from "./logic/places";
import { PIC, pic } from "./pic";
import { date } from "../../core/format";
import { plural, whole } from "./words";

export const feature: Feature = { on: "games.subplaces", pages: ["game"], when: { near: "#rx-subplaces" } };

const SORTS = [
  { value: "default-desc", label: "Main place first" }, { value: "default-asc", label: "Main place last" },
  { value: "updated-desc", label: "Last updated" }, { value: "updated-asc", label: "Longest without update" },
  { value: "created-desc", label: "Newest" }, { value: "created-asc", label: "Oldest" },
  { value: "name-asc", label: "Name (A-Z)" }, { value: "name-desc", label: "Name (Z-A)" },
] as const;
const CSS = `:host{display:block;padding:12px 0}.bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;margin-bottom:16px}.bar>:first-child{flex:1 1 220px;max-width:360px}.bar>.muted{margin-left:auto}
.k-cd{height:100%;padding:12px}.in{display:flex;align-items:center;gap:12px;min-width:0}.in>span:last-child{min-width:0}.in b{display:-webkit-box;overflow:hidden;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow-wrap:anywhere}.in small{display:block}${PIC}`;

const version = batch<number, number>({ max: 100, load: (ctx, ids) => read(ctx, "https://develop.roblox.com/v1/assets/latest-versions", { maxAge: 300_000, retry: false, body: { assetIds: ids, versionStatus: "Published" }, parse: parseVersions }) });

// Places have their own picture address, which core's thumb() doesn't know
const icon = batch<number, string>({ max: 100, maxAge: 600_000, load: (ctx, ids) => read(ctx, `https://thumbnails.roblox.com/v1/places/gameicons?placeIds=${ids.join(",")}&size=150x150&format=Webp&isCircular=false`, { retry: false, parse: parseIcons }) });

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx);
  if (!game) return;
  const host = h("div"), box = mount(host, { signal: ctx.signal, css: CSS }).box;
  ctx.place(host, { at: "#rx-subplaces", where: "first" });
  const load = async () => {
    void swap(box, skeleton("box", { height: 84, count: 3 }));
    try {
      const { rows, whole: all } = await pages(ctx, `https://develop.roblox.com/v2/universes/${game.universeId}/places?limit=100`, { max: 20 });
      const places = normalizePlaces(rows);
      void swap(box, places.length ? view(ctx, places, all) : emptyState({ title: "This game has no places" }));
    } catch {
      if (!ctx.signal.aborted) void swap(box, emptyState({ title: "Couldn't load subplaces", text: "Roblox didn't answer.", action: button({ label: "Try again", onPress: () => void load() }).el }));
    }
  };
  await load();
};

function view(ctx: Ctx, places: readonly Place[], all: boolean): HTMLElement {
  let sort: PlaceSort = "default", order: Order = "desc", term = "";
  const status = h("span", { class: "muted", role: "status" }), none = emptyState({ title: "No subplaces match", text: "Try another word." });
  const grid = list({ label: "Subplaces", items: places, key: (p) => String(p.id), row: (p) => tile(ctx, p), rowHeight: 84, gap: 12, minWidth: 260, signal: ctx.signal });
  const draw = () => {
    const show = filterPlaces(sortPlaces(places, sort, order), term);
    status.textContent = `${plural(show.length, "place")}${term.trim() ? " match" : ""}${all ? "" : " (the first 2,000)"}`;
    none.hidden = show.length > 0;
    grid.items(show);
  };
  draw();
  return h("div", null, h("div", { class: "bar" },
    searchField({ label: "Search subplaces", placeholder: "Search subplaces", onSearch: (q) => { term = q; draw(); } }).el,
    select({ label: "Sort subplaces", hideLabel: true, value: "default-desc", choices: SORTS, onChange: (v) => { [sort, order] = v.split("-") as [PlaceSort, Order]; draw(); } }).el, status), grid.el, none);
}
function tile(ctx: Ctx, p: Place): HTMLElement {
  const facts = [p.isRootPlace ? "Main place" : "Subplace", p.updated ? `Updated ${date(p.updated)}` : ""].filter(Boolean).join(" · "), small = h("small", { class: "muted" }, facts);
  void version(ctx, p.id).then((v) => { if (v) small.textContent = `${facts} · v${whole(v)}`; }, () => {});
  return card({ label: p.name, href: `https://www.roblox.com/games/${p.id}`, body: h("div", { class: "in" }, pic(icon(ctx, p.id), 60), h("span", null, h("b", null, p.name), small)) });
}
