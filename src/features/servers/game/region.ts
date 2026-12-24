// The region line of every server card and the bar above the list. It asks Roblox the question the Play button starts with, and never starts a game.
import { h, watchSettings, type Ctx } from "../../../core";
import { many } from "../../../core/format";
import { read, sleep } from "../../../core/net";
import { button, oops } from "../../../ui";
import { badge, fill, swap } from "../../../ui/flow.shared";
import { toast } from "../../../ui/toast.shared";
import { isFull, pickClosest, type Srv } from "./model.shared";
import { AutoRegion, describeAnswer, joinProbeBody, lasts, pickRegionBatch, REGION_BATCH_CAP, REGION_BATCH_PAUSE_MS, REGION_KEY, RegionBook, type AskResult, type RegionAnswer } from "./region.model";
import { REGION_JOIN_URL } from "./regionRule";
import { goTo, type ServerStore } from "./store.shared";

export type RegionPart = { readonly bar: HTMLElement; cell(s: Srv): HTMLElement; shown(list: readonly Srv[]): void; end(): void };
type Cell = { id: string; el: HTMLElement; ask: ReturnType<typeof button> | null; /** The answer that is drawn. */ answer: RegionAnswer | null };

/** Automatic lookups wait this long after a lost answer: mostly over by then, and 12 tries last some minutes. */
const LOST_MS = 20_000;
const STOPPED = "ROXTRA stopped its automatic lookups: three in a row brought no region. Show region still works.";

// For the whole page load: switching the setting off and on starts none of these over.
let book: RegionBook | null = null, budget: AutoRegion | null = null, pausedUntil = 0, nextAuto = 0;
const paused = () => pausedUntil > Date.now();
const apart = (ms: number) => { nextAuto = Math.max(nextAuto, Date.now() + ms); };
const openBook = () => new RegionBook({
  load: () => JSON.parse(sessionStorage.getItem(REGION_KEY) ?? "{}") as Record<string, unknown>,
  save: (all) => sessionStorage.setItem(REGION_KEY, JSON.stringify(all)),
});

