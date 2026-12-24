// Item and bundle ids out of pasted text. It imports nothing: other areas and the worker read it through public.ts.
export type Ref = { id: number; kind: "asset" | "bundle" };
/** The most from one paste: a whole outfit with room to spare. Each id can cost a lookup. */
export const MAX_REFS = 50;

/** The first form that fits a word decides. Always the whole number: not the "1" of "1.5" or the "12" of "12abc". */
const FORMS: readonly (readonly [Ref["kind"], RegExp])[] = [
  ["asset", /^(\d{1,19})$/],
  ["bundle", /\/bundles\/(\d+)(?!\w|\.\d)/i],
  ["asset", /\/(?:catalog|library|store\/asset|marketplace\/asset|creations\/store)\/(\d+)(?!\w|\.\d)/i],
  ["asset", /rbxassetid:\/\/(\d+)(?!\w|\.\d)/i],
  ["asset", /[?&](?:asset)?id=(\d+)(?!\w|\.\d)/i],
];
function refOf(word: string): Ref | null {
  for (const [kind, form] of FORMS) {
    const found = form.exec(word);
    if (!found) continue;
    const id = Number(found[1]);
    return Number.isSafeInteger(id) && id > 0 ? { id, kind } : null;
  }
  return null;
}

/** `refs`: the first MAX_REFS different ones. `rest`: those after them. */
export function takeRefs(text: string | null | undefined): { refs: Ref[]; rest: Ref[] } {
  const all = new Map<string, Ref>();
  for (const [word] of `${text ?? ""}`.matchAll(/[^\s,;]+/g)) {
    const ref = refOf(word), key = ref && ref.kind + ref.id;
    if (key && !all.has(key)) all.set(key, ref);
  }
  const list = [...all.values()];
  return { refs: list.slice(0, MAX_REFS), rest: list.slice(MAX_REFS) };
}
export const parseRefs = (text: string | null | undefined): Ref[] => takeRefs(text).refs;
