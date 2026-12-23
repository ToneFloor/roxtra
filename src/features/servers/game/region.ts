// Where servers are: a line on every card, "Show regions", "Join closest", and quiet lookups as cards come on screen. Loads only while the
// setting is on. Each lookup is one request, one at a time, and Roblox's answer is read and dropped: it holds a join ticket.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-210.js (region line and queue place ~9819-9860, the lookup ~8190).
import { h, watchSettings, type Ctx } from "../../../core";
import { many } from "../../../core/format";
import { read, sleep } from "../../../core/net";
import { button, oops } from "../../../ui";
import { badge, fill, swap } from "../../../ui/flow.shared";
import { toast } from "../../../ui/toast.shared";
import { isFull, pickClosest, type Srv } from "./model.shared";
import { AutoRegion, describeAnswer, joinProbeBody, lasts, pickRegionBatch, REGION_BATCH_CAP, REGION_BATCH_PAUSE_MS, REGION_KEY, REGION_MOMENT, RegionBook, type AskResult } from "./region.model";
import { REGION_JOIN_URL } from "./regionRule";
import { goTo, type ServerStore } from "./store.shared";

export type RegionPart = { readonly bar: HTMLElement; cell(s: Srv): HTMLElement; /** The cards on the page: what "Show regions" asks about. */ shown(list: readonly Srv[]): void; /** It is taken out: nothing is asked any more. */ end(): void };
const TIP = "Asks Roblox where this server is. It does not start the game.";

