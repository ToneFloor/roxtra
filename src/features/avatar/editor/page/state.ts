// What the editor is working on: a look and its background, with undo. No page, no requests.
import { sameExtras } from "../../look/diff";
import { COLOR_KEYS, SCALE_KEYS, type Look, type WAsset } from "../../look/types";
import type { Part } from "../steps";

/** `bg` null: no background. undefined: Roblox did not say, so it is never written. */
export type Doc = { readonly look: Look; readonly bg: WAsset | null | undefined };
export const MAX_STEPS = 100, BACKGROUND_TYPE = 92;

const near = (a: number, b: number) => Math.abs(a - b) < 0.0005;
const sameItem = (a?: WAsset, b?: WAsset) => a && b ? sameExtras(a, b) : a === b;
const byId = (d: Doc) => new Map(d.look.assets.map((a) => [a.id, a]));
/** What `b` has that `a` has not. A part `b` does not know is not in the list. Compares what is worn, not how it was written down, so undoing to the saved look is "nothing to save" again. */
export function changedParts(a: Doc, b: Doc): Part[] {
  const x = a.look, y = b.look, out: Part[] = [], worn = byId(a);
  if (x.assets.length !== y.assets.length || y.assets.some((i) => !sameItem(worn.get(i.id), i))) out.push("UpdateAssets");
  if (x.colors && y.colors ? COLOR_KEYS.some((k) => x.colors![k].toUpperCase() !== y.colors![k].toUpperCase()) : !!y.colors) out.push("UpdateBodyColors");
  if (y.type && x.type !== y.type) out.push("UpdateAvatarType");
  if (x.scales && y.scales ? SCALE_KEYS.some((k) => !near(x.scales![k], y.scales![k])) : !!y.scales) out.push("UpdateScales");
  if (b.bg !== undefined && (a.bg === undefined || (a.bg?.id ?? 0) !== (b.bg?.id ?? 0))) out.push("UpdateBackground"); // not known before, known now: somebody chose it
  return out;
}
export const same = (a: Doc, b: Doc): boolean => changedParts(a, b).length === 0;
/** The same, and what one side does not know the other does not know either. */
export const alike = (a: Doc, b: Doc): boolean => same(a, b) && same(b, a);

/** `mine` was made from `base`. Someone changed the avatar to `now` in the meantime: put my changes on top of that, part by part.
 *  `clash`: things both changed, in words. Then nothing may be sent before the user has said which one counts. */
export function rebase(base: Doc, mine: Doc, now: Doc): { doc: Doc; clash: string[] } {
  const clash: string[] = [], me = new Set(changedParts(base, mine)), other = new Set(changedParts(base, now)), still = new Set(changedParts(mine, now)), both = (p: Part) => me.has(p) && other.has(p) && still.has(p);
  if (base.bg === undefined) other.delete("UpdateBackground"); // told for the first time, not changed by anyone
  let assets = me.has("UpdateAssets") ? mine.look.assets : now.look.assets;
  if (both("UpdateAssets")) {
    const b = byId(base), m = byId(mine), n = byId(now), out: WAsset[] = [];
    for (const id of new Set([...m.keys(), ...n.keys()])) {
      // off on one side: only another layer number on the other is no change, because putting on something else moves the numbers
      const as = (x?: WAsset) => x && !(m.has(id) && n.has(id)) ? { ...x, meta: { ...x.meta, order: 0 } } : x;
      const was = as(b.get(id)), a = as(m.get(id)), c = as(n.get(id)), mineMoved = !sameItem(a, was);
      if (mineMoved && !sameItem(c, was) && !sameItem(a, c)) clash.push((a ?? c)!.name);
      const keep = (mineMoved ? m : n).get(id);
      if (keep) out.push(keep);
    }
    // two shirts: each side put one on
    for (const a of out) if (ONE.includes(a.assetType.id) && out.some((o) => o !== a && spot(o) === spot(a)) && !clash.includes(a.name)) clash.push(a.name);
    assets = out;
  }
  const part = <T>(p: Part, words: string, get: (d: Doc) => T): T => { if (both(p)) clash.push(words); return get(me.has(p) ? mine : now); };
  return { clash, doc: { bg: part("UpdateBackground", "Background", (d) => d.bg), look: { assets, colors: part("UpdateBodyColors", "Body colors", (d) => d.look.colors), type: part("UpdateAvatarType", "R6 or R15", (d) => d.look.type), scales: part("UpdateScales", "Body size", (d) => d.look.scales) } } };
}

