// Item ids out of whatever people paste: plain ids, catalog, library and Creator Store links, "?id=" links, rbxassetid://.
export type Ref = { id: number; kind: "asset" | "bundle" };
export const MAX_REFS = 50;
export function parseRefs(text: string): Ref[] {
  const out = new Map<string, Ref>();
  for (const t of text.split(/[\s,;]+/)) {
    const bundle = /\/bundles\/(\d+)/i.exec(t), one = /^\d{1,19}$/.exec(t)?.[0] ?? /\/(?:catalog|library|store\/asset|marketplace\/asset|creations\/(?:store|catalog))\/(\d+)/i.exec(t)?.[1] ?? /rbxassetid:\/\/(\d+)/i.exec(t)?.[1] ?? /[?&](?:id|assetId)=(\d+)/i.exec(t)?.[1];
    const id = Number(bundle?.[1] ?? one), kind = bundle ? "bundle" : "asset";
    if (Number.isSafeInteger(id) && id > 0 && out.size < MAX_REFS) out.set(kind + id, { id, kind });
  }
  return [...out.values()];
}
