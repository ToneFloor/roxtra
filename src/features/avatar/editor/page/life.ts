// The avatar area's tools want the core's `ctx`. In our own page there is no core that starts features, so here is the part of it they use.
import type { Ctx, SettingId, SettingValue } from "../../../../core";
import { defaultOf, readStored, type Stored } from "../../../../core";
import { valueIn } from "../../../../core/settings/store";
import { again, back } from "../../../../core/again";

let stored: Stored = {};
const changed = new Set<(keys: (id: string) => boolean) => void>();
export const get = <K extends SettingId>(id: K): SettingValue<K> => (id in stored ? valueIn(stored, id) : defaultOf(id)) as never;
/** Before anything is drawn. Later changes in the settings page arrive by themselves. */
export async function loadSettings(): Promise<void> {
  stored = await readStored();
  chrome.storage.onChanged.addListener((c, area) => {
    if (area !== "local" || !c["roxtra.settings"]) return;
    const old = stored;
    stored = (c["roxtra.settings"].newValue ?? {}) as Stored;
    for (const f of [...changed]) f((id) => JSON.stringify(old[id]) !== JSON.stringify(stored[id]));
  });
}

const pageNow = { name: "avatar", url: new URL("https://www.roblox.com/my/avatar") };
export function life(signal: AbortSignal, name = "avatar/editor"): Ctx {
  const undo = (run: () => void) => { if (signal.aborted) run(); else signal.addEventListener("abort", run, { once: true }); };
  const no = (what: string) => (): never => { throw new Error(`${what} is for features on roblox.com`); };
  const after = (ms: number, run: () => void) => { const t = setTimeout(() => { if (!signal.aborted) run(); }, ms), stop = () => clearTimeout(t); undo(stop); return stop; };
  return {
    name, page: pageNow as never, signal, hit: null, slot: null, get, undo, after, again: (go) => again({ signal }, name, go), back(ms, run) { back(() => { run(); return true; }, signal, ms); },
    watch(ids, run) { const f = (is: (id: string) => boolean) => { if (ids.some(is)) run(); }; changed.add(f); undo(() => changed.delete(f)); },
    url() {},
    on: ((t: EventTarget, type: string, run: (e: Event) => void, o?: AddEventListenerOptions) => { t.addEventListener(type, run, { ...o, signal }); }) as Ctx["on"],
    every(ms, run) { const t = setInterval(() => { if (!document.hidden) run(); }, ms), stop = () => clearInterval(t); undo(stop); return stop; },
    frame(read, write) { requestAnimationFrame(() => { if (!signal.aborted) write(read()); }); },
    near(el, run) { const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); run(); } }, { rootMargin: "300px" }); io.observe(el); const stop = () => io.disconnect(); undo(stop); return stop; },
    find: no("find"), each: no("each"), receive: no("receive"), style: no("style"), place: no("place"),
  };
}
/** A shorter life inside `ctx`: one screen, one window. */
export function part(ctx: Ctx): { ctx: Ctx; end(): void } {
  const stop = new AbortController();
  return { ctx: life(AbortSignal.any([ctx.signal, stop.signal]), ctx.name), end: () => stop.abort() };
}
