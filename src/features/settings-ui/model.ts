// What the settings page knows about settings: nesting, what is active, what is changed. Pure: no page, no chrome. Where each one stands: sections.ts.
import { many, robux } from "../../core/format";
import type { SettingDef } from "../../core/settings/types";

export type Value = boolean | string | number;
export type Values = Readonly<Record<string, Value>>;
/** One setting as the page shows it (f/settings.json, made by words.ts). */
export type Opt = Pick<SettingDef, "id" | "group" | "type" | "default" | "choices" | "min" | "max" | "step" | "parent" | "parentValue" | "requires" | "risk" | "safety" | "needs" | "page"> & {
  readonly title: string;
  readonly short: string;
  readonly does?: string;
  /** It has a clip of its own: clips/<id>.webm. */
  readonly clip?: true;
};
/** What a row needs only after "Details" or a search (f/settings-more.json). */
export type More = { readonly more: string; /** Every word the search looks at, each once. */ readonly words: string };

/** Children right under their parent, with how deep they sit. */
export function order<T extends { id: string; parent?: string }>(opts: readonly T[]): { opt: T; depth: number }[] {
  const ids = new Set(opts.map((o) => o.id)), out: { opt: T; depth: number }[] = [], seen = new Set<string>();
  const walk = (o: T, depth: number) => {
    if (seen.has(o.id)) return;
    seen.add(o.id); out.push({ opt: o, depth });
    for (const k of opts) if (k.parent === o.id) walk(k, depth + 1);
  };
  for (const o of opts) if (!o.parent || !ids.has(o.parent)) walk(o, 0);
  for (const o of opts) walk(o, 0); // a circle of parents would hide its members: still show them
  return out;
}

type Need = Pick<SettingDef, "id" | "default" | "parent" | "parentValue" | "requires">;
export const valueOf = (o: Need, cur: Values): Value => cur[o.id] ?? o.default;
/** The setting that keeps this one off: the outermost parent that is in the way. */
export function blocker<T extends Need>(o: T, cur: Values, map: ReadonlyMap<string, T>): T | undefined {
  const also = o.requires ? map.get(o.requires) : undefined;
  let out = also && !valueOf(also, cur) ? also : undefined, x: T | undefined = o;
  for (let n = 0; x?.parent && n < 8; n++) {
    const p = map.get(x.parent);
    if (p) {
      const v = valueOf(p, cur), want = x.parentValue;
      if (want == null ? v !== true : !([] as string[]).concat(want as string).includes(String(v))) out = p;
    }
    x = p;
  }
  return out;
}
export const isActive = <T extends Need>(o: T, cur: Values, map: ReadonlyMap<string, T>): boolean => !blocker(o, cur, map);
export const isChanged = (o: Need, cur: Values): boolean => cur[o.id] !== undefined && cur[o.id] !== o.default;

/** A slider's number in words. */
export function rangeText(id: string, v: number): string {
  switch (id) {
    case "peek.delay": return `${(v / 1000).toFixed(2)} s`;
    case "trades.fairBand": case "layout.width": return `${v}%`;
    case "profile.copyOutfitCap": return robux(v);
    case "avatar.accessoryCap": return many(v, "item");
    case "notify.quietFrom": case "notify.quietTo": return `${String(v).padStart(2, "0")}:00`;
    default: return String(v);
  }
}
