// Copy outfit, the asking part. Only reads. Each step that fails is told apart from "no": see lines.ts.
import type { Ctx } from "../../../core";
import { passes } from "../../../core/again";
import { ApiError, read } from "../../../core/net";
import { thumb } from "../../../core/lookups";
import { readAvatar, readOutfitLook, type Look } from "../../avatar/public";
import type { CopyTarget } from "../public";
import { people } from "../people.shared";
import { obj, text } from "../parse.shared";
import { attachBundles, buildLines, bundleCandidates, emotesOf, lineKey, parseBundle, parsePrices, type BundleInfo, type Line, type TargetItem } from "./lines";

export type Wanted = { title: string; look: Look; items: TargetItem[]; picture: Promise<string | null> };
const itemsOf = (look: Look): TargetItem[] => look.assets.map((a) => ({ id: a.id, name: a.name, typeId: a.assetType.id }));
/** The look to copy. Rejects when any part of it can't be read. */
export async function wanted(ctx: Ctx, t: CopyTarget, me: number | null): Promise<Wanted> {
  const maxAge = t.uid === me ? 0 : 60_000; // your own may be another one since
  if (t.outfit) return read(ctx, `https://avatar.roblox.com/v3/outfits/${t.outfit}/details`, { maxAge, parse: (raw) => {
    const look = readOutfitLook(raw);
    return { title: text(obj(raw)?.["name"], 60) || "Saved outfit", look, items: itemsOf(look), picture: thumb(ctx, "users/outfits", t.outfit as number, "420x420") };
  } });
  const [worn, who] = await Promise.all([
    read(ctx, `https://avatar.roblox.com/v2/avatar/users/${t.uid}/avatar`, { maxAge, parse: (raw) => { const look = readAvatar(raw); return { look, items: [...itemsOf(look), ...emotesOf(raw)] }; } }),
    people(ctx, [t.uid]).then((m) => m.get(t.uid)?.displayName, () => undefined),
  ]);
  return { ...worn, title: who ? `What ${who} wears now` : "What they wear now", picture: thumb(ctx, "users/avatar", t.uid, "420x420") };
}

const prices = async (ctx: Ctx, kind: Line["kind"], ids: readonly number[]) => {
  const parts = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, i * 100 + 100));
  const maps = await Promise.all(parts.map((p) => read(ctx, "https://catalog.roblox.com/v1/catalog/items/details", { body: { items: p.map((id) => ({ itemType: kind, id })) }, fresh: true, parse: (r) => parsePrices(r, kind) })));
  return new Map(maps.flatMap((m) => [...m]));
};

/** "The specified Asset does not exist!": nobody owns it. Any other refusal says nothing. */
const gone = (e: unknown): boolean => e instanceof ApiError && e.status === 400 && obj((obj(e.body)?.["errors"] as unknown[] | undefined)?.[0])?.["code"] === 7;
/** "Invalid assetId", "not found": no bundle is known for this part. */
const refused = (e: unknown): boolean => e instanceof ApiError && (e.status === 400 || e.status === 404);
/** Prices first, so there is something to look at; then what you own and which bundles bring the missing parts. `show` gets each stage. Gives back the error when an
 *  answer got lost: called again with the same `had`, it asks only for what is missing. */
export async function lines(ctx: Ctx, items: readonly TargetItem[], viewer: number | null, show: (l: Line[], checking: boolean) => void, had = new Map<string, unknown>()): Promise<unknown> {
  let lost: unknown;
  const once = async <T>(key: string, go: () => Promise<T>): Promise<T | null> => { try { if (!had.has(key)) had.set(key, await go()); return had.get(key) as T; } catch (e) { if (!lost || passes(e)) lost = e; return null; } };
  const owns = async (kind: Line["kind"], of: readonly number[]) => new Map(viewer ? await Promise.all(of.map(async (id): Promise<[number, boolean | null]> => [id, await once(lineKey(kind, id), () =>
    read(ctx, `https://inventory.roblox.com/v1/users/${viewer}/items/${kind}/${id}/is-owned`, { private: true, fresh: true, parse: (v) => { if (typeof v !== "boolean") throw new Error("Not yes or no"); return v; } })
      .catch((e: unknown) => { if (gone(e)) return false; throw e; }))])) : []);
  const ids = [...new Set(items.map((i) => i.id))], own = owns("Asset", ids);
  const cost = await once("prices", () => prices(ctx, "Asset", ids));
  show(buildLines(items, cost, new Map()), !!viewer);
  const all = buildLines(items, cost, await own);
  if (!viewer) return lost;
  const parts = bundleCandidates(all), asks = (id: number) => `bundle with ${id}`, found: Omit<BundleInfo, "row" | "owned">[] = [], seen = new Set<number>();
  let n = 0;
  for (const id of parts) {
    if (seen.has(id)) continue; // one bundle often brings several of them
    if (!had.has(asks(id)) && n++ >= 8) { lost = new ApiError(0, "More bundles to ask about"); continue; } // with the next asking
    const b = await once(asks(id), () => read(ctx, `https://catalog.roblox.com/v1/assets/${id}/bundles?limit=10`, { maxAge: 600_000, parse: parseBundle }).catch((e: unknown) => { if (refused(e)) return null; throw e; }));
    for (const a of b?.assetIds ?? []) seen.add(a);
    if (b && !found.some((f) => f.id === b.id)) found.push(b);
  }
  const nums = found.map((f) => f.id), [rows, mine] = await Promise.all([once(`prices of ${nums}`, () => prices(ctx, "Bundle", nums)), owns("Bundle", nums)]);
  // A part whose bundle is not known yet: that bundle can bring anything, also a hat, a shirt or an emote. What is bought alone now would be paid for again with it.
  const blind = parts.filter((id) => !seen.has(id) && !had.has(asks(id)));
  const waits = (l: Line): boolean => !l.owned && (blind.includes(l.id) || !!blind.length && l.price !== null);
  show(attachBundles(all.map((l) => waits(l) ? { ...l, status: "unknown", price: null } : l), found.map((f) => ({ ...f, row: rows && rows.get(f.id), owned: mine.get(f.id) ?? null }))), false);
  return lost;
}
/** null: can't be read, so nothing is bought. */
export const balance = (ctx: Ctx, viewer: number): Promise<number | null> =>
  read(ctx, `https://economy.roblox.com/v1/users/${viewer}/currency`, { private: true, fresh: true, parse: (v) => { const n = obj(v)?.["robux"]; return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null; } }).catch(() => null);
/** What the signed-in account wears this second. */
export const wearing = (ctx: Ctx): Promise<Look> => read(ctx, "https://avatar.roblox.com/v2/avatar/avatar", { private: true, fresh: true, parse: readAvatar });