/** The user said "use mine": where both sides put on a thing of which there is only one, theirs goes. */
export function mineFirst(mine: Doc, merged: Doc): Doc {
  const own = new Set(mine.look.assets.map((a) => a.id)), all = merged.look.assets;
  return { ...merged, look: { ...merged.look, assets: all.filter((a) => own.has(a.id) || !ONE.includes(a.assetType.id) || !all.some((o) => o !== a && own.has(o.id) && spot(o) === spot(a))) } };
}
/** `d` was made while Roblox had `from`. The same changes on top of `now`; what both changed stays as it is in `d`. */
export const onto = (from: Doc, d: Doc, now: Doc): Doc => mineFirst(d, rebase(from, d, now).doc);
/** A Save of `tried` got no answer. Where Roblox now has just that, it came through: the user's next changes count from there, also "take it off again". */
export function landed(base: Doc, tried: Doc, now: Doc): Doc {
  const off = new Set([...changedParts(tried, now), ...changedParts(now, tried)]), from = (p: Part) => off.has(p) ? base : tried, b = byId(base), t = byId(tried), n = byId(now);
  const assets = [...new Set([...b.keys(), ...t.keys()])].flatMap((id) => (sameItem(t.get(id), n.get(id)) ? t : b).get(id) ?? []);
  return { bg: from("UpdateBackground").bg, look: { assets, colors: from("UpdateBodyColors").look.colors, type: from("UpdateAvatarType").look.type, scales: from("UpdateScales").look.scales } };
}

export type Store = ReturnType<typeof makeStore>;
/** The draft and its undo steps are whole avatars, all made on top of `saved`: what Roblox had when they were made. So `saved` never moves alone. */
export function makeStore(start: Doc) {
  let doc = start, saved = start, past: Doc[] = [], future: Doc[] = [], held: Doc | null = null, unsure: Doc | null = null;
  const seers = new Set<(d: Doc, why: Why) => void>(), tell = (why: Why) => { for (const f of [...seers]) f(doc, why); };
  type Why = "edit" | "live" | "undo" | "saved";
  let ready = false;
  /** Roblox has `now`, of which `from` is known to the draft. The rest came from somewhere else: it goes into the draft and into every undo step, so
   *  neither Save nor Undo takes it away again. */
  const move = (now: Doc, from: Doc) => {
    const d = now.bg === undefined ? { ...now, bg: from.bg } : now;
    if (!alike(from, d)) { const up = (x: Doc) => onto(from, x, d); past = past.map(up); future = future.map(up); doc = up(doc); held &&= up(held); unsure &&= up(unsure); }
    saved = d; tell("saved");
  };
  return {
    /** The avatar has been read. Before that nothing can be changed. */
    get ready() { return ready; },
    /** Start again from what Roblox has. */
    reset(d: Doc) { ready = true; doc = saved = d; past = []; future = []; held = unsure = null; tell("saved"); },
    get doc() { return doc; }, get saved() { return saved; },
    get look() { return doc.look; },
    /** The last Save got no answer, and the draft is something else than what it sent: only another Save can tell. */
    get unsure() { return unsure && !same(unsure, doc) ? unsure : null; },
    get tried() { return unsure; },
    get dirty() { const d = changedParts(saved, doc); return d.length || !unsure ? d : changedParts(unsure, doc); },
    get canUndo() { return past.length > 0; }, get canRedo() { return future.length > 0; },
    on(run: (d: Doc, why: Why) => void, signal?: AbortSignal) { seers.add(run); signal?.addEventListener("abort", () => seers.delete(run), { once: true }); return () => { seers.delete(run); }; },
    /** One step the user can undo. `why` "undo": back to an earlier avatar, so what is still on its way must not come on any more (add.ts). */
    set(next: Doc, why: Why = "edit") { if (!ready) return; const from = held ?? doc; held = null; if (same(from, next) && from.look.assets === next.look.assets) { doc = next; return tell("live"); } past = [...past, from].slice(-MAX_STEPS); future = []; doc = next; tell(why); },
    /** While a slider moves: shown, not yet a step. The first set() after it makes one step from before the drag. */
    live(next: Doc) { if (!ready) return; held ??= doc; doc = next; tell("live"); },
    /** The drag was given up. */
    drop() { if (held) { doc = held; held = null; tell("live"); } },
    undo() { if (held) return this.drop(); const d = past.pop(); if (!d) return; future.push(doc); doc = d; tell("undo"); },
    redo() { const d = future.pop(); if (!d) return; past.push(doc); doc = d; tell("undo"); },
    /** `mine` was saved, and Roblox now has `now`. */
    took(now: Doc, mine: Doc) { unsure = null; move(now, mine); },
    /** What Roblox has was read again. When the user and someone else changed the same thing, nothing moves: the next Save asks. `sent`: this went out and got no answer. */
    follow(now: Doc, sent?: Doc) {
      const from = unsure ? landed(saved, unsure, now) : saved, clash = rebase(from, doc, now).clash.length > 0;
      if (sent) unsure = sent;
      if (!clash) move(now, from);
    },
    edit(change: Partial<Look>) { this.set({ ...doc, look: { ...doc.look, ...change } }); },
    editLive(change: Partial<Look>) { this.live({ ...doc, look: { ...doc.look, ...change } }); },
  };
}

