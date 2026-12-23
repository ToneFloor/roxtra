// What is in the Subplaces tab: every place of the game, with search and one sort menu. Read when the tab is first shown.
import { h, type Feature, type Start } from "../../core";
import { date } from "../../core/format";
import { batch, read } from "../../core/net";
import { mount } from "../../ui";
import { card, emptyState, failed, skeleton, swap } from "../../ui/flow.shared";
import { select } from "../../ui/float.shared";
import { searchField } from "../../ui/forms.shared";
import { list } from "../../ui/list.shared";
import { pages } from "./cursor";
import { gameOf } from "./game.shared";
import { filterPlaces, normalizePlaces, parseIcons, parseVersions, sortPlaces, type Order, type Place, type PlaceSort } from "./logic/places";
import { PIC, pic } from "./pic";
import { plural, whole } from "./words";

const PANEL = "#rx-subplaces";
export const feature: Feature = { on: "games.subplaces", pages: ["game"], when: { near: PANEL } };

type Pick = `${PlaceSort} ${Order}`;
const SORTS: readonly { value: Pick; label: string }[] = [
  { value: "default desc", label: "Main place first" },
  { value: "updated desc", label: "Last updated" }, { value: "updated asc", label: "Longest without update" },
  { value: "created desc", label: "Newest first" }, { value: "created asc", label: "Oldest first" },
  { value: "name asc", label: "Name: A to Z" }, { value: "name desc", label: "Name: Z to A" },
];
const ROW = 88; // a 64 px picture and its padding
const WIDE = 288; // at least: a long date in a wide font fits beside the picture
const CSS = `:host{display:block;padding:12px 0}.bar{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-bottom:12px}.bar>.find{flex:0 1 280px}.bar>.count{margin-inline-start:auto}
.wait{display:grid;grid-template-columns:repeat(auto-fill,minmax(${WIDE}px,1fr));gap:12px}.k-cd{height:100%;padding:12px}.in{display:flex;align-items:center;gap:12px;min-width:0}.in>div{min-width:0}.in :is(b,small){display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}${PIC}`;

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx);
  if (!game) return;
  const url = `https://develop.roblox.com/v2/universes/${game.universeId}/places?limit=100`, host = h("div"), { box } = mount(host, { signal: ctx.signal, css: CSS });
  ctx.place(host, { at: PANEL, where: "last" });

  const icon = batch<number, string>({ max: 100, maxAge: 600_000, load: (life, ids) => read(life, `https://thumbnails.roblox.com/v1/places/gameicons?placeIds=${ids.join(",")}&size=150x150&format=Webp&isCircular=false`, { retry: false, parse: parseIcons }) });
  const version = batch<number, number>({ max: 100, maxAge: 600_000, load: (life, ids) => read(life, "https://develop.roblox.com/v1/assets/latest-versions", { body: { assetIds: ids, versionStatus: "Published" }, retry: false, parse: parseVersions }) });
  const tile = (p: Place): HTMLElement => {
    const kind = p.isRootPlace ? "Main place" : "Subplace", what = h("small", { class: "muted" }, kind);
    version(ctx, p.id).then((v) => { if (v) what.textContent = `${kind} · v${v}`; }, () => {}); // it has its line already: nothing moves
    return card({ label: p.name, href: `https://www.roblox.com/games/${p.id}`, body: h("div", { class: "in", title: p.name }, pic(icon(ctx, p.id), 64), h("div", null, h("b", null, p.name), what, Number.isFinite(Date.parse(p.updated)) && h("small", { class: "muted" }, `Updated ${date(p.updated)}`))) });
  };

  async function load(): Promise<void> {
    void swap(box, h("div", { class: "wait" }, Array.from({ length: 6 }, () => skeleton("box", { height: ROW }))));
    try {
      const got = await pages(ctx, url, { max: 20 });
      if (!ctx.signal.aborted) draw(normalizePlaces(got.rows), got.whole);
    } catch (e) { if (!ctx.signal.aborted) void swap(box, failed("Couldn't load the subplaces.", e, () => void load())); }
  }
  function draw(all: Place[], complete: boolean): void {
    if (!all.length) { void swap(box, emptyState({ title: "This game has no places" })); return; }
    let sort: Pick = "default desc", q = "";
    const pick = () => { const [by, order] = sort.split(" ") as [PlaceSort, Order]; return sortPlaces(filterPlaces(all, q), by, order); };
    const count = h("span", { class: "count muted", role: "status" }), none = h("div", null, emptyState({ title: "No subplaces match", text: "Try another word." }));
    const cards = list({ label: "Subplaces", items: pick(), key: (p) => String(p.id), row: tile, rowHeight: ROW, gap: 12, minWidth: WIDE, signal: ctx.signal });
    const say = (n: number) => { count.textContent = `${plural(n, "place")}${q.trim() ? " match" : ""}${complete ? "" : ` (the first ${whole(2000)})`}`; none.hidden = n > 0; };
    const update = () => { const now = pick(); cards.items(now); say(now.length); };
    say(all.length);
    const find = searchField({ label: "Search subplaces", placeholder: "Search subplaces", onSearch: (text) => { q = text; update(); } });
    find.el.classList.add("find");
    void swap(box, [h("div", { class: "bar" }, find.el, select<Pick>({ label: "Sort subplaces", hideLabel: true, value: sort, choices: SORTS, onChange: (v) => { sort = v; update(); } }).el, count), cards.el, none]);
  }
  await load();
};
