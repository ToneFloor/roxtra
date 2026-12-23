// What Roblox says about items of which a saved avatar has only the number: name and type.
import { patient } from "../page/wire";
import type { Known } from "./pack";

const json = async (r: Response): Promise<Record<string, unknown>> => r.ok ? await r.json().catch(() => ({})) as Record<string, unknown> : {}, num = (v: unknown) => typeof v === "number" && v > 0 ? v : 0, text = (v: unknown) => typeof v === "string" ? v : "";
const LANES = 6;
export async function askNames(ids: number[]): Promise<Map<number, Known>> {
  const out = new Map<number, Known>();
  for (let i = 0; i < ids.length; i += 100) {
    const a = await json(await patient("https://catalog.roblox.com/v1/catalog/items/details", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: ids.slice(i, i + 100).map((id) => ({ itemType: "Asset", id })) }) }));
    for (const x of Array.isArray(a["data"]) ? a["data"] as Record<string, unknown>[] : []) if (num(x["id"]) && num(x["assetType"])) out.set(num(x["id"]), { name: text(x["name"]), type: num(x["assetType"]) });
  }
  const rest = ids.filter((id) => !out.has(id)); // not in the catalog: Roblox's own and old things. A few at a time
  await Promise.all(Array.from({ length: LANES }, async () => { for (let id; (id = rest.shift());) {
    const a = await json(await patient(`https://economy.roblox.com/v2/assets/${id}/details`)); if (num(a["AssetTypeId"])) { out.set(id, { name: text(a["Name"]), type: num(a["AssetTypeId"]) }); continue; }
    const b = await json(await patient(`https://assetdelivery.roblox.com/v2/asset?id=${id}`)); if (num(b["assetTypeId"])) out.set(id, { name: "", type: num(b["assetTypeId"]) });
  } }));
  return out;
}