// ── what stops a save ──
export type Issue = { text: string; ids: number[] };
const ACC = [8, 41, 42, 43, 44, 45, 46, 47], LAY = [64, 65, 66, 67, 68, 69, 70, 71, 72], MAKEUP = [88, 89, 90], ONE = [2, 11, 12, 17, 18, 19, 27, 28, 29, 30, 31, 48, 49, 50, 51, 52, 53, 54, 55, 56, 76, 77, 78, 79, 97];
/** A classic head (17) and a dynamic one (79) share one place. */
const spot = (a: WAsset) => a.assetType.id === 17 ? 79 : a.assetType.id;
export const LIMITS = { accessories: 10, layered: 10, makeup: 6 } as const;
const of = (l: Look, types: readonly number[]) => l.assets.filter((a) => types.includes(a.assetType.id));
export const counts = (l: Look): Record<keyof typeof LIMITS, number> => ({ accessories: of(l, ACC).length, layered: of(l, LAY).length, makeup: of(l, MAKEUP).length });
/** `wearable`: the item types Roblox's rules name. */
export function issues(l: Look, wearable?: readonly number[]): Issue[] {
  const out: Issue[] = [], over = (what: string, types: readonly number[], max: number) => { const all = of(l, types); if (all.length > max) out.push({ text: `${all.length} ${what}, and Roblox allows ${max}. Take ${all.length - max} off.`, ids: all.slice(0, all.length - max).map((a) => a.id) }); };
  over("accessories", ACC, LIMITS.accessories); over("pieces of layered clothing", LAY, LIMITS.layered); over("makeup items", MAKEUP, LIMITS.makeup);
  for (const t of ONE) { const all = l.assets.filter((a) => spot(a) === t); if (all.length > 1) out.push({ text: `Two of the same kind: ${all.map((a) => a.name).join(", ")}. Keep one.`, ids: all.slice(1).map((a) => a.id) }); }
  if (wearable?.length) { const no = l.assets.filter((a) => !wearable.includes(a.assetType.id)); if (no.length) out.push({ text: `${no.map((a) => a.name).join(", ")} can't be worn`, ids: no.map((a) => a.id) }); }
  return out;
}

// ── what is on. Apart from wear.ts: the first screen needs this, and the rules for putting on come with the press ──
export const EMOTE = 61, DYNAMIC_HEAD = 79, HEADS: readonly number[] = [17, DYNAMIC_HEAD];
/** Types that share one place on the avatar. Every other type is a place of its own. */
const SHARED: readonly (readonly number[])[] = [HEADS, [70, 71], [48, 49, 50, 51, 52, 53, 54, 55, 56], MAKEUP];
export const placeOf = (t: number): readonly number[] => SHARED.find((p) => p.includes(t)) ?? [], isLayered = (t: number): boolean => LAY.includes(t);
/** What a set puts on: no emotes, and of two for the same spot the later one. A type of 0 is not known, and never in the way. */
export const putsOn = <T>(items: readonly T[], typeOf: (x: T) => number): T[] => items.filter((x, i) => {
  const t = typeOf(x), alone = t > 0 && (!ACC.includes(t) && !isLayered(t) || placeOf(t).length > 0);
  return t !== EMOTE && !(alone && items.slice(i + 1).some((y) => typeOf(y) === t || HEADS.includes(t) && HEADS.includes(typeOf(y))));
});
export const takeOff = (l: Look, ids: readonly number[]): Look => ({ ...l, assets: l.assets.filter((a) => !ids.includes(a.id)) });
export const isOn = (d: Doc, id: number): boolean => d.bg?.id === id || d.look.assets.some((a) => a.id === id);
/** An empty list is never on, or its card would look pressed. */
export const allOn = (d: Doc, ids: readonly number[]): boolean => ids.length > 0 && ids.every((id) => isOn(d, id));

/** How many things differ, for "You had 3 unsaved changes". */
export const changeCount = (a: Doc, b: Doc): number => { const x = byId(a), y = byId(b); return [...new Set([...x.keys(), ...y.keys()])].filter((id) => !sameItem(x.get(id), y.get(id))).length + changedParts(a, b).filter((p) => p !== "UpdateAssets").length; };
