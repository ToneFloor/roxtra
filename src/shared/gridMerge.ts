// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-97.js (Multiple Accessories equip toggle Ur ~4399-4460: start from the worn list, keep the other accessories, add the clicked one within the accessory / layered totals, a worn one comes off). Only the behaviour; RoGold replaces the editor, Roxtra instead corrects the list Roblox's own editor sends. No RoGold backend, licence or branding.
// Pure planning for content/avatar-main.js (src/content/avatarMain.ts, MAIN world on /my/avatar, avatar.gridMulti). No DOM, no network:
// unit tested in test/unit/gridmerge.test.mjs.
// Roblox's editor sends its WHOLE worn list to set-wearing-assets. Its list is what IT believes ("rv"); after an extra accessory was kept,
// that belief is stale. So the click's intent is read as the difference between Roblox's request and Roblox's own last belief, and applied
// to the server's real list ("truth"):
//   one item added     -> truth + it; same-slot items Roblox dropped stay if they are accessories / layered clothing (the stacking types),
//                         other slots (shirt, pants, body parts, heads) are replaced as Roblox does. Already in truth = the user clicked a worn
//                         item Roblox thought was off: it comes OFF.
//   nothing added      -> truth minus what Roblox dropped (taking something off; meta / layer order from Roblox's request is kept)
//   several added      -> null: outfits, bundles, anything bigger is Roblox's own business, untouched
// Totals: accessories / layered from avatar-rules (sum of per-type maxNumber, as gridwear.gridCaps), else 10 / 10. Over a total Roblox's
// own swap is honoured (still on truth). null = send Roblox's request as it is.
export const GM_EVT = "rx-gm-5c1e83"; // + "-x" (extension -> page: "on" | "refresh"), + "-p" (page -> extension: JSON {t:"worn",ids,div,fix})
/** After a ROXTRA write on /my/avatar: the page-world list fixer (content/avatar-main.js) re-reads what is worn. */
export const gmRefresh = () => document.dispatchEvent(new CustomEvent(GM_EVT + "-x", { detail: "refresh" }));
export const ACC = [8, 41, 42, 43, 44, 45, 46, 47];
export const LAY = [64, 65, 66, 67, 68, 69, 70, 71, 72];
export type Item = { id: number; meta?: { order?: number } & Record<string, unknown> } & Record<string, unknown>;
type RulesLike = { wearableAssetTypes?: { id: number; maxNumber: number }[] } | null | undefined;

export function caps(rules: RulesLike): [number, number] {
  const sum = (ids: number[]) => (rules?.wearableAssetTypes ?? []).filter((t) => ids.includes(t.id)).reduce((n, t) => n + Math.max(0, +t.maxNumber || 0), 0);
  const a = sum(ACC), l = sum(LAY);
  return [a > 0 ? a : 10, l > 0 ? Math.min(l, 10) : 10];
}
/** The asset type of a list entry if it carries one ({assetType:{id}} or {assetTypeId}). */
export const typeIn = (x: unknown): number | undefined => {
  const o = x as { assetType?: { id?: unknown }; assetTypeId?: unknown } | null;
  const t = o?.assetType?.id ?? o?.assetTypeId;
  return typeof t === "number" ? t : undefined;
};

/**
 * truth: the server's worn list; rv: the ids Roblox's editor believed it wore before this request; req: the list it is sending.
 * typeOf: asset type by id (from every list seen). clicked: the asset card the user really clicked just before (0 = none known).
 * Returns the list to send instead, or null to leave Roblox's request alone.
 * The click decides when known (live 2026-12-19: with 7 hats worn Roblox's editor answered a take-off click on one of them with its own
 * 3-hat list, so the request diff alone was misleading): a worn clicked item comes off and NOTHING else of the stacking types does; an
 * unworn one goes on top. Without a click the diff against Roblox's own last list is used, and it may take off at most one accessory.
 */
export function merge(truth: Item[], rv: number[], req: Item[], typeOf: (id: number) => number | undefined, cap: [number, number] = [10, 10], clicked = 0): Item[] | null {
  const rset = new Set(rv), qset = new Set(req.map((x) => x.id)), tset = new Set(truth.map((x) => x.id));
  const added = req.filter((x) => !rset.has(x.id)), removed = new Set(rv.filter((id) => !qset.has(id)));
  const stack = (id: number) => { const t = typeOf(id); return t !== undefined && (ACC.includes(t) || LAY.includes(t)); };
  const keys = req[0] ? Object.keys(req[0]) : ["id"];
  // a truth entry in the request's own shape (Roblox's v2 body), keeping its meta (layer order, adjustments)
  const shape = (t: Item): Item => { const o: Item = { id: t.id }; for (const k of keys) if (k in t) o[k] = t[k]; if (t.meta) o.meta = t.meta; return o; };
  const build = (drop: (id: number) => boolean, add?: Item) => {
    const out = truth.filter((t) => !drop(t.id)).map((t) => req.find((x) => x.id === t.id) ?? shape(t));
    if (add) out.push(add);
    return out;
  };
  const count = (l: Item[], ids: number[]) => l.filter((x) => { const t = typeOf(x.id); return t !== undefined && ids.includes(t); }).length;
  const fits = (l: Item[]) => count(l, ACC) <= cap[0] && count(l, LAY) <= cap[1];
  let a: Item | undefined, off = 0;
  if (clicked && (qset.has(clicked) || rset.has(clicked) || tset.has(clicked))) {
    if (tset.has(clicked)) off = clicked; else a = req.find((x) => x.id === clicked);
    if (!off && !a) return null;
  } else {
    if (added.length > 1) return null;
    if (added.length) { if (tset.has(added[0].id)) off = added[0].id; else a = added[0]; }
  }
  let out: Item[];
  if (off) out = build((id) => id === off);
  else if (a) {
    const item0 = a, layered = LAY.includes(typeOf(a.id) ?? -1), kept = build((id) => id === item0.id || (removed.has(id) && !stack(id)));
    // Roblox numbered the new layer from its stale list (the kept same-type layer gone): put it outermost, as RoGold does (max order + 1)
    const orders = kept.filter((x) => LAY.includes(typeOf(x.id) ?? -1)).map((x) => Number(x.meta?.order) || 0), top = Math.max(0, ...orders);
    const item = layered && a.meta && orders.length && !(Number(a.meta.order) > top) ? { ...a, meta: { ...a.meta, order: top + 1 } } : a;
    out = [...kept, item];
    if (!fits(out)) { out = build((id) => id === item0.id || removed.has(id), a); if (!fits(out)) return null; }
  } else {
    const st = [...removed].filter(stack);
    out = build((id) => removed.has(id) && (!stack(id) || st.length === 1));
  }
  const same = out.length === req.length && out.every((x) => req.includes(x));
  return same ? null : out;
}
