// What the editor is working on: a look and its background, with undo. No page, no requests.
import { diffLooks } from "../../look/diff";
import { COLOR_KEYS, SCALE_KEYS, type Look, type Meta, type WAsset } from "../../look/types";
import type { Part } from "../steps";

/** `bg` null: no background. undefined: Roblox did not say, so it is never written. */
export type Doc = { readonly look: Look; readonly bg: WAsset | null | undefined };
export const MAX_STEPS = 100, BACKGROUND_TYPE = 92;

const metaKey = (m?: Meta) => JSON.stringify(Object.entries(m ?? {}).filter(([k, v]) => k !== "version" && v !== undefined && v !== null).sort(([a], [b]) => a < b ? -1 : 1));
const near = (a: number, b: number) => Math.abs(a - b) < 0.0005;
/** Which parts differ. Compares what is worn, not how it was written down, so undoing to the saved look is "nothing to save" again. */
export function changedParts(a: Doc, b: Doc): Part[] {
  const x = a.look, y = b.look, out: Part[] = [], ids = new Map(x.assets.map((i) => [i.id, i]));
  if (x.assets.length !== y.assets.length || y.assets.some((i) => { const o = ids.get(i.id); return !o || metaKey(o.meta) !== metaKey(i.meta); })) out.push("UpdateAssets");
  if (x.colors && y.colors ? COLOR_KEYS.some((k) => x.colors![k].toUpperCase() !== y.colors![k].toUpperCase()) : !!y.colors) out.push("UpdateBodyColors");
  if (y.type && x.type !== y.type) out.push("UpdateAvatarType");
  if (x.scales && y.scales ? SCALE_KEYS.some((k) => !near(x.scales![k], y.scales![k])) : !!y.scales) out.push("UpdateScales");
  if (a.bg !== undefined && b.bg !== undefined && (a.bg?.id ?? 0) !== (b.bg?.id ?? 0)) out.push("UpdateBackground");
  return out;
}
export const same = (a: Doc, b: Doc): boolean => changedParts(a, b).length === 0;

/** `mine` was made from `base`. Someone changed the avatar to `now` in the meantime: put my changes on top of that, part by part.
 *  `clash`: things both changed, in words. Then nothing may be sent before the user has said which one counts. */
export function rebase(base: Doc, mine: Doc, now: Doc): { doc: Doc; clash: string[] } {
  const clash: string[] = [], me = new Set(changedParts(base, mine)), other = new Set(changedParts(base, now)), both = (p: Part) => me.has(p) && other.has(p);
  let assets = me.has("UpdateAssets") ? mine.look.assets : now.look.assets;
  if (both("UpdateAssets")) {
    const by = (l: Look) => new Map(l.assets.map((a) => [a.id, a])), b = by(base.look), m = by(mine.look), n = by(now.look), out: WAsset[] = [];
    for (const id of new Set([...m.keys(), ...n.keys()])) {
      const was = b.get(id), a = m.get(id), c = n.get(id), mineMoved = !!a !== !!was || !!a && metaKey(a.meta) !== metaKey(was?.meta), theirs = !!c !== !!was || !!c && metaKey(c.meta) !== metaKey(was?.meta);
      if (mineMoved && theirs && (!!a !== !!c || metaKey(a?.meta) !== metaKey(c?.meta))) clash.push((a ?? c)!.name);
      const keep = mineMoved ? a : c;
      if (keep) out.push(keep);
    }
    // two shirts: each side put one on
    for (const a of out) if (ONE.includes(a.assetType.id) && out.some((o) => o !== a && o.assetType.id === a.assetType.id) && !clash.includes(a.name)) clash.push(a.name);
    assets = out;
  }
  const part = <T>(p: Part, words: string, get: (d: Doc) => T): T => { if (both(p) && JSON.stringify(get(mine)) !== JSON.stringify(get(now))) clash.push(words); return get(me.has(p) ? mine : now); };
  return { clash, doc: { bg: part("UpdateBackground", "Background", (d) => d.bg), look: { assets, colors: part("UpdateBodyColors", "Body colours", (d) => d.look.colors), type: part("UpdateAvatarType", "R6 or R15", (d) => d.look.type), scales: part("UpdateScales", "Body size", (d) => d.look.scales) } } };
}

/** The user said "use mine": where both sides put on a thing of which there is only one, theirs goes. */
export function mineFirst(mine: Doc, merged: Doc): Doc {
  const own = new Set(mine.look.assets.map((a) => a.id)), all = merged.look.assets;
  return { ...merged, look: { ...merged.look, assets: all.filter((a) => own.has(a.id) || !ONE.includes(a.assetType.id) || !all.some((o) => o !== a && own.has(o.id) && o.assetType.id === a.assetType.id)) } };
}

