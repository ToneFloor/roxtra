// The window behind "Hidden games": what the community lists for itself but not in its public games. Read-only, loads on the press.
import { h, type Ctx } from "../../core";
import { many, number } from "../../core/format";
import { thumb } from "../../core/lookups";
import type { Life } from "../../core/net";
import { iconButton } from "../../ui";
import { select } from "../../ui/float.shared";
import { avatar, emptyState, failed, skeleton, swap } from "../../ui/flow.shared";
import { searchField, toggle } from "../../ui/forms.shared";
import { iDown, iUp } from "../../ui/icons";
import { list } from "../../ui/list.shared";
import { openDialog } from "../../ui/window.shared";
import { allGames, isAbort, sorry, stats } from "./api";
import { counted, known } from "./format";
import { gameUrl, likeRatio, merge, ratioText, sortGames, type Game, type Listed, type SortKey } from "./games";
import { hasWords } from "./parse";


const CSS = `.bar{display:flex;flex-wrap:wrap;align-items:end;gap:var(--rx-s3);margin-bottom:var(--rx-s3)}.bar>:first-child{flex:1 1 180px}
.game{display:flex;align-items:center;gap:var(--rx-s3);height:100%;padding:0 var(--rx-s3);border-radius:var(--rx-r2);background:var(--rx-surface-2);color:var(--rx-text);text-decoration:none}
.game .k-av{border-radius:var(--rx-rp)}.game>div{min-width:0}.game b,.game .muted{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}a.game:hover{background:var(--rx-hover)}.say{margin-bottom:var(--rx-s3)!important}`;
const SORTS = [["updated", "Recently updated"], ["name", "Name"], ["visits", "Visits"], ["ratio", "Like ratio"], ["likes", "Likes"], ["playing", "Players now"]] as const satisfies readonly (readonly [SortKey, string])[];
type Sort = (typeof SORTS)[number][0];
const NEEDS_STATS: readonly SortKey[] = ["ratio", "likes", "playing"];

export function show(page: Ctx, gid: number, from: Element): void {
  const gone = new AbortController(), count = h("p", { class: "muted", role: "status" }, "Loading games…");
  const box = h("div", null, count, skeleton("box", { count: 4, height: 64 }));
  const win = openDialog({ title: "Hidden games", size: "l", from, body: box, css: CSS, onClose: () => gone.abort() });
  page.undo(win.close);
  let seen = 0;
  const go = () => { allGames(gone, gid, (n) => { seen = Math.max(seen, n); count.textContent = `Loading games… ${number(seen)}`; }).then((r) => {
    void swap(box, r.all.length ? view(gone, win.body, r) : emptyState({ title: "No games", text: "This community has no games." }));
  }).catch((e: unknown) => { if (!isAbort(e)) void swap(box, failed(sorry(e, "this community's games"), e, () => { void swap(box, skeleton("box", { count: 4, height: 64 })); go(); })); }); };
  go();
}

function view(life: Life, scroller: HTMLElement, { all, hidden, capped }: { all: Listed[]; hidden: Listed[]; capped: boolean }): HTMLElement {
  const secret = new Set(hidden.map((g) => g.id));
  let games: Game[] = merge(all, [], []), loaded = false, every = false, q = "", by: Sort = "updated", was: Sort = by, dir: 1 | -1 = -1, turn = 0;
  const say = h("p", { class: "muted say", role: "status" });
  const row = (g: Game) => {
    const url = gameUrl(g.placeId), ratio = likeRatio(g.up, g.down), pic = h("span"), text = [counted(g.visits, "visit", number), by === "playing" && `${known(g.playing, number)} playing`, by === "likes" ? counted(g.up, "like", number) : ratio !== null && `${ratioText(ratio)} liked`].filter(Boolean).join(" · ");
    const draw = (src: string | null) => pic.replaceChildren(avatar({ name: g.name, src, size: 40 }));
    draw(null); void thumb(life, "games/icons", g.universeId).then((src) => { if (src) draw(src); }, () => {});
    const body = [pic, h("div", null, h("b", { title: g.name }, g.name), h("span", { class: "small muted" }, text))];
    return url ? h("a", { class: "game", href: url, target: "_blank", rel: "noopener" }, ...body) : h("div", { class: "game" }, ...body);
  };
  const cards = list<Game>({ label: "Hidden games", items: [], key: (g) => String(g.universeId), row, rowHeight: 64, gap: 8, minWidth: 260, scroller, signal: life.signal });
  const none = h("div", { hidden: true }), bad = h("div");
  const draw = async () => {
    const mine = ++turn, needs = NEEDS_STATS.includes(by);
    if (needs && !loaded) {
      const lost: unknown[] = [];
      say.textContent = "Loading likes and players…"; bad.replaceChildren();
      const got = await stats(life, all, false, (e) => { lost.push(e); });
      if (mine !== turn) return;
      games = got; loaded = true; // also when some are lost, or each letter typed would ask again
      if (lost.length) bad.append(h("div", { class: "say" }, failed("Couldn't load some likes and players.", lost[0], () => { loaded = false; go(); })));
    }
    bad.hidden = !needs;
    const pool = every ? games : games.filter((g) => secret.has(g.universeId)), shown = sortGames(pool.filter((g) => hasWords(g.name, q)), by, dir);
    say.textContent = `${many(pool.length, every ? "game" : "hidden game")}${capped ? " (first 1,000 only)" : ""}. Hidden means the community lists it, but not publicly.`;
    none.hidden = shown.length > 0;
    if (!shown.length) none.replaceChildren(q ? emptyState({ title: "No name matches", text: "Try fewer letters." }) : emptyState({ title: "No hidden games", text: "Every game of this community is publicly visible." }));
    cards.items(shown);
    if (by !== was) { was = by; cards.refresh(); } // the line of each game says what they are sorted by
  };
  const go = () => { draw().catch((e: unknown) => { if (!isAbort(e)) say.textContent = sorry(e, "likes and players"); }); };
  /** The arrow, in the words of what it sorts. */
  const face = () => { const [up, down] = by === "name" ? ["A to Z", "Z to A"] : by === "updated" ? ["Oldest first", "Newest first"] : ["Lowest first", "Highest first"]; return dir === 1 ? { icon: iUp, label: up } : { icon: iDown, label: down }; };
  const order = iconButton({ ...face(), onPress: () => { dir = dir === 1 ? -1 : 1; order.set(face()); go(); } });
  const bar = h("div", { class: "bar" }, searchField({ label: "Search these games", placeholder: "Search", onSearch: (v) => { q = v; go(); } }).el,
    select<Sort>({ label: "Sort", hideLabel: true, value: by, choices: SORTS.map(([value, label]) => ({ value, label })), onChange: (v) => { by = v; dir = v === "name" ? 1 : -1; order.set(face()); go(); } }).el, order.el,
    toggle({ label: "Show all games", onChange: (on) => { every = on; go(); } }).el);
  go();
  return h("div", null, bar, say, bad, cards.el, none);
}
