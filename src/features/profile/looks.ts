// Worn items: reading Roblox's answer and sorting them into the categories of Roblox's own editor.
import { id, obj, rows, text } from "./parse.shared";

export type Worn = { id: number; name: string; type: number; typeName: string };
/** Run when a look was put on from this page and Roblox was asked again what is worn. */
export const wornRuns = new Set<() => void>();
/** Throws when Roblox sent something else than an avatar: that is not an empty look. */
export const parseWorn = (v: unknown): Worn[] => rows(v, "assets").flatMap((a) => {
  const n = id(a["id"]), t = obj(a["assetType"]);
  return n ? [{ id: n, name: text(a["name"], 120) || `Item ${n}`, type: id(t?.["id"]) ?? 0, typeName: text(t?.["name"], 40) }] : [];
});

const GROUPS: readonly (readonly [name: string, types: readonly number[]])[] = [
  ["Accessories", [8, 41, 42, 43, 44, 45, 46, 47, 57, 58]],
  ["Clothing", [2, 11, 12, 64, 65, 66, 67, 68, 69, 70, 71, 72]], // layered clothes too, like Roblox's editor
  ["Head & face", [17, 18, 79]],
  ["Body", [27, 28, 29, 30, 31]],
  ["Animations & emotes", [48, 49, 50, 51, 52, 53, 54, 55, 56, 61, 78]],
  ["Gear", [19]],
];
/** Categories in use, in order, with "Other" for types we don't know yet. */
export function byCategory(items: readonly Worn[]): Map<string, Worn[]> {
  const out = new Map<string, Worn[]>(GROUPS.map(([n]) => [n, []]));
  out.set("Other", []);
  for (const i of items) out.get(GROUPS.find(([, t]) => t.includes(i.type))?.[0] ?? "Other")!.push(i);
  for (const [n, list] of out) if (!list.length) out.delete(n);
  return out;
}
