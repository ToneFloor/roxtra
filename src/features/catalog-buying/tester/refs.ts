// Asset and bundle ids out of pasted text. Pure, and without imports: public.ts hands it to other areas.
export type Ref = { id: number; kind: "asset" | "bundle" };
export const MAX_REFS = 30;
/** Numbers, item, bundle and library links in any language, Creator Store links, `?id=` links and `rbxassetid://`. In order, each once, at most 30. */
export function parseRefs(text: string): Ref[] {
  const out = new Map<string, Ref>();
  for (const t of String(text ?? "").split(/[\s,;]+/)) {
    const bundle = /\/bundles\/(\d+)/i.exec(t);
    const m = /^(\d{1,19})$/.exec(t) ?? bundle ?? /\/(?:catalog|library|store\/asset|marketplace\/asset|creations\/(?:store|catalog))\/(\d+)/i.exec(t) ?? /rbxassetid:\/\/(\d+)/i.exec(t) ?? /[?&](?:id|assetId)=(\d+)/i.exec(t);
    const id = Number(m?.[1]), kind = m && m === bundle ? "bundle" : "asset";
    if (Number.isSafeInteger(id) && id > 0 && out.size < MAX_REFS) out.set(kind + id, { id, kind });
  }
  return [...out.values()];
}
