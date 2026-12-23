// Which features run on this page, and their whole life: start at the right moment, stop when the setting goes off or the page changes.
import { again, AGAIN, back, passes } from "./again";
import { loading, each, find, h, layout, near, place, report, settled } from "./dom";
import { wait } from "./loader";
import type { Page, PageName } from "./pages";
import { isOn } from "./on";
export { isOn };
import type { Row, Start, Ctx } from "./types";
import type { Message } from "./messages";
import { setting, watchSettings } from "./settings/store";

/** The UI kit puts its exit animation here; without it elements just go. */
export const motion: { leave: ((el: HTMLElement) => Promise<unknown>) | null } = { leave: null };

const inbox = new Map<string, { m: Message<unknown, unknown>; run(data: unknown): unknown }>(); // worker messages somebody listens to
type Live = Ctx & { stop(gentle: boolean): Promise<void> };
type Run = {
  key: string | null; // "*", or the page it runs for; null: should not run
  turn: number; // counts starts and stops, so late work of an older start is dropped
  ctx: Live | null;
  go: ((hit: Element | null) => Promise<boolean>) | null;
  undo: (() => void)[]; // the trigger's listeners
  slot: { box: HTMLElement; out: () => void } | null;
  busy: Promise<void>; // the last stop, while things animate away
  lost: number; // failed starts on this page
};
type Host = { rowsFor(page: PageName, later?: boolean): Promise<readonly Row[]>; bring(file: string, needs: readonly string[]): Promise<() => Record<string, unknown>>; page(): Page };

/** A listener on the document that comes before Roblox's. */
export const doc = <K extends keyof DocumentEventMap>(type: K, run: (e: DocumentEventMap[K]) => void) => {
  document.addEventListener(type, run, { capture: true, passive: true });
  return () => document.removeEventListener(type, run, { capture: true });
};

