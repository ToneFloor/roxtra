// "Game completion" at the end of a profile: a button, then a progress bar with Stop, then every game with how many of its badges this
// player has. A game opens in a window with the badges themselves. Follows RoGold (CREDITS.md), rewritten for ROXTRA.
import { h, type Ctx } from "../../../core";
import { date } from "../../../core/format";
import { thumb, type ThumbKind } from "../../../core/lookups";
import { button, mount, real, seen, type Child } from "../../../ui";
import { collapse, emptyState, progress, rollingNumber, skeleton, swap } from "../../../ui/flow.shared";
import { select } from "../../../ui/float.shared";
import { checkbox, searchField } from "../../../ui/forms.shared";
import { list } from "../../../ui/list.shared";
import { openDialog } from "../../../ui/window.shared";
import { whole } from "../money/format";
import { isAbort, statusOf, type Life } from "../net";
import { ageLabel } from "../rolimons/table";
import { earned, gameBadges, loadScan, saveScan, scan, type Scan } from "./run";
import { figure, isObtainable, MAX_OWNED, overall, rarity, sortBadges, sortGames, type Game, type Mode, type SortBy } from "./scan";

const FEW = 20;
const CSS = `
header{display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:32px;margin-bottom:8px}.in{padding:8px 0 24px}.start{display:grid;gap:12px;justify-items:start;max-width:560px}
.go{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 16px;align-items:center}.go>p{grid-column:1/-1;margin:0}
.sums{display:flex;flex-wrap:wrap;gap:8px 40px}.sums b{display:block;font-size:20px;line-height:26px;color:var(--rx-text-strong)}.note{margin:8px 0 0}
.bar{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1fr) auto;gap:12px 16px;align-items:end;margin:16px 0 8px}.bar>:last-child{padding-bottom:10px}@media(width<700px){.bar{grid-template-columns:1fr}}
.g{display:grid;grid-template-columns:40px minmax(0,1fr) minmax(60px,160px) 56px;gap:12px;align-items:center;width:100%;height:100%;padding:0 8px;border:0;border-radius:var(--rx-r2);background:none;color:var(--rx-text);text-align:start;cursor:pointer}.g:hover{background:var(--rx-hover)}
.g img,.bd img{display:block;border-radius:var(--rx-r2);background:var(--rx-surface-3)}.cut{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.th{height:4px;border-radius:2px;background:var(--rx-line-strong);overflow:hidden}.th>i{display:block;height:100%;border-radius:2px;background:var(--rx-emph)}.th.all>i{background:var(--rx-pos)}.num{text-align:end}
.foot{display:flex;justify-content:center;margin-top:8px}`;
const BADGES = `.bd{display:grid;grid-template-columns:44px minmax(0,1fr);gap:12px;align-items:center;height:100%}.bd img{display:block;border-radius:var(--rx-r2);background:var(--rx-surface-3)}.bd.no img{opacity:.45}.cut{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.got{color:var(--rx-pos)}.top{display:flex;justify-content:space-between;gap:12px;align-items:center;margin-bottom:16px}`;
/** A near miss never shows as 100%. */
const pct = (p: number | null): string => (p === null ? "?" : `${(p > 99.9 && p < 100 ? 99.9 : p).toFixed(1).replace(/\.0$/, "")}%`);
const plural = (n: number, word: string) => `${whole(n)} ${word}${n === 1 ? "" : "s"}`;
function pic(life: Life, kind: ThumbKind, id: number | null, size: number, ask: string): HTMLElement {
  const img = h("img", { alt: "", loading: "lazy", width: size, height: size });
  if (id) void thumb(life, kind, id, ask).then((u) => { if (u) img.src = u; }).catch(() => undefined);
  return img;
}

