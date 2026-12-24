// The roulette: pick a chart and how far down, spin, open the game's page. Nothing is joined. Spin works after the first page of charts;
// the menu fills while the others come, and what was read stays for this visit.
import { h, type Ctx } from "../../../core";
import { players } from "../../../core/format";
import { thumb } from "../../../core/lookups";
import { read, sleep } from "../../../core/net";
import { button, icon, isStill } from "../../../ui";
import { select } from "../../../ui/float.shared";
import { failed, skeleton, swap } from "../../../ui/flow.shared";
import { iDice } from "../../../ui/icons";
import { openDialog } from "../../../ui/window.shared";
import { likePct, MAX_PAGES, mergeSorts, parseSorts, pick, sortsUrl, topChoices, type RouletteGame, type RouletteSort } from "./model";

const CSS = `.pick{display:flex;gap:8px}.pick>*{flex:1;min-width:0}
.stage{display:grid;place-items:center;min-height:248px;margin-top:16px;text-align:center}
.res{display:grid;justify-items:center;gap:4px}.res>.pic{width:150px;height:150px;margin-bottom:8px;border-radius:var(--rx-r3);background:var(--rx-surface-3);overflow:hidden}.pic>img{display:block;width:100%;height:100%;object-fit:cover}
.res>a{color:var(--rx-text-strong);font-size:16px;font-weight:600;text-decoration:none;overflow-wrap:anywhere}.res>a:hover{text-decoration:underline}
.roll{display:grid;justify-items:center;gap:16px;color:var(--rx-text-strong)}.roll>.k-ic{width:72px;height:72px;stroke-width:1.2;transition:rotate var(--rx-dur-3) var(--rx-ease)}.roll>.k-ic.on{rotate:360deg}.roll>span{height:20px}`;
const SHOW_MS = 800;
type Read = { sid: string; sorts: RouletteSort[]; next: string; page: number; done: boolean };
const kept = new Map<string, Read>(); // by the page's own filters

export function openRoulette(ctx: Ctx, from: HTMLElement): void {
  const key = location.search, got = kept.get(key) ?? { sid: crypto.randomUUID(), sorts: [], next: "", page: 0, done: false };
  kept.set(key, got);
  let chart = got.sorts[0], top = 0, result: RouletteGame | null = null, skip: AbortController | null = null;
  const charts = select<string>({ label: "Chart", hideLabel: true, value: "", choices: [{ value: "", label: "Loading…" }], disabled: true, onChange(v) { chart = got.sorts.find((s) => s.id === v); depth(); reset(); } });
  const depths = select<string>({ label: "How far down the chart", hideLabel: true, value: "", choices: [{ value: "", label: "Top" }], disabled: true, onChange(v) { top = Number(v); reset(); } });
  const stage = h("div", { class: "stage", "aria-live": "polite" });
  const spin = button({ label: "Spin", disabled: true, onPress() { if (skip) skip.abort(); else void roll(); } });
  const go = button({ label: "Open game", kind: "primary", disabled: true, onPress() { if (result) location.assign(`/games/${result.rootPlaceId}`); } });
  spin.el.id = "rx-roul-spin"; go.el.id = "rx-roul-go";
  const d = openDialog({ title: "Roulette", size: "s", from, css: CSS, signal: ctx.signal, body: h("div", { id: "rx-roul" }, h("div", { class: "pick" }, charts.el, depths.el), stage), actions: [spin.el, go.el] }), life = { signal: d.root.signal };

  const dice = () => { const i = icon(iDice, 72), name = h("span", { class: "muted" }); return { el: h("div", { class: "roll" }, i, name), i, name }; };
  const reset = () => { skip?.abort(); result = null; go.set({ disabled: true }); spin.set({ label: "Spin", disabled: !chart }); void swap(stage, dice().el, { from: "fade" }); };
  function depth(): void {
    const list = topChoices(chart?.games.length ?? 0), all = list.at(-1);
    if (!list.includes(top)) top = list[Math.min(1, list.length - 1)] ?? 0; // 25 on a long chart
    depths.set({ choices: list.map((n) => ({ value: String(n), label: n === all && n !== 10 ? `All ${n}` : `Top ${n}` })), value: String(top), disabled: !list.length });
  }
  const unread = (label: string) => charts.set({ choices: [{ value: "", label }] });
  const fill = () => { if (chart) charts.set({ choices: got.sorts.map((s) => ({ value: s.id, label: s.name })), value: chart.id, disabled: false }); };

  function show(g: RouletteGame): void {
    const pic = h("div", { class: "pic" }), like = likePct(g);
    void swap(stage, h("div", { class: "res" }, pic, h("a", { href: `/games/${g.rootPlaceId}`, class: "rx-roul-name" }, g.name),
      h("span", { class: "muted small num" }, [g.playerCount !== undefined ? `${players(g.playerCount)} playing` : "", like !== null ? `${like}% liked` : ""].filter(Boolean).join(" · "))), { from: "fade" });
    void thumb(life, "games/icons", g.universeId).then((src) => { if (src) pic.append(h("img", { src, alt: "" })); }, () => {});
  }
  /** The game is chosen at once. The rest is the show; another press ends it. */
  async function roll(): Promise<void> {
    const g = pick(chart, top, Math.random, result?.universeId), mine = new AbortController();
    if (!g || !chart) return;
    result = null; go.set({ disabled: true });
    if (!isStill()) {
      const { el, i, name } = dice(), names = chart.games.slice(0, top), over = { signal: AbortSignal.any([mine.signal, life.signal]) };
      skip = mine; spin.set({ label: "Skip" });
      void swap(stage, el, { from: "fade" });
      requestAnimationFrame(() => i.classList.add("on"));
      const chartThen = chart, topThen = top;
      try { for (let t = 0; t < SHOW_MS; t += 100) { name.textContent = names[Math.floor(Math.random() * names.length)]!.name; await sleep(over, 100); } } catch { /* skipped, closed, or another chart */ }
      if (skip === mine) skip = null;
      if (life.signal.aborted || chart !== chartThen || top !== topThen) return;
    }
    result = g; show(g); spin.set({ label: "Spin again" }); go.set({ disabled: false });
  }

  async function load(): Promise<void> {
    if (!got.sorts.length) { unread("Loading…"); stage.replaceChildren(skeleton("box", { width: 72, height: 72 })); }
    try {
      while (!got.done) {
        const p = await read(life, sortsUrl(got.sid, key, got.next), { maxAge: 0, parse: (raw) => { const o = raw as { nextSortsPageToken?: unknown } | null; return { sorts: parseSorts(raw), next: typeof o?.nextSortsPageToken === "string" ? o.nextSortsPageToken : "" }; } });
        const first = !got.sorts.length;
        got.sorts = mergeSorts(got.sorts, p.sorts); got.next = p.next; got.done = !p.next || ++got.page >= MAX_PAGES;
        if (first && got.sorts.length) ready(); else fill();
      }
      if (!got.sorts.length) { got.done = false; got.next = ""; got.page = 0; unread("Chart"); stage.replaceChildren(h("span", { class: "muted" }, "Roblox sent no charts to pick from")); }
    } catch (e) {
      if (life.signal.aborted || got.sorts.length) return; // the charts that came are enough
      unread("Chart"); stage.replaceChildren(failed("Couldn't load the charts.", e, () => void load()));
    }
  }
  const ready = () => { chart ??= got.sorts[0]; fill(); depth(); reset(); };
  if (got.sorts.length) ready();
  void load();
}