export function createRuntime(host: Host) {
  const rows = new Map<string, Row>(), runs = new Map<string, Run>();
  /** Learn a list. A feature of several pages is in each page's list, with that page only. True: there was something new. */
  const know = (list: readonly Row[]): boolean => {
    let fresh = false;
    for (const r of list) {
      const had = rows.get(r[0]);
      if (had && (had[2] === "*" || had[2].includes(r[2][0] as PageName))) continue;
      fresh = true;
      rows.set(r[0], had ? [r[0], r[1], [...had[2], ...r[2]] as PageName[], r[3], r[4], r[5]] : r);
      if (!had) runs.set(r[0], { key: null, turn: 0, ctx: null, go: null, undo: [], slot: null, busy: Promise.resolve(), lost: 0 });
    }
    return fresh;
  };
  const urls = new Map<string, Set<(u: URL) => void>>();
  let page = host.page(), href = location.href;

  // ── start work in slices of 8 ms, so ten features starting together never freeze the page ──
  const queue: (() => void)[] = [];
  const pump = () => {
    const end = performance.now() + 8;
    while (queue.length && performance.now() < end) queue.shift()!();
    if (queue.length) setTimeout(pump);
  };
  const soon = (run: () => void) => { if (queue.push(run) === 1) setTimeout(pump); };

  const shown = (run: () => void): (() => void) => {
    if (!document.hidden) { run(); return () => {}; }
    const off = doc("visibilitychange", () => { if (!document.hidden) { off(); run(); } });
    return off;
  };
  const parsed = (run: () => void): (() => void) => {
    if (!loading()) { run(); return () => {}; }
    return doc("DOMContentLoaded", run);
  };

  /** Call `go` once, at the feature's moment. */
  function arm(when: Row[3], undo: (() => void)[], go: (hit: Element | null) => void): void {
    if (when === "now") return go(null);
    if (when === "dom") { undo.push(parsed(() => go(null))); return; }
    if (when === "idle") {
      undo.push(parsed(() => undo.push(shown(() => {
        const id = requestIdleCallback(() => go(null), { timeout: 1500 });
        undo.push(() => cancelIdleCallback(id));
      }))));
      return;
    }
    if ("message" in when) return; // see wake()
    if ("hover" in when) {
      const over = (e: Event) => { const hit = (e.composedPath() as Element[]).find((x) => x.matches?.(when.hover)); if (hit) go(hit); }; // the path: also into our own open roots
      undo.push(doc("pointerover", over), doc("focusin", over));
      return;
    }
    const sel = "near" in when ? when.near : when.appears, stop = new AbortController();
    // find: also a match that comes by an attribute set later. each: any match will do, the first can be hidden, or replaced before anybody scrolls to it
    undo.push(() => stop.abort(), shown(() => void find(sel, 2 ** 31 - 1, stop.signal).then((hit) => {
      if (hit && !stop.signal.aborted) undo.push(each(sel, (el) => "near" in when ? near(el, () => go(el)) : void go(el)));
    })));
  }

  function begin(row: Row, r: Run, turn: number): void {
    const [name, , , when, needs, slot] = row, alive = () => r.turn === turn;
    /** Start from the top again: twice by itself, then whenever the user comes back to the tab. */
    const failed = (e: unknown) => {
      const ms = AGAIN[r.lost], was = r.ctx, more = alive() && passes(e);
      if (!more || !ms || (e as Error).name !== "ApiError") report(name, e); // Roblox not answering is news only once we stop asking
      if (!more) return;
      const go = () => shown(() => { if (!alive() || r.ctx !== was) return; const { key } = r; end(r, false); r.key = key; begin(row, r, ++r.turn); }); // another hover may have started it meanwhile
      if (ms) { r.lost++; void wait(ms).then(go); } else back(go);
    };
    if (slot) {
      const box = h("div", { "data-rx-slot": name, style: { minHeight: slot.height + "px" } });
      r.slot = { box, out: place(box, slot) };
    }
    let started: Promise<boolean> | null = null, hit: Element | null = null;
    const hover = typeof when === "object" && "hover" in when;
    const launch = async (): Promise<boolean> => {
      const open = await host.bring(name, needs);
      if (!alive()) return false;
      // running its files for the first time and the start itself are the slice's work. After an awaited promise all of them would run in one go, behind the slice
      return new Promise((done) => soon(async () => {
        if (!alive()) return done(false);
        for (const off of r.undo.splice(0)) off();
        const ctx = r.ctx = makeCtx(name, page, hit, r.slot?.box ?? null, urls);
        try { await (open()["start"] as Start)(ctx); } catch (e) { failed(e); }
        if (r.ctx === ctx && r.slot && !r.slot.box.childNodes.length && !r.slot.box.shadowRoot) { r.slot.out(); r.slot = null; } // nothing to show after all
        done(true);
      }));
    };
    r.go = (el) => {
      if (!started || hover) hit = el; // the pointer moves on while the file loads: the last one counts
      return started ??= launch().catch((e) => { started = null; failed(e); return false; });
    };
    arm(when, r.undo, r.go);
  }

  function end(r: Run, gentle: boolean): void {
    const { ctx, slot, undo } = r;
    r.key = r.ctx = r.go = r.slot = null; r.undo = []; r.turn++;
    for (const off of undo) off();
    const out = () => slot?.out();
    if (ctx) r.busy = ctx.stop(gentle).then(out); else out();
    if (!gentle) out();
  }

  /** Compare what should run with what runs. */
  function sync(gentle: boolean): void {
    for (const row of rows.values()) {
      const r = runs.get(row[0])!, everywhere = row[2] === "*";
      const here = everywhere ? page.name !== "create" : row[2].includes(page.name);
      const key = here && isOn(row[1]) ? everywhere ? "*" : `${page.name}:${page.id}` : null;
      if (key === r.key) continue;
      if (r.key !== null) end(r, gentle);
      if (key === null) continue;
      r.key = key; r.lost = 0;
      const turn = ++r.turn;
      void r.busy.then(() => { if (r.turn === turn) begin(row, r, turn); });
    }
  }

  let stale: (() => void) | null = null;
  /** Features whose setting has left its default since the last look: they are in a list of their own, so nobody else loads it. */
  const more = async (): Promise<void> => { if (know(await host.rowsFor(page.name, true)) && !stale) sync(true); };
  function moved(): void {
    if (location.href === href) return;
    href = location.href;
    const next = host.page(), same = next.name === page.name && next.id === page.id;
    page = next;
    if (!same) {
      for (const row of rows.values()) { const r = runs.get(row[0])!; if (row[2] !== "*" && r.key !== null) end(r, false); }
      // Roblox changes the address before it draws: wait for the new content, or features would find the old page's elements
      stale?.();
      const list = host.rowsFor(next.name, true), me = stale = settled(600, () => void list.then((l) => { if (stale === me) { stale = null; know(l); sync(false); } }));
    }
    const u = new URL(href);
    for (const set of [...urls.values()]) for (const run of [...set]) run(u);
  }

  return {
    /** Resolves when everything that is on is known, also from the second list. */
    async start(list: readonly Row[]): Promise<void> {
      know(list);
      const p = host.page(); // the address may have changed while the settings were read
      if (p.name === page.name && p.id === page.id) { href = location.href; sync(false); } else moved();
      const late = more();
      watchSettings(() => { if (!stale) sync(true); void more(); });
      navigation.addEventListener("currententrychange", moved); // Firefox has it since 147, see build/manifest.mjs
      await late;
    },
    /** A message from the worker. Nobody listens to it yet: first start the feature that waits for it. */
    async deliver(type: string, data: unknown, sender: chrome.runtime.MessageSender): Promise<{ ok: true; value: unknown } | { ok: false; error: string }> {
      if (sender.id !== chrome.runtime.id || sender.tab) return { ok: false, error: "Not allowed" }; // our pages in tabs, and other scripts, are not the worker
      const row = inbox.has(type) ? null : [...rows.values()].find(({ 3: when }) => typeof when === "object" && "message" in when && when.message === type);
      if (row) await runs.get(row[0])?.go?.(null);
      const h = inbox.get(type), input = h ? h.m.input(data) : null;
      if (!h || input === null) return { ok: false, error: h ? "Not readable" : "Nobody listens here" };
      try { return { ok: true, value: await h.run(input) }; } catch (e) { return { ok: false, error: String((e as Error)?.message ?? e) }; }
    },
    more,
    running: () => [...runs].filter(([, r]) => r.ctx).map(([name]) => name),
  };
}

