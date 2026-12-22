// Which attributes an item's file shows. Pure.
import type { RNode } from "./files/rbxm.shared";
import type { ItemDetails } from "./parse.shared";

const KINDS: readonly (readonly [string, RegExp])[] = [
  ["Particles", /^ParticleEmitter$/], ["Scripts", /^(Local|Module)?Script$/], ["Fire", /^Fire$/], ["Sparkles", /^Sparkles$/], ["Smoke", /^Smoke$/],
  ["Sound", /^Sound$/], ["Light source", /^(Point|Spot|Surface)Light$/], ["Beam", /^Beam$/], ["Trail", /^Trail$/],
];
export function attributesIn(roots: readonly RNode[]): string[] {
  const classes = new Set<string>(), left = [...roots];
  for (let n = left.pop(); n; n = left.pop()) { classes.add(n.className); for (const c of n.children) left.push(c); }
  return KINDS.filter(([, is]) => [...classes].some((c) => is.test(c))).map(([label]) => label);
}
export const shopOnly = (d: Pick<ItemDetails, "saleLocation" | "saleLocationType">): boolean => (d.saleLocationType ?? d.saleLocation?.saleLocationType) === "ShopOnly";
