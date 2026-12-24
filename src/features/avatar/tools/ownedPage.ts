// Roblox's pages of what you own, and your emotes. Strict: rows we can't read are an error, not a shorter list.
import { EMOTE_ASSET_TYPE, type Emote } from "../look/emotes";
import { inventoryUrl } from "../look/owned";
import { isObj, posInt } from "../look/types";
import { read, type Life } from "../net";

export type OwnedPage = { rows: { id: number; name: string }[]; next: string | null };
function parse(raw: unknown): OwnedPage {
  const l = isObj(raw) ? raw["avatarInventoryItems"] : null, next = isObj(raw) ? raw["nextPageToken"] : null;
  if (!Array.isArray(l)) throw new Error("This list couldn't be read");
  return { next: typeof next === "string" && next ? next : null, rows: l.map((x: unknown) => {
    const id = isObj(x) ? posInt(x["itemId"]) : null;
    if (!isObj(x) || !id) throw new Error("This list couldn't be read");
    return { id, name: typeof x["itemName"] === "string" ? x["itemName"] : "" };
  }) };
}
export const ownedPage = (life: Life, typeId: number, token: string | null): Promise<OwnedPage> => read(life, inventoryUrl(typeId, token), { parse, private: true, maxAge: 60_000, retry: false });

export type Emotes = { rows: Emote[]; /** null: that was all. "": not asked yet. */ next: string | null };
export async function moreEmotes(life: Life, e: Emotes): Promise<void> {
  if (e.next === null) return;
  const at = e.next, p = await ownedPage(life, EMOTE_ASSET_TYPE, at || null);
  for (const r of p.rows) if (!e.rows.some((x) => x.assetId === r.id)) e.rows.push({ assetId: r.id, name: r.name || `#${r.id}` });
  e.next = p.next === at ? null : p.next;
}