function makeCtx(name: string, page: Page, hit: Element | null, slot: HTMLElement | null, urls: Map<string, Set<(u: URL) => void>>): Live {
  const stop = new AbortController(), { signal } = stop;
  const undos: (() => void)[] = [], mine = new Set<{ el: HTMLElement; out: () => void }>();
  const alive = () => !signal.aborted;
  /** Remember how to undo something. After the stop it is undone at once. */
  const undo = (run: () => void) => { if (alive()) undos.push(run); else run(); };
  /** Done or called off: let go of it. */
  const drop = (run: () => void) => { const i = undos.indexOf(run); if (i >= 0) undos.splice(i, 1); };
  const safe = <A extends unknown[]>(run: (...a: A) => void) => (...a: A) => { if (alive()) try { run(...a); } catch (e) { report(name, e); } };
  const leave = async (p: { el: HTMLElement; out: () => void }) => {
    if (!mine.delete(p)) return;
    p.el.inert = true; // on its way out: it can't be pressed any more
    if (motion.leave && p.el.isConnected && !document.hidden) await Promise.race([motion.leave(p.el).catch(() => {}), wait(400)]);
    p.out(); p.el.inert = false;
    p.el.hidden &&= p.el.isConnected; // the exit hid it: placed again later, it must show. A slot stays hidden until its own removal
  };
  return {
    name, page, signal, hit, slot,
    get: setting,
    watch(ids, run) { undo(watchSettings((changed) => { if (ids.some(changed)) safe(run)(); })); },
    url(run) {
      const set = urls.get(name) ?? new Set(), go = safe(run);
      urls.set(name, set); set.add(go);
      undo(() => { set.delete(go); });
    },
    on(target: EventTarget, type: string, run: (e: never) => void, o?: AddEventListenerOptions) { if (alive()) target.addEventListener(type, safe(run) as (e: Event) => void, { ...o, signal: o?.signal ? AbortSignal.any([signal, o.signal]) : signal }); },
    after(ms, run) {
      const off = () => { clearTimeout(id); drop(off); }, id = setTimeout(() => { drop(off); safe(run)(); }, ms);
      undo(off);
      return off;
    },
    again: (go) => again(stop, name, go),
    every(ms, run) {
      let id = 0, late = false, over = false;
      const next = () => { if (!over) id = window.setTimeout(tick, ms); };
      const tick = () => { if (document.hidden) { late = true; return; } safe(run)(); next(); };
      const back = doc("visibilitychange", () => { if (late && !document.hidden) { late = false; tick(); } });
      const off = () => { over = true; clearTimeout(id); back(); };
      next(); undo(off);
      return off;
    },
    frame(read, write) { layout(read, write, alive); },
    find: (sel: string, ms = 2 ** 31 - 1) => find(sel, ms, signal) as Promise<never>,
    each(sel: string, run: (el: never) => void | (() => void), o?: { attrs?: readonly string[] }) { if (alive()) undo(each(sel, run as never, o?.attrs)); },
    near(el, run) {
      const off = near(el, () => { drop(stop); safe(run)(); }), stop = () => { off(); drop(stop); };
      if (alive()) undos.push(stop); else off();
      return stop;
    },
    receive(m, run) {
      if (!alive()) return;
      const h = { m: m as Message<never, never>, run: run as (data: unknown) => unknown };
      inbox.set(m.name, h);
      undo(() => { if (inbox.get(m.name) === h) inbox.delete(m.name); });
    },
    style(css) {
      const el = h("style", { "data-rx": name });
      const set = (text: string) => { if (el.textContent !== text) el.textContent = text; };
      set(css);
      if (alive()) (document.head ?? document.documentElement).append(el);
      undo(() => el.remove());
      return set;
    },
    place(el, at) {
      if (!alive()) return async () => {};
      const p = { el: el as HTMLElement, out: place(el, at) };
      mine.add(p);
      return () => leave(p);
    },
    undo,
    async stop(gentle) {
      if (gentle) await Promise.all([...mine, ...(slot ? [{ el: slot, out: () => {} }] : [])].map((p) => { mine.add(p); return leave(p); }));
      stop.abort();
      for (const p of mine) p.out();
      mine.clear();
      for (const run of undos.splice(0).reverse()) try { run(); } catch (e) { report(name, e); }
    },
  } as Live;
}