function openGame(uid: number, g: Game, mode: Mode, from: Element): void {
  const life = new AbortController(), view = { signal: life.signal }, body = h("div", null, skeleton("text", { count: 6 })), f = figure(g, mode);
  const d = openDialog({ title: g.name, size: "m", from, css: BADGES, body: [h("div", { class: "top" }, h("span", { class: "muted" }, f.total === null ? `${plural(f.owned, "badge")}, total unknown` : `${whole(f.owned)} of ${plural(f.total, mode === "obtainable" && g.obtainable ? "obtainable badge" : "badge")}`), button({ label: "Open game", size: "s", href: `https://www.roblox.com/games/${g.placeId}` }).el), body], onClose: () => life.abort() });
  void (async () => {
    const [all, dates] = await Promise.all([g.universeId ? gameBadges(view, g.universeId) : null, earned(view, uid, g.owned)]);
    if (!all) return void swap(body, emptyState({ title: "No list for this game", text: g.universeId ? "It has more than 1,000 badges." : "Roblox did not say which game this is." }));
    const mine = new Set(g.owned), rows = sortBadges(all.map((b) => ({ ...b, owned: mine.has(b.id), awardedAt: dates.get(b.id) })));
    void swap(body, list({ label: "Badges", items: rows, key: (b) => String(b.id), rowHeight: 52, gap: 12, minWidth: 220, scroller: d.body, signal: life.signal, row: (b) => {
      const when = date(b.awardedAt), says = b.owned ? (when ? `Earned ${when}` : "Earned") : !b.enabled ? "Switched off" : mode === "all" || isObtainable(b) ? "Not earned" : "Not earned, not counted";
      return h("div", { class: `bd${b.owned ? "" : " no"}`, title: b.desc || b.name }, pic(view, "badges/icons", b.id, 44, "150x150"), h("div", { style: "min-width:0" }, h("b", { class: "cut" }, b.name),
        h("span", { class: "small muted cut" }, `${(b.rate * 100).toFixed(b.rate < 0.01 ? 2 : 1)}% win it · ${rarity(b.rate)}`), h("span", { class: `small cut ${b.owned ? "got" : "muted"}` }, says)));
    } }).el);
  })().catch((e: unknown) => { if (!isAbort(e)) void swap(body, h("p", { role: "alert" }, "Roblox did not share this game's badges.")); });
}

