// What an item does besides looking good, from the names of the parts in its file.
import type { RNode } from "./files/rbxm.shared";
import type { ItemDetails } from "./parse.shared";

// what you see first, then what you hear, then what it may do
const KINDS: readonly [word: string, ...classes: string[]][] = [
  ["Particles", "ParticleEmitter"], ["Trail", "Trail"], ["Beam", "Beam"], ["Light", "PointLight", "SpotLight", "SurfaceLight"],
  ["Fire", "Fire"], ["Smoke", "Smoke"], ["Sparkles", "Sparkles"], ["Sound", "Sound"], ["Scripts", "LocalScript", "ModuleScript", "Script"],
];
export const SHOP_ONLY = "Marketplace only";
/** With a list of its own, not by calling itself: a file can be 20,000 parts deep. */
export function attributesIn(roots: readonly Pick<RNode, "className" | "children">[]): string[] {
  const names = new Set<string>(), left = [...roots];
  for (let n = left.pop(); n; n = left.pop()) { names.add(n.className); for (const c of n.children) left.push(c); }
  return KINDS.flatMap(([word, ...classes]) => (classes.some((c) => names.has(c)) ? [word] : []));
}
export const shopOnly = (d: Pick<ItemDetails, "saleLocation" | "saleLocationType">): boolean => [d.saleLocationType, d.saleLocation?.saleLocationType].includes("ShopOnly");
