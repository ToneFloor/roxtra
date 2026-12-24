// The page's ONE observer. It collects what Roblox added or removed and looks once per frame, before the paint: nothing we add flickers,
// and a hidden tab (no frames) costs nothing. It is off while nobody waits.
import type { Place, Where } from "./types";

export type Child = Node | string | number | null | undefined | false | readonly Child[];
export type Props = Record<string, unknown> | null;

/** Make an element. Text is always text, never HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v as EventListener); // onClick
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? "" : v as string);
  }
  for (const kid of (kids as unknown[]).flat(9)) if (kid != null && kid !== false) el.append(kid as Node | string);
  return el;
}

const typed = new Set<HTMLElement & { value?: string }>();
/** A field the user types in. */
export const wrote = (e: Event): void => { for (const el of typed) if (!el.isConnected) typed.delete(el); typed.add(e.composedPath()[0] as HTMLElement); };
/** Is there text that would be lost? Not a search, a tick, a slider or a choice, and not what the kit has saved already (`was`). */
export const writing = (): boolean => [...typed].some((e) => {
  const tag = e.cloneNode() as Element, text = e.value ?? e.textContent; tag.removeAttribute("value"); // React writes the text there: it can hold "search" too
  return e.isConnected && !/search|<sel|type="(check|ra|col)/i.test(tag.outerHTML) && text && text !== e.dataset?.was;
});

type Live = { sel: string; add: (el: Element) => void | (() => void); seen: Map<Element, void | (() => void)>; attrs?: MutationObserver; filter?: string[] };
type Placed = { el: HTMLElement; put: () => void };
const waits = new Map<string, Set<(el: Element) => void>>();
const lives = new Set<Live>();
const placed = new Set<Placed>();
const early = new Set<HTMLElement>(); // put last in a box of which Roblox's page may still bring the rest
export const loading = () => document.readyState === "loading";
const flushed = new Set<() => void>(); // one-shot: the next time Roblox changed something

let observer: MutationObserver | undefined;
let added: Element[] = [], all = false, removed = false, frame = 0, searched = 0, owed: ReturnType<typeof setTimeout> | undefined;

function wake(): void {
  if (observer) return;
  observer = new MutationObserver((records) => {
    for (const r of records) {
      if (all && removed) break; // nothing more to learn: the next look sees everything
      removed ||= r.removedNodes.length > 0;
      if (all) continue;
      for (let list = r.addedNodes, i = 0; i < list.length; i++) if (list[i]!.nodeType === 1) added.push(list[i] as Element);
      if (added.length > 100) { all = true; added = []; } // a whole page at once, or a hidden tab: one full look is cheaper, and nothing is held
    }
    if ((all || removed || added.length) && !frame) frame = requestAnimationFrame(look);
  });
  observer.observe(document, { childList: true, subtree: true });
}
function rest(): void {
  if (waits.size || lives.size || placed.size || flushed.size) return;
  observer?.disconnect(); observer = undefined;
  added = []; all = removed = false;
}

const guard = (run: () => void) => { try { run(); } catch (e) { report("page", e); } };
export const report = (who: string, e: unknown): void => { if ((e as Error | null)?.name !== "AbortError") console.warn(`[ROXTRA] ${who}`, e); };

function meet(l: Live, el: Element): void {
  if (l.seen.has(el)) return;
  l.seen.set(el, undefined);
  guard(() => { l.seen.set(el, l.add(el)); });
  l.attrs?.observe(el, { attributes: true, subtree: true, attributeFilter: l.filter! });
}
const lose = (l: Live, el: Element) => { const undo = l.seen.get(el); l.seen.delete(el); if (undo) guard(undo); };

/** In the part of the page that Roblox draws anew: a chat window or a badge in the top bar is no new page. */
const inPage = (el: Element): boolean => { const main = document.querySelector("#container-main"); return !main || main.contains(el) || el.contains(main); };
function look(): void {
  frame = 0;
  const whole = all, roots: (Element | Document)[] = all ? [document] : added, gone = removed, grew = roots.length, theirs = flushed.size > 0 && roots.some((el) => el === document || inPage(el as Element) && !/^(STYLE|SCRIPT|LINK)$/.test((el as Element).tagName) && ![...placed].some((p) => p.el.contains(el)));
  added = []; all = removed = false;
  /** Of what is new: the parts that match one of these, or hold a match. */
  const holding = (sels: readonly string[]) => { const any = sels.join(); return whole ? roots : (roots as Element[]).filter((r) => r.isConnected && (r.matches(any) || r.querySelector(any))); };
  if (gone) {
    for (const l of lives) for (const el of [...l.seen.keys()]) if (!el.isConnected) lose(l, el);
  }
  if (gone || grew) for (const p of [...placed]) if (!p.el.isConnected) p.put();
  if (grew) {
    // the page brought something behind ours: ours go last again, in the order they were put. Over once the page is whole
    if ([...early].some((el) => !early.has((el.nextElementSibling ?? el) as HTMLElement))) for (const el of early) el.parentElement?.append(el);
    if (!loading()) early.clear();
  }
  if (grew && lives.size) {
    // most of what Roblox adds is of no interest to anybody: ask that once per element, not once per listener
    const some = holding([...lives].map((l) => l.sel));
    for (const l of [...lives]) for (const r of some) {
      if (!r.isConnected) continue;
      if (r !== document && (r as Element).matches(l.sel)) meet(l, r as Element);
      for (const el of r.querySelectorAll(l.sel)) meet(l, el);
    }
  }
  // Some wait for what never comes on this page. Asking the whole page for all of it in every frame would cost as long as the page grows: once it stands,
  // that is done when something new matches, and otherwise four times a second at most (Roblox can set a class or an id later)
  const now = performance.now();
  if (document.readyState !== "complete" || now - searched > 250 || waits.size && holding([...waits.keys()]).length) {
    searched = now;
    for (const [sel, set] of [...waits]) {
      const el = document.querySelector(sel);
      if (el) { waits.delete(sel); for (const done of set) guard(() => done(el)); }
    }
  } else if (waits.size) owed ??= setTimeout(() => { owed = undefined; frame ||= requestAnimationFrame(look); }, 250);
  if (theirs) { const once = [...flushed]; flushed.clear(); for (const run of once) guard(run); } // what Roblox took out, or we put in, is not a new page
  rest();
}

