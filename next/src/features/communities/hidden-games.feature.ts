// The window behind "Hidden games": what the community lists for itself but not in its public games. Read-only, loads on the press.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { iconButton } from "../../ui";
import { select } from "../../ui/float.shared";
import { avatar, emptyState, skeleton, swap } from "../../ui/flow.shared";
import { searchField, toggle } from "../../ui/forms.shared";
import { iDown, iUp } from "../../ui/icons";
import { list } from "../../ui/list.shared";
import { openDialog } from "../../ui/window.shared";
import { allGames, isAbort, lazyPictures, sorry, stats, within } from "./api";
import { full, known, plural } from "./format";
import { gameUrl, likeRatio, merge, ratioText, sortGames, type Game, type Listed, type SortKey } from "./games";
import { lateMark, provide } from "./late.shared";
import { hasWords } from "./parse";

export const feature: Feature = { on: "groups.hiddenGames", pages: ["communities"], when: { near: lateMark("hidden") } };
export const start: Start = (ctx) => provide(ctx, "hidden", ({ groupId, from }) => show(ctx, groupId, from));

const CSS = `.bar{display:flex;flex-wrap:wrap;align-items:end;gap:var(--rx-s3);margin-bottom:var(--rx-s3)}.bar>:first-child{flex:1 1 180px}
.game{display:flex;align-items:center;gap:var(--rx-s3);height:100%;padding:0 var(--rx-s3);border-radius:var(--rx-r2);background:var(--rx-surface-2);color:var(--rx-text);text-decoration:none}
.game .k-av{border-radius:var(--rx-r2)}.game>div{min-width:0}.game b,.game .muted{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}a.game:hover{background:var(--rx-hover)}.say{margin-bottom:var(--rx-s3)!important}`;
const SORTS = [["updated", "Recently updated"], ["name", "Name"], ["visits", "Visits"], ["ratio", "Like ratio"], ["likes", "Likes"], ["playing", "Players now"]] as const satisfies readonly (readonly [SortKey, string])[];
type Sort = (typeof SORTS)[number][0];
const NEEDS_STATS: readonly SortKey[] = ["ratio", "likes", "playing"];

function show(page: Ctx, gid: number, from: Element): void {
  const gone = new AbortController(), ctx = within(page, gone.signal), count = h("p", { class: "muted", role: "status" }, "Loading experiences…");
  const box = h("div", null, count, skeleton("box", { count: 4, height: 64 }));
  const win = openDialog({ title: "Hidden games", size: "l", from, body: box, css: CSS, onClose: () => gone.abort() });
  page.undo(win.close);
  let seen = 0;
  allGames(ctx, gid, (n) => { seen = Math.max(seen, n); count.textContent = `Loading experiences… ${full(seen)}`; }).then((r) => {
    void swap(box, r.all.length ? view(ctx, win.body, r) : emptyState({ title: "No experiences", text: "This community has no games." }));
  }).catch((e: unknown) => { if (!isAbort(e)) void swap(box, emptyState({ title: "Could not load the list", text: sorry(e, "this community's games") })); });
}

function view(ctx: Ctx, scroller: HTMLElement, { all, hidden, capped }: { all: Listed[]; hidden: Listed[]; capped: boolean }): HTMLElement {
  const secret = new Set(hidden.map((g) => g.id)), icon = lazyPictures(ctx, "games/icons?universeIds");
  let games: Game[] = merge(all, [], []), loaded = false, every = false, q = "", by: Sort = "updated", dir: 1 | -1 = -1, turn = 0;
  const say = h("p", { class: "muted say", role: "status" });
  const row = (g: Game) => {
    const url = gameUrl(g.placeId), ratio = likeRatio(g.up, g.down), pic = h("span"), text = [`${known(g.visits, full)} visits`, by === "playing" && `${known(g.playing, full)} playing`, ratio !== null && `${ratioText(ratio)} liked`].filter(Boolean).join(" · ");
    const draw = (src: string | null) => pic.replaceChildren(avatar({ name: g.name, src, size: 40 }));
    draw(null); void icon(g.universeId).then((src) => { if (src) draw(src); }, () => {});
    const body = [pic, h("div", null, h("b", { title: g.name }, g.name), h("span", { class: "small muted" }, text))];
    return url ? h("a", { class: "game", href: url, target: "_blank", rel: "noopener" }, ...body) : h("div", { class: "game" }, ...body);
  };
  const cards = list<Game>({ label: "Hidden games", items: [], key: (g) => String(g.universeId), row, rowHeight: 64, gap: 8, minWidth: 260, scroller, signal: ctx.signal });
  const none = h("div", { hidden: true });
  const draw = async () => {
    const mine = ++turn;
    if (NEEDS_STATS.includes(by) && !loaded) {
      say.textContent = "Loading likes and players…";
      const got = await stats(ctx, all);
      if (mine !== turn) return;
      games = got; loaded = true;
    }
    const pool = every ? games : games.filter((g) => secret.has(g.universeId)), shown = sortGames(pool.filter((g) => hasWords(g.name, q)), by, dir);
    say.textContent = `${every ? plural(pool.length, "game") : plural(pool.length, "hidden game")}${capped ? " (first 1000 only)" : ""}. Hidden means the community lists it, but not publicly.`;
    none.hidden = shown.length > 0;
    if (!shown.length) none.replaceChildren(q ? emptyState({ title: "No name matches", text: "Try fewer letters." }) : emptyState({ title: "No hidden games", text: "Every game of this community is publicly visible." }));
    cards.items(shown);
  };
  const go = () => { draw().catch((e: unknown) => { if (!isAbort(e)) say.textContent = sorry(e, "likes and players"); }); };
  const order = iconButton({ icon: iDown, label: "Highest first", onPress: () => { dir = dir === 1 ? -1 : 1; order.set({ icon: dir === 1 ? iUp : iDown, label: dir === 1 ? "Lowest first" : "Highest first" }); go(); } });
  const bar = h("div", { class: "bar" }, searchField({ label: "Search these games", placeholder: "Search", onSearch: (v) => { q = v; go(); } }).el,
    select<Sort>({ label: "Sort by", value: by, choices: SORTS.map(([value, label]) => ({ value, label })), onChange: (v) => { by = v; go(); } }).el, order.el,
    toggle({ label: "Show all games", onChange: (on) => { every = on; go(); } }).el);
  go();
  return h("div", null, bar, say, cards.el, none);
}
