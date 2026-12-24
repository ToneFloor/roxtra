// The Game completion window: every game this player has badges in, and behind each one a window with its badges. It only reads.
import { h, type Ctx } from "../../../core";
import { ago, date, many, number } from "../../../core/format";
import { thumb } from "../../../core/lookups";
import { bar, button, real } from "../../../ui";
import { select, tooltip } from "../../../ui/float.shared";
import { emptyState, failed, noMatch, progress, rollingNumber, skeleton, swap } from "../../../ui/flow.shared";
import { checkbox, searchField } from "../../../ui/forms.shared";
import { list } from "../../../ui/list.shared";
import { openDialog } from "../../../ui/window.shared";
import { rarityLabel } from "../../games/public";
import { sleep, type Life } from "../net";
import { earned, gameBadges, loadScan, saveScan, scan, type Scan } from "./run";
import { figure, isObtainable, MAX_OWNED, onlyObtainable, overall, sortBadges, sortGames, withTotals, type Badge, type Game, type Mode, type SortBy } from "./scan";

const STEP = 50; // games at a time: a few windows full
const DATES_WAIT = 3000; // ms the badges wait for their dates; later ones are filled in
const ROW = 60, BADGE = 64;
const SORTS: { value: SortBy; label: string }[] = [
  { value: "completion", label: "Completion: highest first" },
  { value: "badges", label: "Badges: most first" },
  { value: "name", label: "Name: A to Z" },
  { value: "recent", label: "Newest badge" },
];

const CSS = `
.c-box{min-height:min(480px,60vh)}
.c-read{display:grid;gap:var(--rx-s3);justify-items:start}.c-read>.k-bar{width:100%}
.c-top{display:flex;align-items:center;justify-content:space-between;gap:var(--rx-s3)}
.c-sums{display:flex;flex-wrap:wrap;gap:4px var(--rx-s4);color:var(--rx-text-muted)}.c-sums b{color:var(--rx-text-strong);font-size:16px}
.c-said{margin:var(--rx-s2) 0 var(--rx-s4);color:var(--rx-text-muted)}
.c-tools{display:flex;flex-wrap:wrap;align-items:center;gap:var(--rx-s3);margin-bottom:var(--rx-s3)}.c-tools>.k-in{flex:1 1 200px}
.c-pic{flex:none;width:44px;height:44px;border-radius:var(--rx-rp);overflow:hidden;background:var(--rx-surface-3)}.c-pic img{display:block;width:100%;height:100%;object-fit:cover}.c-pic img:not([src]){visibility:hidden}
.c-game{display:flex;align-items:center;gap:var(--rx-s3);width:100%;height:100%;padding:0 var(--rx-s2);border:0;border-radius:var(--rx-r2);background:none;color:var(--rx-text);font:inherit;text-align:start;cursor:pointer}.c-game:hover{background:var(--rx-hover)}.c-game:active{background:var(--rx-press)}
.c-facts{flex:1;min-width:0;display:grid;grid-template-columns:minmax(0,1fr) 96px 52px;align-items:center;gap:0 var(--rx-s3)}
.c-words{min-width:0}.c-words>*{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.c-words>b{color:var(--rx-text-strong)}.c-words>span{color:var(--rx-text-muted);font-size:12px;line-height:16px}
.c-pct{text-align:end;font-variant-numeric:tabular-nums;color:var(--rx-text-strong)}
.c-full .k-bar{--bar:var(--rx-pos)}.c-full .c-words>span{color:var(--rx-pos)}
.c-more{display:flex;align-items:center;gap:var(--rx-s3);margin-top:var(--rx-s3);color:var(--rx-text-muted)}
.c-badge{display:flex;align-items:center;gap:var(--rx-s3);height:100%}.c-badge>.c-pic{width:48px;height:48px;border-radius:50%}
.c-miss>.c-pic{opacity:.45}.c-miss b{color:var(--rx-text-muted);font-weight:400}
@media(max-width:600px){.c-top,.c-tools{flex-direction:column;align-items:stretch}.c-tools>.k-in{flex:none}.c-top>.k-btn{align-self:start}.c-facts{grid-template-columns:minmax(0,1fr) 40px 48px}}`;

/** A game's or the overall percent. Rounding never makes it complete, and never makes something nothing. */
const percent = (p: number | null): string => p === null ? "?" : p > 0 && p < 0.05 ? "<0.1%" : p < 100 ? `${Math.min(99.9, Number(p.toFixed(1)))}%` : "100%";
/** How many players win a badge, in percent: a rare one keeps the digits that say how rare. */
const share = (p: number): string => p > 0 && p < 0.0001 ? "<0.0001%" : `${Number(p < 1 ? p.toPrecision(2) : p.toFixed(1))}%`;
const count = (g: Game, mode: Mode): string => { const f = figure(g, mode); return f.total === null ? `${many(f.owned, "badge")}, total unknown` : `${number(f.owned)} of ${many(f.total, "badge")}`; };

