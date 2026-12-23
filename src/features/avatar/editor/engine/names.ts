// What Roblox says about items of which a saved avatar has only the number: name and type.
import { ApiError } from "../../../../core/netcore";
import { isObj } from "../../look/types";
import { patient } from "../page/wire";
import type { Known } from "./pack";

const LANES = 6, num = (v: unknown) => typeof v === "number" && v > 0 ? v : 0, text = (v: unknown) => typeof v === "string" ? v : "";
/** What an address says. null: clearly nothing. undefined: no answer, or none that can be read. */
async function asked(url: string, init?: RequestInit): Promise<Record<string, unknown> | null | undefined> {
  const r = await patient(url, init), a: unknown = await r.json().catch(() => null), s = r.status;
  if (s === 400 || s === 404) return null;
  if (!init && (s === 403 || s === 409) && isObj(a) && Array.isArray(a["errors"]) && a["errors"].length) return null; // about this one item, with a reason: moderated. Without one it may be a wall or a limit
  return r.ok && isObj(a) ? a : undefined;
}
/** What is missing in the map nobody at Roblox knows: every address said so clearly. Rejects when one didn't, or the item would leave the avatar, and the next Save would take it off at Roblox. */
export async function askNames(ids: number[]): Promise<Map<number, Known>> {
  const out = new Map<number, Known>(), unsure = new Set<number>();
  for (let i = 0; i < ids.length; i += 100) {
    const some = ids.slice(i, i + 100), a = await asked("https://catalog.roblox.com/v1/catalog/items/details", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ items: some.map((id) => ({ itemType: "Asset", id })) }) }), list = a === null ? [] : a?.["data"];
    if (!Array.isArray(list)) for (const id of some) unsure.add(id); else for (const x of list as unknown[]) if (isObj(x) && num(x["id"]) && num(x["assetType"])) out.set(num(x["id"]), { name: text(x["name"]), type: num(x["assetType"]) });
  }
  const rest = ids.filter((id) => !out.has(id)); // not in the catalog: Roblox's own and old things. A few at a time
  await Promise.all(Array.from({ length: LANES }, async () => { for (let id; (id = rest.shift());) {
    const a = await asked(`https://economy.roblox.com/v2/assets/${id}/details`); if (a && num(a["AssetTypeId"])) { out.set(id, { name: text(a["Name"]), type: num(a["AssetTypeId"]) }); continue; }
    const b = await asked(`https://assetdelivery.roblox.com/v2/asset?id=${id}`); if (b && num(b["assetTypeId"])) { out.set(id, { name: "", type: num(b["assetTypeId"]) }); continue; }
    if (a !== null || b !== null || unsure.has(id)) { rest.length = 0; throw new ApiError(0, "Roblox didn't answer for some of the items, so this avatar wasn't opened."); }
  } }));
  return out;
}