export function find(sel: string, ms: number, signal: AbortSignal): Promise<Element | null> {
  const el = document.querySelector(sel);
  if (el || signal.aborted) return Promise.resolve(signal.aborted ? null : el);
  return new Promise((resolve) => {
    const set = waits.get(sel) ?? new Set();
    waits.set(sel, set);
    const end = (hit: Element | null) => {
      clearTimeout(timer); signal.removeEventListener("abort", stop);
      set.delete(end); if (!set.size && waits.get(sel) === set) waits.delete(sel);
      rest(); resolve(hit);
    };
    const stop = () => end(null);
    const timer = setTimeout(() => end(document.querySelector(sel)), ms); // a hidden tab draws no frames: look once more
    set.add(end); signal.addEventListener("abort", stop); wake();
  });
}

export function each(sel: string, add: Live["add"], filter?: readonly string[]): () => void {
  const l: Live = { sel, add, seen: new Map() };
  if (filter) {
    l.filter = filter as string[];
    l.attrs = new MutationObserver((records) => {
      for (const el of [...l.seen.keys()]) if (records.some((r) => el.contains(r.target))) { lose(l, el); if (el.isConnected && el.matches(sel)) meet(l, el); }
    });
  }
  const here = document.querySelectorAll(sel); // throws for a bad selector, before it can spoil the shared question in look()
  lives.add(l); wake();
  for (const el of here) meet(l, el);
  return () => { lives.delete(l); l.attrs?.disconnect(); for (const el of [...l.seen.keys()]) lose(l, el); rest(); };
}

const SPOT = { before: "beforebegin", after: "afterend", first: "afterbegin", last: "beforeend" } as const satisfies Record<Where, InsertPosition>;
/** Keeps `el` at its place until the result is called. */
export function place(el: HTMLElement, { at, where = "after" }: Place): () => void {
  let puts = 0, last = 0;
  const p: Placed = { el, put: () => {
    const a = typeof at === "string" ? document.querySelector(at) : typeof at === "function" ? at() : at;
    if (!a?.isConnected) return;
    if (Date.now() - last > 2000) puts = 0;
    if (puts++ > 10) return; // Roblox throws it out again and again: stop fighting
    last = Date.now();
    a.insertAdjacentElement(SPOT[where], el);
  } };
  p.put();
  placed.add(p); wake();
  if (where === "last" && loading()) early.add(el);
  return () => { placed.delete(p); early.delete(el); el.remove(); rest(); };
}

/** The next frame in which Roblox, not we, added something, or after `ms`. */
export function settled(ms: number, run: () => void): () => void {
  let done = false;
  const go = () => { if (done) return; done = true; clearTimeout(timer); flushed.delete(go); run(); };
  const timer = setTimeout(go, ms);
  flushed.add(go); wake();
  return () => { done = true; clearTimeout(timer); flushed.delete(go); rest(); };
}

// ── near the screen: one IntersectionObserver ──
const nears = new Map<Element, Set<() => void>>();
let io: IntersectionObserver | undefined;
export function near(el: Element, run: () => void): () => void {
  io ??= new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) if (isIntersecting) { const set = nears.get(target); off(target); set?.forEach(guard); }
  }, { rootMargin: "300px", scrollMargin: "300px" }); // the second: also inside a box that scrolls by itself, like the sidebar of a community page
  const off = (x: Element) => { nears.delete(x); io!.unobserve(x); };
  const set = nears.get(el) ?? new Set();
  nears.set(el, set); set.add(run); io.observe(el);
  return () => { set.delete(run); if (!set.size && nears.get(el) === set) off(el); };
}

// ── read first, then write: one frame for everybody ──
let reads: (() => () => void)[] = [];
export function layout<T>(read: () => T, write: (v: T) => void, alive: () => boolean): void {
  if (!reads.length) requestAnimationFrame(() => {
    const batch = reads; reads = [];
    const writes = batch.map((r) => { let w: (() => void) | undefined; guard(() => { w = r(); }); return w; });
    for (const w of writes) if (w) guard(w);
  });
  reads.push(() => { if (!alive()) return () => {}; const v = read(); return () => { if (alive()) write(v); }; });
}