function picture(src: Promise<string | null> | null): HTMLElement {
  const img = h("img", { alt: "", onError: () => img.removeAttribute("src") });
  void src?.then((s) => { if (s) img.src = s; }, () => {}); // none: the empty box stays
  return h("span", { class: "c-pic" }, img);
}

export function openCompletion(ctx: Ctx, uid: number): void {
  const view = new AbortController(), life: Life = { signal: AbortSignal.any([ctx.signal, view.signal]) };
  const box = h("div", { class: "c-box" }, skeleton("text", { count: 6, height: 40 }));
  const win = openDialog({ title: "Game completion", size: "l", css: CSS, body: box, signal: ctx.signal, onClose: () => view.abort() });
  let last: Scan | null = null, reading = false, pane = new AbortController();
  let words = "", by: SortBy = "completion", mode: Mode = "obtainable", limit = STEP; // they outlive a new reading

  /** Ends the list that was there. The next one lives until this is called again, or the window closes. */
  const fresh = () => { pane.abort(); pane = new AbortController(); return AbortSignal.any([life.signal, pane.signal]); };
  const show = (...next: HTMLElement[]) => void swap(box, next);
  const again = () => button({ label: "Read again", onPress: () => void read() }).el;
  /** A reading ended with nothing to list. Screen readers hear it: the line that spoke is gone. */
  const ended = (title: string, text: string) => { const el = emptyState({ title, text, action: again() }); el.setAttribute("role", "status"); show(el); };

  async function read(): Promise<void> {
    if (reading || life.signal.aborted) return;
    reading = true; limit = STEP; fresh();
    const run = new AbortController(), line = h("p", { class: "muted", role: "status" }, "Reading badges"), done = progress({ label: "Reading badges", value: 0 });
    show(h("div", { class: "c-read" }, done.el, line, button({ label: "Stop", onPress: () => run.abort() }).el));
    let got: Scan | null = null, error: unknown = null;
    try {
      got = await scan({ signal: AbortSignal.any([life.signal, run.signal]) }, uid, (part, text) => { done.set({ value: part }); line.textContent = text; });
      run.signal.throwIfAborted(); // stopped at the very end is stopped too
    } catch (e) { error = e ?? new Error("Nothing came"); }
    reading = false;
    if (life.signal.aborted) return;
    if (!error) {
      last = got;
      if (!got) { ended("No badges", "Once this player earns a badge, its game shows up here."); return; }
      if (!got.missed) void saveScan(got.data).catch(() => {}); // not saved: read again next time
      result(got);
    } else if (last) result(last, !run.signal.aborted);
    else if (run.signal.aborted) ended("Stopped", "Nothing was kept.");
    else show(failed("Couldn't load the badges.", error, () => void read()));
  }

  /** `stale`: reading anew failed, and this is what was there before. */
  function result({ data, missed }: Scan, stale = false): void {
    const signal = fresh(), sum = overall(data.games, mode), complete = rollingNumber(sum.complete), part = rollingNumber(sum.percent ?? -1, (p) => percent(p < 0 ? null : p));
    const unit = (n: number, one: string) => h("span", null, h("b", null, number(n)), n === 1 ? ` ${one}` : ` ${one}s`);
    const sums = h("div", { class: "c-sums", "data-part": "sums" }, unit(sum.games, "game"), " ", unit(sum.badges, "badge"), " ", h("span", null, h("b", null, complete.el), " complete"), " ", h("span", null, h("b", null, part.el), " overall"));
    const said = [
      stale && "Couldn't read it again, so this is the last result.",
      missed && "Some of it couldn't be read, so this is incomplete and not saved.",
      data.badges >= MAX_OWNED && `Reading ends at ${number(MAX_OWNED)} badges, so older ones may be missing.`,
      `Read ${ago(data.t)}.`,
    ].filter(Boolean).join(" ");

    const find = searchField({ label: "Search games", value: words, onSearch: (q) => { words = q; limit = STEP; draw(); } });
    const sort = select<SortBy>({ label: "Sort", value: by, choices: SORTS, onChange: (v) => { by = v; draw(); } });
    const only = checkbox({ label: "Count only badges that can still be earned", checked: mode === "obtainable", onChange: (on) => {
      mode = on ? "obtainable" : "all";
      const now = overall(data.games, mode);
      complete.set({ value: now.complete }); part.set({ value: now.percent ?? -1 });
      draw(); rows.refresh(); // the same games with other figures
    } });
    const none = noMatch(), shown = h("span"), more = button({ label: "Load more", onPress: () => { limit += STEP; draw(); } }), foot = h("div", { class: "c-more" }, more.el, shown);

    const paint = (row: HTMLElement, g: Game) => {
      const f = figure(g, mode), full = f.total !== null && f.owned === f.total, line = bar((f.percent ?? 0) / 100).el;
      line.setAttribute("aria-hidden", "true");
      row.classList.toggle("c-full", full);
      row.lastElementChild?.replaceChildren(h("span", { class: "c-words" }, h("b", null, g.name), " ", h("span", null, count(g, mode) + (full ? " · Complete" : ""))), " ", line, " ", h("span", { class: "c-pct" }, percent(f.percent)));
    };
    const rows = list<Game>({ label: "Games", items: [], key: (g) => String(g.placeId), rowHeight: ROW, gap: 4, scroller: win.body, signal, update: paint, row: (g) => {
      const row = h("button", { type: "button", class: "c-game", "data-place": g.placeId, onClick: (e: MouseEvent) => { if (real(e)) openGame(g, row); } }, picture(g.universeId === null ? null : thumb({ signal }, "games/icons", g.universeId, "50x50")), h("span", { class: "c-facts" }));
      paint(row, g);
      return row;
    } });
    const draw = () => {
      if (signal.aborted) return; // the search speaks a moment after the last key
      const q = words.trim().toLowerCase(), hits = sortGames(q ? data.games.filter((g) => g.name.toLowerCase().includes(q)) : data.games, by, mode), rest = hits.length > limit;
      rows.items(hits.slice(0, limit));
      none.hidden = hits.length > 0;
      foot.hidden = hits.length <= STEP; more.el.hidden = !rest;
      shown.textContent = rest ? `${number(limit)} of ${many(hits.length, "game")}` : `All ${many(hits.length, "game")}`;
    };
    draw();
    show(h("div", { class: "c-top" }, sums, again()), h("p", { class: "c-said", role: "status" }, said), h("div", { class: "c-tools" }, find.el, sort.el, only.el), none, rows.el, foot);
  }

  function openGame(g: Game, from: HTMLElement): void {
    const shut = new AbortController(), mine: Life = { signal: AbortSignal.any([life.signal, shut.signal]) };
    const says = (now: Game) => count(now, mode) + (onlyObtainable(now, mode) ? " that can still be earned" : "");
    const head = h("p", null, says(g)), rest = h("div", { class: "c-box" });
    const dialog = openDialog({ title: g.name, size: "l", from, css: CSS, signal: life.signal, onClose: () => shut.abort(),
      body: [h("div", { class: "c-top", style: { marginBottom: "12px" } }, head, button({ label: "Open game page", href: `https://www.roblox.com/games/${g.placeId}` }).el), rest] });
    const empty = (text: string) => void swap(rest, emptyState({ title: "No badges to show", text }));

    async function load(universeId: number): Promise<void> {
      if (mine.signal.aborted) return;
      void swap(rest, skeleton("text", { count: 6, height: 48 }));
      let all: Badge[] | null;
      try { all = await gameBadges(mine, universeId); }
      catch (e) { if (!mine.signal.aborted) void swap(rest, failed("Couldn't load the badge list.", e, () => void load(universeId))); return; }
      if (mine.signal.aborted) return;
      if (!all) return empty("This game has too many badges to count.");
      if (!all.length) return empty("Roblox lists no badges for this game.");
      const now = withTotals(g, all), only = onlyObtainable(now, mode), own = new Set(g.owned), badges = [...new Map(all.map((b) => [b.id, b])).values()];
      head.textContent = says(now); // counted from the same list as the rows below
      const state = (b: Badge & { owned: boolean; awardedAt?: string }): string => b.owned ? `Earned ${date(b.awardedAt)}`.trim()
        : only && !isObtainable(b) ? `Not earned, not counted: ${b.enabled ? "too few have it" : "switched off"}` : b.enabled ? "Not earned" : "Not earned, switched off";
      const sorted = (dates: ReadonlyMap<number, string>) => sortBadges(badges.map((b) => { const awardedAt = dates.get(b.id); return { ...b, owned: own.has(b.id), ...(awardedAt ? { awardedAt } : {}) }; }));
      const dates = earned(mine, uid, badges.filter((b) => own.has(b.id)).map((b) => b.id)).catch(() => new Map<number, string>());
      const first = await Promise.race([dates, sleep(mine, DATES_WAIT).then(() => null, () => null)]);
      if (mine.signal.aborted) return;
      const rows = list({ label: "Badges", items: sorted(first ?? new Map()), key: (b) => String(b.id), rowHeight: BADGE, gap: 8, minWidth: 320, scroller: dialog.body, signal: mine.signal, row: (b) => {
        const pct = b.rate * 100, row = h("div", { class: b.owned ? "c-badge" : "c-badge c-miss" }, picture(thumb(mine, "badges/icons", b.id, "150x150")),
          h("div", { class: "c-words" }, h("b", null, b.name), " ", h("span", null, `${share(pct)} win it · ${rarityLabel(pct)}`), " ", h("span", null, state(b))));
        tooltip(row, b.desc || b.name);
        return row;
      } });
      void swap(rest, rows.el);
      if (!first) void dates.then((d) => { if (d.size && !mine.signal.aborted) rows.items(sorted(d)); });
    }
    if (g.universeId === null) empty("Roblox gave no game for this place, so its badges can't be listed."); else void load(g.universeId);
  }

  void loadScan(uid).catch(() => null).then((data) => {
    if (life.signal.aborted) return;
    if (data) result((last = { data, missed: false })); else void read();
  });
}