export type Store = ReturnType<typeof makeStore>;
export function makeStore(start: Doc) {
  let doc = start, saved = start, past: Doc[] = [], future: Doc[] = [], held: Doc | null = null;
  const seers = new Set<(d: Doc, why: Why) => void>(), tell = (why: Why) => { for (const f of [...seers]) f(doc, why); };
  type Why = "edit" | "live" | "undo" | "saved";
  let ready = false;
  return {
    /** The avatar has been read. Before that nothing can be changed. */
    get ready() { return ready; },
    /** Start again from what Roblox has. */
    reset(d: Doc) { ready = true; doc = saved = d; past = []; future = []; held = null; tell("saved"); },
    get doc() { return doc; }, get saved() { return saved; },
    get look() { return doc.look; },
    get dirty() { return changedParts(saved, doc); },
    get canUndo() { return past.length > 0; }, get canRedo() { return future.length > 0; },
    on(run: (d: Doc, why: Why) => void, signal?: AbortSignal) { seers.add(run); signal?.addEventListener("abort", () => seers.delete(run), { once: true }); return () => { seers.delete(run); }; },
    /** One step the user can undo. */
    set(next: Doc) { if (!ready) return; const from = held ?? doc; held = null; if (same(from, next) && from.look.assets === next.look.assets) { doc = next; return tell("live"); } past = [...past, from].slice(-MAX_STEPS); future = []; doc = next; tell("edit"); },
    /** While a slider moves: shown, not yet a step. The first set() after it makes one step from before the drag. */
    live(next: Doc) { if (!ready) return; held ??= doc; doc = next; tell("live"); },
    /** The drag was given up. */
    drop() { if (held) { doc = held; held = null; tell("live"); } },
    undo() { if (held) return this.drop(); const d = past.pop(); if (!d) return; future.push(doc); doc = d; tell("undo"); },
    redo() { const d = future.pop(); if (!d) return; past.push(doc); doc = d; tell("undo"); },
    /** This is what Roblox has now. */
    markSaved(d: Doc) { saved = d; tell("saved"); },
    edit(change: Partial<Look>) { this.set({ ...doc, look: { ...doc.look, ...change } }); },
    editLive(change: Partial<Look>) { this.live({ ...doc, look: { ...doc.look, ...change } }); },
  };
}

// ── what stops a save ──
export type Issue = { text: string; ids: number[] };
const ACC = [8, 41, 42, 43, 44, 45, 46, 47], LAY = [64, 65, 66, 67, 68, 69, 70, 71, 72], MAKEUP = [88, 89, 90], ONE = [2, 11, 12, 17, 18, 19, 27, 28, 29, 30, 31, 48, 49, 50, 51, 52, 53, 54, 55, 56, 76, 77, 78, 79, 97];
export const LIMITS = { accessories: 10, layered: 10, makeup: 6 } as const;
const of = (l: Look, types: readonly number[]) => l.assets.filter((a) => types.includes(a.assetType.id));
export const counts = (l: Look): Record<keyof typeof LIMITS, number> => ({ accessories: of(l, ACC).length, layered: of(l, LAY).length, makeup: of(l, MAKEUP).length });
/** `wearable`: the item types Roblox's rules name. */
export function issues(l: Look, wearable?: readonly number[]): Issue[] {
  const out: Issue[] = [], over = (what: string, types: readonly number[], max: number) => { const all = of(l, types); if (all.length > max) out.push({ text: `${all.length} ${what}, and Roblox allows ${max}. Take ${all.length - max} off.`, ids: all.slice(0, all.length - max).map((a) => a.id) }); };
  over("accessories", ACC, LIMITS.accessories); over("pieces of layered clothing", LAY, LIMITS.layered); over("makeup items", MAKEUP, LIMITS.makeup);
  for (const t of ONE) { const all = of(l, [t]); if (all.length > 1) out.push({ text: `Two of the same kind: ${all.map((a) => a.name).join(", ")}. Keep one.`, ids: all.slice(1).map((a) => a.id) }); }
  if (wearable?.length) { const no = l.assets.filter((a) => !wearable.includes(a.assetType.id)); if (no.length) out.push({ text: `${no.map((a) => a.name).join(", ")} can't be worn.`, ids: no.map((a) => a.id) }); }
  return out;
}

/** How many things differ, for "You had 3 unsaved changes". */
export const changeCount = (a: Doc, b: Doc): number => { const d = diffLooks(a.look, b.look); return d.added.length + d.removed.length + d.metaChanged.length + (d.colors.length ? 1 : 0) + (d.scales.length ? 1 : 0) + (d.type ? 1 : 0) + ((a.bg?.id ?? 0) !== (b.bg?.id ?? 0) ? 1 : 0); };