export function regionPart(page: Ctx, store: ServerStore): RegionPart {
  const over = new AbortController(), ctx: Ctx = { ...page, signal: AbortSignal.any([page.signal, over.signal]) };
  const book = new RegionBook({
    load: () => { try { const v: unknown = JSON.parse(sessionStorage.getItem(REGION_KEY) ?? "{}"); return v && typeof v === "object" ? v as Record<string, unknown> : {}; } catch { return {}; } },
    save: (all) => sessionStorage.setItem(REGION_KEY, JSON.stringify(all)),
  });
  const cells = new Map<string, { el: HTMLElement; was: string }>(), asking = new Set<string>(), auto = new AutoRegion();
  let until = 0, note = "", rows: readonly Srv[] = [], run: AbortController | null = null, queue: string[] = [], pumping = false;
  const onScreen = new Set<string>();
  const wait = () => Math.max(0, Math.ceil((until - Date.now()) / 1000));
  store.region = (id) => { const a = book.get(id), d = a && describeAnswer(a); return d?.kind === "region" && d.view?.known ? d.text : ""; };
  ctx.signal.addEventListener("abort", () => { store.region = null; eyes.disconnect(); unwatch(); });

  // ── one card ──
  function draw(id: string): void {
    const c = cells.get(id);
    if (!c) return;
    const a = book.get(id), key = a ? "answer" : asking.has(id) ? "asking" : wait() ? "wait" : "ask";
    if (key === c.was) return;
    const first = !c.was; c.was = key;
    let next: HTMLElement;
    if (a) {
      const d = describeAnswer(a);
      next = h("span", { class: "rx-rg-val", title: d.kind === "region" ? "Roughly: the nearest big city of the server's address" : d.text, style: { display: "inline-flex", gap: "8px", alignItems: "center", maxWidth: "100%" } },
        h("span", { style: { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, d.view?.place ? `${d.view.place.cc.toUpperCase()} · ${d.text}` : d.text), d.kind === "region" && d.queue > 0 ? badge(`Queue ${d.queue}`) : null);
    } else {
      const b = button({ label: key === "asking" ? "Asking Roblox…" : "Show region", kind: "quiet", size: "s", disabled: key !== "ask", onPress() { note = ""; void ask(id).then((r) => { if (r && !r.ok && !ctx.signal.aborted) toast({ text: line.textContent, kind: "bad" }); }); } }); // that line may be far above this card
      b.el.classList.add("rx-rg-btn"); b.el.title = TIP; b.el.style.marginLeft = "-12px";
      next = b.el;
    }
    if (first) fill(c.el, next); else void swap(c.el, next, { from: "fade" });
  }
  const drawAll = () => { for (const [id, c] of cells) if (c.el.isConnected || !c.was) draw(id); else cells.delete(id); };

  /** null: nothing was sent. */
  async function ask(id: string): Promise<AskResult | null> {
    if (book.has(id) || asking.has(id) || wait()) return null;
    asking.add(id); draw(id); bars();
    // fresh: the answer holds a join ticket, so no cache may keep it
    const r = await book.ask(id, () => read(ctx, REGION_JOIN_URL, { body: joinProbeBody(store.placeId, id), fresh: true, retry: false, parse: (v) => v }));
    asking.delete(id);
    if (ctx.signal.aborted) return r;
    if (!r.ok) { if (r.reason === "rate-limit") cool(r.retryAfter); else note = r.text; } else if (!lasts(r.answer)) ctx.after(REGION_MOMENT + 1000, () => draw(id)); // then it may be asked again
    draw(id); bars();
    return r;
  }
  function cool(seconds: number): void {
    until = Date.now() + Math.max(1, seconds) * 1000; drawAll();
    const stop = ctx.every(1000, () => { if (!wait()) { stop(); drawAll(); void pump(); } bars(); });
    ctx.signal.addEventListener("abort", stop);
  }

  // ── cards that come on screen, slowly, and never more than a few ──
  async function pump(): Promise<void> {
    if (pumping) return;
    pumping = true;
    try {
      while (queue.length && !ctx.signal.aborted && ctx.get("servers.regionAuto") && auto.left > 0 && !wait() && !run) {
        const id = queue.shift()!, s = rows.find((x) => x.id === id);
        if (!cells.get(id)?.el.isConnected || !s || isFull(s) || book.has(id) || asking.has(id)) continue; // gone, full or known: no request
        auto.take();
        const r = await ask(id);
        if (!r?.ok) { if (onScreen.has(id)) queue.unshift(id); break; }
        auto.record(r.answer);
        if (auto.stopped) { note = "Roblox is not sharing server regions right now, so automatic lookups stopped. Show region still works on each card."; bars(); break; }
        await sleep(ctx, REGION_BATCH_PAUSE_MS);
      }
    } catch { /* the page is gone */ } finally { pumping = false; }
  }

  // really on screen: ctx.near also counts the row below it, and every lookup is a request about the account. Scrolled past before its turn: not asked
  const eyes = new IntersectionObserver((list) => {
    for (const { isIntersecting, target } of list) { const id = (target as HTMLElement).dataset["rid"]!; queue = queue.filter((x) => x !== id); if (isIntersecting) onScreen.add(id); else onScreen.delete(id); if (book.has(id)) eyes.unobserve(target); else if (isIntersecting) queue.push(id); }
    void pump();
  });

  // ── the buttons above the list ──
  async function batch(): Promise<void> {
    if (run) return;
    const ids = pickRegionBatch(rows, book);
    if (!ids.length) { note = "Nothing to ask: every shown server is full or already answered"; return bars(); }
    const me = run = new AbortController(), stopped = AbortSignal.any([me.signal, ctx.signal]);
    let done = 0, failed = false;
    for (const [i, id] of ids.entries()) {
      note = `Asking Roblox, ${i + 1} of ${ids.length}…`; bars();
      const said = note, r = await ask(id);
      failed = !!r && !r.ok;
      if (failed) break;
      note = said; if (r) done++; // null: answered by now, or Roblox wants a pause
      if (i + 1 < ids.length) await sleep({ signal: stopped }, REGION_BATCH_PAUSE_MS).catch(() => {});
      if (stopped.aborted) break;
    }
    run = null; stop.set({ label: "Stop", busy: false });
    if (ctx.signal.aborted) return;
    note = me.signal.aborted ? `Stopped after ${done} of ${ids.length}` : wait() ? "" : failed ? note : `Done: ${many(done, "server")} asked`;
    bars(); void pump();
  }
  const all = button({ label: "Show regions", size: "s", onPress: () => void batch() }), stop = button({ label: "Stop", size: "s", onPress() { run?.abort(); stop.set({ label: "Stopping…", busy: true }); } });
  const closest = button({ label: "Join closest", size: "s", onPress(e) {
    const s = pickClosest(store.all);
    if (s) goTo(ctx, store, s.id, e).catch(oops); else { note = "No loaded server has a ping yet. Load more servers first."; bars(); }
  } });
  all.el.id = "rx-rg-all"; stop.el.id = "rx-rg-stop"; closest.el.id = "rx-closest";
  all.el.title = `Asks about up to ${REGION_BATCH_CAP} shown servers, one at a time, with a pause. ${TIP}`;
  closest.el.title = "Joins the open server with the lowest ping. ROXTRA does not know where you are, so ping is the best sign there is.";
  const line = h("span", { class: "muted small rx-rgmsg", role: "status" });
  const bar = h("div", { id: "rx-region-bar", style: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" } }, all.el, stop.el, closest.el, line);
  function bars(): void {
    all.set({ disabled: !!run || wait() > 0 || !rows.length }); stop.el.hidden = !run;
    const text = wait() ? `Roblox is limiting requests. Try again in ${many(wait(), "second")}.` : note;
    if (line.textContent !== text) line.textContent = text;
  }
  bars();
  const unwatch = watchSettings((changed) => { if (changed("servers.regionAuto")) void pump(); });

  return {
    bar,
    cell(s) {
      const el = h("div", { class: "rx-region", "data-rid": s.id, style: { minHeight: "32px", fontSize: "13px", display: "grid", gridTemplateColumns: "minmax(0,1fr)", alignItems: "center" } }); // never wider than its card
      cells.set(s.id, { el, was: "" }); draw(s.id);
      if (!book.has(s.id)) eyes.observe(el);
      return el;
    },
    shown(list) { rows = list; queue = queue.filter((id) => list.some((s) => s.id === id)); bars(); },
    end: () => over.abort(),
  };
}
