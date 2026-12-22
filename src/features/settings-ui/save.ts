// What the page shows while saves are on their way. Pure: storage, time and drawing come in from outside.
//  - An older save event must not undo a later click that still waits its turn.
//  - Undo and import carry `expected`: the storage side refuses them when someone changed those settings meanwhile.
import type { Value, Values } from "./model";

export type Patch = Record<string, Value>;
export type SaveDeps = {
  /** Rejects when nothing was saved. `expected`: only save while these are still the stored values. */
  write(patch: Patch, expected?: Patch): Promise<void>;
  /** What is stored now, defaults filled in. */
  read(): Promise<Values>;
  /** Draw these. `ids` changed since the last call. */
  show(values: Values, ids: readonly string[]): void;
};
export type Undo = { readonly undo: Patch; readonly expected: Patch };

export function createSaves(first: Values, d: SaveDeps) {
  let stored = first, now: Values = { ...first };
  const waiting = new Set<Patch>(), offers = new Set<{ o: Undo; gone: () => void }>();

  function draw(next: Values): void {
    const ids = Object.keys({ ...now, ...next }).filter((id) => now[id] !== next[id]);
    if (!ids.length) return;
    now = next;
    // a newer edit, here or in another tab, ends an older Undo: it would throw that edit away
    for (const x of [...offers]) if (Object.entries(x.o.expected).some(([id, v]) => now[id] !== v)) { offers.delete(x); x.gone(); }
    d.show(now, ids);
  }
  const settle = () => draw(Object.assign({}, stored, ...waiting) as Values);
  /** From storage: this tab's own saves and everybody else's. */
  const arrived = (next: Values) => { stored = next; settle(); };
  async function look(): Promise<void> {
    const before = stored, latest = await d.read().catch(() => stored);
    if (stored === before) arrived(latest); else settle(); // an event during the read is newer than the read
  }

  return {
    get values(): Values { return now; },
    get busy(): boolean { return waiting.size > 0; },
    arrived,
    /** Show it at once, save it, and go back to what is stored when that fails. true: it is stored. */
    async commit(patch: Patch, expected?: Patch): Promise<boolean> {
      const preset = now["streamer.preset"];
      const mine: Patch = patch["streamer.preset"] === "off" && preset !== undefined && preset !== "off" ? { ...patch, "streamer.last": preset } : { ...patch };
      // one status at a time
      if (patch["presence.offline"] === true) mine["presence.studio"] = false; else if (patch["presence.studio"] === true) mine["presence.offline"] = false;
      waiting.add(mine);
      settle();
      let ok = true;
      try { await d.write(mine, expected); } catch { ok = false; }
      waiting.delete(mine);
      // the event of our own save may have come already, and someone may have changed it again since
      if (!ok || Object.keys(mine).some((id) => stored[id] !== mine[id])) await look(); else settle();
      return ok;
    },
    /** `gone` when a newer edit made this Undo wrong. Returns a way to take the offer back. */
    offer(o: Undo, gone: () => void): () => void {
      const x = { o, gone };
      offers.add(x);
      return () => { offers.delete(x); };
    },
  };
}
export type Saves = ReturnType<typeof createSaves>;

/** What to save to put `ids` back to their defaults, and how to take that back. null: nothing to do. */
export function resetPlan(ids: readonly string[], cur: Values, defaults: Values): Undo | null {
  const undo: Patch = {}, expected: Patch = {};
  for (const id of ids) { const v = cur[id], d = defaults[id]; if (v !== undefined && d !== undefined && v !== d) { undo[id] = v; expected[id] = d; } }
  return Object.keys(undo).length ? { undo, expected } : null;
}
/** The same for any patch. */
export const undoOf = (patch: Patch, cur: Values): Undo => ({ expected: patch, undo: Object.fromEntries(Object.keys(patch).map((id) => [id, cur[id]!])) });