function answerLine(a: RegionAnswer): HTMLElement {
  const l = describeAnswer(a), place = l.view?.place, text = place ? `${place.cc} ${l.text}` : l.text;
  const more = place ? ". Approximate: the big city nearest to the server's address." : l.view ? ". ROXTRA's list of cities doesn't have this server's address." : "";
  return h("div", { class: "rx-rg-val small", title: text + more, style: { display: "flex", alignItems: "center", gap: "8px", height: "32px" } },
    h("span", { style: { minWidth: "0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, place ? h("b", null, place.cc) : null, place ? ` ${l.text}` : l.text),
    l.kind === "region" && l.queue ? badge(`Queue ${l.queue}`) : null);
}

export function regionPart(page: Ctx, store: ServerStore): RegionPart {
  const known = book ??= openBook(), auto = budget ??= new AutoRegion();
  const life = new AbortController(), over = () => life.signal.aborted;
  const cells = new Map<string, Cell>(), asking = new Set<string>();
  /** On screen, and Roblox has said nothing about them since they came: in the order they came. A no is not asked for again until the card has left and come back. */
  const waiting = new Set<string>();
  let rows = new Map<string, Srv>(), note = "", bad = false;
  let run: AbortController | null = null, limited = false, untold = false; // limited: a 429 ended the run, not the user. untold: the lookups stopped during a run
  let lookup: AbortController | null = null, turn: (() => void) | null = null, beat: (() => void) | null = null, wasPaused = false;

  // ── the bar ──
  const all = button({ label: "Show regions", size: "s", disabled: true, onPress: () => void runAll() });
  const closest = button({ label: "Join closest", size: "s", onPress: (e) => void joinClosest(e) });
  const stop = button({ label: "Stop", kind: "quiet", size: "s", onPress() { stop.set({ label: "Stopping…", busy: true }); run?.abort(); } });
  all.el.id = "rx-rg-all"; closest.el.id = "rx-closest"; stop.el.id = "rx-rg-stop";
  all.el.title = `Asks Roblox where up to ${REGION_BATCH_CAP} of the servers shown here are, one at a time. No game is started.`;
  closest.el.title = "Picks the lowest ping among the open servers loaded here. ROXTRA can't see your location, and a low ping usually means a server is near.";
  stop.el.style.visibility = "hidden"; // keeps its room: nothing moves when a run starts
  const msg = h("div", { class: "muted small rx-rgmsg", role: "status", style: { flexGrow: "1", width: "0", overflowWrap: "anywhere" } });
  // Two halves: on a narrow page Stop moves down together with the progress it stops.
  const half = (flex: string, ...kids: HTMLElement[]) => h("div", { style: { display: "flex", alignItems: "center", gap: "8px", flex } }, ...kids);
  const bar = h("div", { id: "rx-region-bar", style: { display: "flex", flexWrap: "wrap", gap: "8px 12px" } }, half("none", all.el, closest.el), half("1 1 260px", msg, stop.el));

  const paint = () => {
    if (over()) return;
    const text = paused() ? `Roblox is limiting requests. Try again in ${many(Math.ceil((pausedUntil - Date.now()) / 1000), "second")}.` : note;
    if (msg.textContent !== text) msg.textContent = text;
    all.set({ disabled: !!run || paused() || !rows.size });
  };
  const say = (text: string, isBad = false) => { note = text; bad = isBad; paint(); };
  const wanted = () => page.get("servers.regionAuto");
  const quiet = () => say(auto.stopped && wanted() ? STOPPED : "");
  const tellStop = () => { if (auto.stopped) { if (run) untold = true; else quiet(); } }; // a run needs the line: it tells at its end

  async function joinClosest(e: MouseEvent): Promise<void> {
    const best = pickClosest(store.all);
    if (!best) { say("No open server with a known ping is loaded. Load more servers and try again."); return; }
    try { await goTo(page, store, best.id, e); } catch (err) { oops(err); }
  }

  // ── the cards ──
  function draw(c: Cell | undefined, put: typeof fill | typeof swap = swap): void {
    if (!c || over()) return;
    const a = known.get(c.id) ?? null;
    if (a) {
      if (c.answer !== a) { c.answer = a; c.ask = null; void put(c.el, answerLine(a)); }
      if (!lasts(a)) wake();
      return;
    }
    const busy = asking.has(c.id), state = { label: busy ? "Asking Roblox…" : "Show region", busy, disabled: paused() };
    if (c.ask) { c.ask.set(state); return; }
    c.answer = null;
    c.ask = button({ ...state, kind: "quiet", size: "s", onPress: () => void press(c.id) });
    c.ask.el.classList.add("rx-rg-btn");
    c.ask.el.style.marginInlineStart = "-12px"; // its words start under the lines above
    c.ask.el.title = "ROXTRA asks Roblox for this server's location. No game is started.";
    void put(c.el, h("div", { style: { display: "flex", height: "32px" } }, c.ask.el));
  }
  const drawAll = () => { for (const c of cells.values()) draw(c); };
  function drop(c: Cell | undefined): void { if (c) { eyes.unobserve(c.el); cells.delete(c.id); waiting.delete(c.id); } }

  /** Once a second, only while something runs out: the pause, or an answer that holds for a minute. */
  function tick(): void {
    for (const c of cells.values()) if (c.answer && !known.has(c.id)) draw(c);
    if (wasPaused && !paused()) { wasPaused = false; drawAll(); }
    paint();
    if (!paused() && ![...cells.values()].some((c) => c.answer && !lasts(c.answer))) { beat?.(); beat = null; }
    lookNext();
  }
  function wake(): void { beat ??= page.every(1000, tick); }
  function hold(seconds: number): void {
    pausedUntil = Math.max(pausedUntil, Date.now() + seconds * 1000);
    wasPaused = true;
    if (run) { limited = true; run.abort(); }
    quiet(); drawAll(); wake();
  }

  // ── asking ──
  /** The one place that sends. null: not sent, or nobody wants the answer any more. `refused`: by a 401 or 403, which is about the account, not the server. */
  async function look(id: string, signal = life.signal): Promise<{ r: AskResult; refused: boolean } | null> {
    if (over() || paused() || asking.has(id) || known.has(id)) return null;
    let refused = false;
    asking.add(id); draw(cells.get(id));
    const r = await known.ask(id, async () => {
      try { return await read({ signal }, REGION_JOIN_URL, { body: joinProbeBody(store.placeId, id), fresh: true, retry: false, parse: (v) => v }); }
      catch (e) { refused = [401, 403].includes((e as { status?: number }).status ?? 0); throw e; }
    });
    asking.delete(id);
    if (r.ok || refused) waiting.delete(id);
    if (over()) return null;
    const dropped = signal.aborted && !r.ok;
    if (r.ok) { if (bad) quiet(); }
    else if (!dropped) { if (r.reason === "rate-limit") hold(r.retryAfter); else say(r.text, true); }
    draw(cells.get(id));
    return dropped ? null : { r, refused };
  }
  async function press(id: string): Promise<void> {
    const got = await look(id);
    if (got && !got.r.ok) toast({ text: got.r.text, kind: "bad" });
    lookNext();
  }

  /** Shown, not full, no answer yet, not on its way: looked at again right before each request. */
  const open = (id: string) => { const s = rows.get(id); return !!s && !isFull(s) && !known.has(id) && !asking.has(id); };

  async function runAll(): Promise<void> {
    if (over() || run || paused()) return;
    const list = [...rows.values()], ids = pickRegionBatch(list.filter((s) => !asking.has(s.id)), known);
    if (!ids.length) { say(list.every(isFull) ? "Every server shown here is full." : "Every open server shown here has its answer already."); return; }
    const mine = run = new AbortController(), ended = () => mine.signal.aborted;
    let asked = 0, at = 0, failed = false;
    limited = false;
    turn?.(); turn = null; // the run comes first: the automatic one is planned anew after it
    stop.el.style.visibility = ""; stop.set({ busy: false, label: "Stop" });
    while (at < ids.length) {
      const id = ids[at++]!;
      say(`Asking about server ${at} of ${ids.length}…`);
      if (asked) await sleep(mine, REGION_BATCH_PAUSE_MS).catch(() => { /* stopped */ });
      if (over()) return;
      if (ended()) break;
      if (!open(id)) continue;
      const got = await look(id);
      if (over()) return;
      if (got) asked++;
      if (got && !got.r.ok) { failed = true; break; }
    }
    run = null; apart(REGION_BATCH_PAUSE_MS);
    if (limited) quiet();
    else if (!failed) say(ended() && asked < ids.length ? `Stopped after ${asked} of ${many(ids.length, "server")}.` : `Asked about ${many(asked, "server")}.`);
    if (untold && !limited && wanted()) say(`${note} ${STOPPED}`, bad);
    untold = false;
    paint();
    if ((bar.getRootNode() as Document | ShadowRoot).activeElement === stop.el) all.el.focus({ preventScroll: true });
    stop.el.style.visibility = "hidden";
    lookNext();
  }

  /** The next automatic lookup, if one may go now. Called whenever that may have changed. */
  function lookNext(): void {
    if (over() || run || lookup || turn || paused() || !auto.left || !wanted()) return;
    const id = [...waiting].find(open);
    if (!id) return;
    const wait = nextAuto - Date.now();
    if (wait > 0) { turn = page.after(wait, () => { turn = null; lookNext(); }); return; } // who is next is decided then
    if (auto.take()) void lookFor(id);
  }
  async function lookFor(id: string): Promise<void> {
    const mine = lookup = new AbortController();
    waiting.delete(id); waiting.add(id); // to the end: after a lost answer the others go first
    const got = await look(id, AbortSignal.any([life.signal, mine.signal]));
    lookup = null;
    if (over()) return;
    apart(REGION_BATCH_PAUSE_MS);
    if (got) {
      const { r, refused } = got;
      if (r.ok) auto.record(r.answer, id);
      else if (refused) auto.record({ hasScript: false });
      else if (r.reason === "failed") apart(LOST_MS);
      tellStop();
    }
    lookNext();
  }

  // Half of the line is in the window. `ctx.near` would count what is just below it too.
  const eyes = new IntersectionObserver((seen) => {
    for (const e of seen) {
      const id = (e.target as HTMLElement).dataset["rid"]!;
      if (cells.get(id)?.el !== e.target) continue; // a card on its way out
      if (e.intersectionRatio < 0.5) waiting.delete(id);
      else if (!known.has(id)) waiting.add(id);
    }
    lookNext();
  }, { threshold: 0.5 });
  const unwatch = watchSettings((changed) => {
    if (!changed("servers.regionAuto")) return;
    if (!wanted()) { lookup?.abort(); turn?.(); turn = null; }
    tellStop();
    lookNext();
  });

  const regionOf = (id: string) => { const a = known.get(id), l = a && describeAnswer(a); return l?.view?.known ? l.text : ""; };
  store.region = regionOf;
  function end(): void {
    if (over()) return;
    life.abort(); run?.abort(); turn?.(); beat?.();
    eyes.disconnect(); unwatch();
    if (store.region === regionOf) store.region = null;
  }
  page.undo(end);
  if (paused()) { wasPaused = true; wake(); }
  quiet();

  return {
    bar, end,
    cell(s) {
      drop(cells.get(s.id));
      const c: Cell = { id: s.id, el: h("div", { class: "rx-region", "data-rid": s.id, style: { flex: "none", position: "relative", height: "32px", minWidth: "0" } }), ask: null, answer: null };
      cells.set(s.id, c); draw(c, fill);
      if (!over()) eyes.observe(c.el);
      return c.el;
    },
    shown(list) {
      if (over()) return;
      rows = new Map(list.map((s) => [s.id, s]));
      for (const c of [...cells.values()]) if (!rows.has(c.id)) drop(c);
      paint(); lookNext();
    },
  };
}
