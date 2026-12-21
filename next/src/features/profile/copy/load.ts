// Copy outfit, the asking part. Only reads. Each step that fails is told apart from "no": see lines.ts.
import type { Ctx } from "../../../core";
import { read } from "../../../core/net";
import { thumb } from "../../../core/lookups";
import { readAvatar, readOutfitLook, type Look } from "../../avatar/public.shared";
import type { CopyTarget } from "../copy.shared";
import { people } from "../page.shared";
import { obj, text } from "../parse.shared";
import { attachBundles, buildLines, bundleCandidates, emotesOf, parseBundle, parsePrices, type BundleInfo, type Line, type TargetItem } from "./lines";

export type Wanted = { title: string; look: Look; items: TargetItem[]; picture: Promise<string | null> };
const itemsOf = (look: Look): TargetItem[] => look.assets.map((a) => ({ id: a.id, name: a.name, typeId: a.assetType.id }));
/** The look to copy. Rejects when any part of it can't be read. */
export async function wanted(ctx: Ctx, t: CopyTarget): Promise<Wanted> {
  if (t.outfit) return read(ctx, `https://avatar.roblox.com/v3/outfits/${t.outfit}/details`, { maxAge: 60_000, parse: (raw) => {
    const look = readOutfitLook(raw);
    return { title: text(obj(raw)?.["name"], 60) || "Saved outfit", look, items: itemsOf(look), picture: thumb(ctx, "users/outfits", t.outfit as number, "420x420") };
  } });
  const [worn, who] = await Promise.all([
    read(ctx, `https://avatar.roblox.com/v2/avatar/users/${t.uid}/avatar`, { maxAge: 60_000, parse: (raw) => { const look = readAvatar(raw); return { look, items: [...itemsOf(look), ...emotesOf(raw)] }; } }),
    people(ctx, [t.uid]).then((m) => m.get(t.uid)?.displayName, () => undefined),
  ]);
  return { ...worn, title: who ? `What ${who} wears now` : "What they wear now", picture: thumb(ctx, "users/avatar", t.uid, "420x420") };
}

const prices = async (ctx: Ctx, kind: Line["kind"], ids: readonly number[]) => {
  const parts = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, i * 100 + 100));
  const maps = await Promise.all(parts.map((p) => read(ctx, "https://catalog.roblox.com/v1/catalog/items/details", { body: { items: p.map((id) => ({ itemType: kind, id })) }, maxAge: 60_000, parse: (r) => parsePrices(r, kind) })));
  return new Map(maps.flatMap((m) => [...m]));
};
const owns = (ctx: Ctx, viewer: number, kind: Line["kind"], id: number): Promise<boolean | null> =>
  read(ctx, `https://inventory.roblox.com/v1/users/${viewer}/items/${kind}/${id}/is-owned`, { private: true, fresh: true, parse: (v) => typeof v === "boolean" ? v : null }).catch(() => null);
const ownsAll = async (ctx: Ctx, viewer: number | null, kind: Line["kind"], ids: readonly number[]): Promise<Map<number, boolean | null>> =>
  new Map(viewer ? await Promise.all(ids.map(async (id): Promise<[number, boolean | null]> => [id, await owns(ctx, viewer, kind, id)])) : []);

/** Prices first, so there is something to look at; then what you own and which bundles bring the missing parts. `show` gets each stage. */
export async function lines(ctx: Ctx, items: readonly TargetItem[], viewer: number | null, show: (l: Line[], checking: boolean) => void): Promise<void> {
  const ids = [...new Set(items.map((i) => i.id))], own = ownsAll(ctx, viewer, "Asset", ids);
  const cost = await prices(ctx, "Asset", ids).catch(() => null);
  show(buildLines(items, cost, new Map()), !!viewer);
  const all = buildLines(items, cost, await own);
  if (!viewer) return;
  const found: Omit<BundleInfo, "row" | "owned">[] = [], seen = new Set<number>();
  for (const id of bundleCandidates(all)) {
    if (seen.has(id)) continue; // one bundle often brings several of them
    const b = await read(ctx, `https://catalog.roblox.com/v1/assets/${id}/bundles?limit=10`, { maxAge: 600_000, parse: parseBundle }).catch(() => null);
    for (const a of b?.assetIds ?? []) seen.add(a);
    if (b && !found.some((f) => f.id === b.id)) found.push(b);
  }
  if (!found.length) return show(all, false);
  const nums = found.map((f) => f.id), [rows, mine] = await Promise.all([prices(ctx, "Bundle", nums).catch(() => null), ownsAll(ctx, viewer, "Bundle", nums)]);
  show(attachBundles(all, found.map((f) => ({ ...f, row: rows?.get(f.id) ?? null, owned: mine.get(f.id) ?? null }))), false);
}
/** null: can't be read, so nothing is bought. */
export const balance = (ctx: Ctx, viewer: number): Promise<number | null> =>
  read(ctx, `https://economy.roblox.com/v1/users/${viewer}/currency`, { private: true, fresh: true, parse: (v) => { const n = obj(v)?.["robux"]; return typeof n === "number" && Number.isSafeInteger(n) && n >= 0 ? n : null; } }).catch(() => null);
/** What the signed-in account wears this second. */
export const wearing = (ctx: Ctx): Promise<Look> => read(ctx, "https://avatar.roblox.com/v2/avatar/avatar", { private: true, fresh: true, parse: readAvatar });