export async function completionCard(ctx: Ctx, host: HTMLElement, uid: number): Promise<void> {
  const root = mount(host, { signal: ctx.signal, css: CSS }), body = h("div"), again = button({ label: "Refresh", size: "s", kind: "quiet", onPress: () => void start() });
  let mode: Mode = "obtainable", by: SortBy = "completion", query = "", many = FEW, run: AbortController | null = null, now: Scan | null = null;
  again.el.hidden = true;

  const idle = (note: Child) => { again.el.hidden = true; return h("div", { class: "start" }, h("p", { class: "muted", role: "status" }, note), button({ label: "Load game completion", onPress: () => void start() }).el); };
  async function start(): Promise<void> {
    if (run) return;
    const life = run = new AbortController(), stop = () => life.abort();
    ctx.signal.addEventListener("abort", stop, { once: true });
    const bar = progress({ label: "Reading badges", value: 0 }), says = h("p", { class: "small muted", role: "status" }, "Starting…");
    again.el.hidden = true;
    void swap(body, h("div", { class: "go" }, bar.el, button({ label: "Stop", size: "s", onPress: stop }).el, says));
    try {
      const got = await scan({ signal: life.signal }, uid, (n, text) => { bar.set({ value: n }); says.textContent = text; });
      if (!got) return void swap(body, idle("This player has no badges yet."));
      now = got; many = FEW;
      if (!got.missed) void saveScan(got.data).catch(() => undefined);
      void swap(body, result(got));
    } catch (e) {
      if (ctx.signal.aborted) return;
      void swap(body, now ? result(now) : idle(isAbort(e) ? "Stopped. Nothing was saved." : statusOf(e) === 429 ? "Roblox is limiting requests. Try again in a minute." : "Roblox did not share this player's badges. Try again later."));
    } finally { run = null; ctx.signal.removeEventListener("abort", stop); }
  }

  function result({ data, missed }: Scan): HTMLElement {
    again.el.hidden = false;
    const n = [0, 1, 2].map(() => rollingNumber(0, whole)), part = h("b", { class: "num", style: "text-align:start" });
    const line = [missed ? "Some of it could not be read, so this is incomplete and was not saved. " : "", data.badges >= MAX_OWNED ? `Only the newest ${whole(MAX_OWNED)} badges are counted. ` : "", `Read ${ageLabel(Date.now(), data.t)}.`].join("");
    const row = (g: Game) => {
      const f = figure(g, mode), full = f.total !== null && f.owned >= f.total;
      const el = h("button", { type: "button", class: "g", "data-place": g.placeId }, pic(ctx, "games/icons", g.universeId, 40, "50x50"),
        h("span", { style: "min-width:0" }, h("b", { class: "cut" }, g.name), h("span", { class: "small muted cut" }, f.total === null ? `${plural(f.owned, "badge")}, total unknown` : `${whole(f.owned)} of ${plural(f.total, "badge")}${full ? ", complete" : ""}`)),
        h("span", { class: `th${full ? " all" : ""}`, "aria-hidden": "true" }, h("i", { style: `width:${f.percent ?? 0}%` })), h("span", { class: "num" }, pct(f.percent)));
      el.addEventListener("click", (e) => { if (real(e) && seen(el)) openGame(uid, g, mode, el); });
      return el;
    };
    const games = list<Game>({ label: "Games", items: [], key: (g) => String(g.placeId), row, rowHeight: 56, signal: ctx.signal }), none = h("p", { class: "muted", hidden: true }, "No game matches."), rest = button({ label: "Show more", size: "s", onPress: () => { many += 50; draw(); } });
    function draw(redraw = false): void {
      const q = query.trim().toLowerCase(), all = sortGames(data.games, by, mode).filter((g) => !q || g.name.toLowerCase().includes(q)), o = overall(data.games, mode);
      [o.games, o.badges, o.complete].forEach((v, i) => n[i]!.set({ value: v })); part.textContent = pct(o.percent);
      games.items(all.slice(0, many));
      if (redraw) games.refresh();
      if (none.hidden === !all.length) void collapse(none, !all.length);
      rest.el.hidden = all.length <= many; rest.set({ label: `Show more (${whole(Math.max(0, all.length - many))})` });
    }
    const sum = (el: HTMLElement, label: string) => h("div", null, h("b", { class: "num", style: "text-align:start" }, el), h("span", { class: "muted" }, label));
    const out = h("div", null, h("div", { class: "sums" }, sum(n[0]!.el, "games"), sum(n[1]!.el, "badges"), sum(n[2]!.el, "completed"), h("div", null, part, h("span", { class: "muted" }, "overall"))), h("p", { class: "small muted note", role: "status" }, line),
      h("div", { class: "bar" }, searchField({ label: "Search games", value: query, onSearch: (q) => { query = q; many = FEW; draw(); } }).el,
        select<SortBy>({ label: "Sort", value: by, choices: [{ value: "completion", label: "Most complete" }, { value: "badges", label: "Most badges" }, { value: "name", label: "Name" }, { value: "recent", label: "Earned last" }], onChange: (v) => { by = v; draw(); } }).el,
        checkbox({ label: "Only badges you can still get", checked: mode === "obtainable", onChange: (on) => { mode = on ? "obtainable" : "all"; draw(true); } }).el), none, games.el, h("div", { class: "foot" }, rest.el));
    draw();
    return out;
  }

  const kept = await loadScan(uid).catch(() => null);
  if (ctx.signal.aborted) return;
  if (kept) now = { data: kept, missed: false };
  body.append(now ? result(now) : idle("See how many badges this player has in every game, and what is left to get. It reads all their badges, so a big profile takes a minute."));
  const card = h("div", { hidden: true }, h("div", { class: "in" }, h("header", null, h("h2", null, "Game completion"), again.el), body));
  root.box.append(card);
  void collapse(card, true);
}
