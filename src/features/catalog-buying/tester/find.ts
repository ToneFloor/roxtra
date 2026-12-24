// Names and kinds of the pasted ids.
import { passes } from "../../../core/again";
import { id, item, rows, text } from "../../../core/lookups";
import { read, type Life } from "../../../core/net";
import { outfitLook } from "../../avatar/public";
import type { Ref, TestItem } from "./look";

/** Up to 10 ids the Marketplace does not know are asked one by one: images, decals and old library assets. */
type Left = { alone: number };
async function assets(life: Life, ids: readonly number[], left: Left): Promise<TestItem[]> {
  return Promise.all(ids.map(async (a) => {
    let lost = false;
    const no = (e: unknown) => { lost ||= passes(e); return null; }, r = await item(life, `Asset:${a}`).catch(no), type = id(r?.["assetType"]);
    if (r && type) return { id: a, name: text(r["name"], 100) ?? `Asset ${a}`, assetTypeId: type, on: true };
    const e = left.alone-- > 0 ? await read(life, `https://economy.roblox.com/v2/assets/${a}/details`, { maxAge: 600_000, retry: false, parse: (v) => { const r = v as Record<string, unknown> | null; if (typeof r?.["AssetTypeId"] !== "number") throw new Error("No kind in the answer"); return r; } }).catch(no) : null, kind = id(e?.["AssetTypeId"]) ?? 0;
    return { id: a, name: text(e?.["Name"], 100) ?? `Asset ${a}`, assetTypeId: kind, on: true, ...(!kind && lost ? { lost } : {}) };
  }));
}
/** The parts of a bundle, from its own outfit: that names their kinds. */
async function bundle(life: Life, b: number, left: Left): Promise<TestItem[]> {
  const all = await read(life, `https://catalog.roblox.com/v1/bundles/${b}/details`, { maxAge: 600_000, retry: false, parse: (v) => rows(v, "items") });
  const outfit = id(all.find((i) => i["type"] === "UserOutfit")?.["id"]), look = outfit ? await outfitLook(life, outfit).catch(() => null) : null;
  const parts = look?.look.assets.length ? look.look.assets.map((a) => ({ id: a.id, name: a.name || `Asset ${a.id}`, assetTypeId: a.assetType.id, on: true })) : await assets(life, all.flatMap((i) => (i["type"] === "Asset" ? id(i["id"]) ?? [] : [])), left);
  return parts.map((p) => ({ ...p, from: b }));
}
/** In the order they were pasted. An empty list: that bundle was not found. null: Roblox did not answer. */
export function find(life: Life, refs: readonly Ref[]): Promise<(TestItem[] | null)[]> {
  const left: Left = { alone: 10 };
  return Promise.all(refs.map((r) => (r.kind === "bundle" ? bundle(life, r.id, left).catch((e: unknown) => (passes(e) ? null : [])) : assets(life, [r.id], left))));
}
