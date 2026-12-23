// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant.
// Copy outfit, the thinking part: what each item of a look is to you, what it adds up to, and exactly what would be bought.
import { robux } from "../../../core/format";
import type { Look, WAsset } from "../../avatar/public";
import { classify, type PriceInfo } from "../../avatar/public";
import type { BuyLine } from "../../catalog-buying/public";
import { id, obj, rows, text } from "../parse.shared";

export type Group = "Accessories" | "Clothing" | "Head & face" | "Body" | "Animations" | "Emotes" | "Bundles" | "Other";
const TYPES: Partial<Record<Group, readonly number[]>> = {
  Accessories: [8, 41, 42, 43, 44, 45, 46, 47, 57, 58], Clothing: [2, 11, 12, 64, 65, 66, 67, 68, 69, 70, 71, 72], "Head & face": [17, 18, 76, 77, 78, 79],
  Body: [27, 28, 29, 30, 31], Animations: [48, 49, 50, 51, 52, 53, 54, 55, 56], Emotes: [61],
};
export const GROUPS: readonly Group[] = ["Accessories", "Clothing", "Head & face", "Body", "Animations", "Emotes", "Bundles", "Other"];
export const groupOf = (type: number): Group => GROUPS.find((g) => TYPES[g]?.includes(type)) ?? "Other";
/** Sold only inside a bundle. The same slots keep your own part when you don't own theirs: an avatar without a torso or a walk is broken. */
export const BUNDLE_TYPES: ReadonlySet<number> = new Set([17, 27, 28, 29, 30, 31, 48, 49, 50, 51, 52, 53, 54, 55, 56, 76, 77, 78, 79]);

export type Status = "owned" | "free" | "onsale" | "limited" | "offsale" | "unavailable" | "inbundle" | "unknown";
export type Line = {
  key: string; kind: "Asset" | "Bundle"; id: number; name: string; typeId: number; group: Group; status: Status;
  /** Shop price, or the cheapest resale of a Limited. null: none, or not known. */
  price: number | null;
  /** null: not known. Never bought, never shown as owned. */
  owned: boolean | null;
  /** The bundle line that brings this part. */
  via?: string;
  /** A bundle: how many parts of the look it brings. */
  covers?: number;
  /** An earlier payment for it has no clear end. */
  locked?: boolean;
  /** The id a Limited is resold under. The gate files a resale by it, not by `key`. */
  item?: string;
};
/** A catalog row, with that id. */
type Row = PriceInfo & { item?: string };
export const lineKey = (kind: Line["kind"], n: number): string => `${kind}:${n}`;
const pos = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

/** `row` undefined: the catalog does not have it. A Limited's price is only ever a resale price, never the shop's old one. */
export function statusOf(row: PriceInfo | null | undefined, owned: boolean | null): { status: Status; price: number | null } {
  const c = classify(row), resale = pos(row?.lowestResalePrice) ? row.lowestResalePrice : null;
  const price = c.kind === "limited" ? resale : c.price;
  return owned === true ? { status: "owned", price } : { status: c.kind === "unknown" ? "unavailable" : c.kind, price };
}

export type TargetItem = { id: number; name: string; typeId: number };
/** One line per item. `prices` null: the catalog could not be read, which is not the same as "not sold". */
export function buildLines(items: readonly TargetItem[], prices: ReadonlyMap<number, Row> | null, owned: ReadonlyMap<number, boolean | null>): Line[] {
  return items.filter((i, n) => items.findIndex((x) => x.id === i.id) === n).map((i) => {
    const has = owned.get(i.id) ?? null, row = prices?.get(i.id);
    const s = prices || has === true ? statusOf(row, has) : { status: "unknown" as const, price: null };
    return { key: lineKey("Asset", i.id), kind: "Asset", id: i.id, name: row?.name || i.name, typeId: i.typeId, group: groupOf(i.typeId), owned: has, ...s, ...(s.status === "limited" && row?.item ? { item: row.item } : {}) };
  });
}

export type BundleInfo = { id: number; name: string; row: PriceInfo | null; owned: boolean | null; assetIds: number[] };
/** Adds a line for each bundle that brings missing parts, and points the parts at it. A bundle you can't buy brings nothing; one you own comes first, and none of its
 *  parts is paid for again (its own page still sells it). */
export function attachBundles(lines: readonly Line[], bundles: readonly BundleInfo[]): Line[] {
  const out = lines.map((l) => ({ ...l }));
  for (const b of [...bundles].sort((x, y) => Number(y.owned === true) - Number(x.owned === true))) {
    const s = statusOf(b.row, b.owned), key = lineKey("Bundle", b.id);
    if (!["owned", "onsale", "free"].includes(s.status) || out.some((l) => l.key === key)) continue;
    const inside = out.filter((l) => l.kind === "Asset" && b.assetIds.includes(l.id) && !l.via && l.status !== "owned"), sold = (l: Line) => l.status === "onsale" || l.status === "free";
    if (!inside.length || (s.status !== "owned" && inside.every(sold))) continue;
    for (const p of inside) { p.status = "inbundle"; p.via = key; }
    out.push({ key, kind: "Bundle", id: b.id, name: b.row?.name || b.name, typeId: 0, group: "Bundles", owned: b.owned, covers: inside.length, ...s });
  }
  return out;
}
/** Missing parts worth asking "which bundle is this from?", at most `max`. */
export const bundleCandidates = (lines: readonly Line[], max = 8): number[] =>
  lines.filter((l) => l.kind === "Asset" && l.owned !== true && BUNDLE_TYPES.has(l.typeId) && (l.status === "offsale" || l.status === "unavailable")).slice(0, max).map((l) => l.id);
/** GET catalog.roblox.com/v1/assets/{id}/bundles: the first real bundle. Someone's saved outfit is not one. */
export function parseBundle(v: unknown): Omit<BundleInfo, "row" | "owned"> | null {
  const b = rows(v).find((x) => x["bundleType"] !== "UserOutfit" && id(x["id"])), n = id(b?.["id"]);
  return b && n ? { id: n, name: text(b["name"], 120) || `Bundle ${n}`, assetIds: rows(b, "items").flatMap((i) => i["type"] === "Asset" ? id(i["id"]) ?? [] : []) } : null;
}
/** Catalog rows by id, for one kind of item. */
export function parsePrices(v: unknown, kind: Line["kind"]): Map<number, Row> {
  const num = (x: unknown) => typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : undefined;
  return new Map(rows(v).flatMap((r): [number, Row][] => {
    const n = id(r["id"]), marks = r["itemRestrictions"];
    if (!n || (r["itemType"] ?? kind) !== kind) return [];
    const p: Row = { id: n, name: text(r["name"], 120), priceStatus: text(r["priceStatus"], 40), itemRestrictions: Array.isArray(marks) ? marks.filter((m): m is string => typeof m === "string") : [] };
    const price = num(r["price"]), resale = num(r["lowestResalePrice"]), item = text(r["collectibleItemId"], 64);
    if (price !== undefined) p.price = price;
    if (resale !== undefined) p.lowestResalePrice = resale;
    if (typeof r["isOffSale"] === "boolean") p.isOffSale = r["isOffSale"];
    if (item) p.item = item;
    return [[n, p]];
  }));
}
/** Emotes come with the v2 avatar only. */
export const emotesOf = (raw: unknown): TargetItem[] => {
  const e = obj(raw)?.["emotes"];
  return (Array.isArray(e) ? e : []).flatMap((x) => { const n = id(obj(x)?.["assetId"]); return n ? [{ id: n, name: text(obj(x)?.["assetName"], 120) || `#${n}`, typeId: 61 }] : []; });
};

export type PlusFn = (price: number) => { plus: number; assumed: boolean } | null;
export type Totals = {
  /** Items of the look, bundles not counted. */
  items: number; owned: number;
  /** In the shop and surely not owned. */
  missing: Line[]; missingRobux: number;
  /** null: Plus changes nothing. */
  plusRobux: number | null; plusAssumed: boolean;
  limiteds: Line[]; cantBuy: Line[]; balance: number | null; after: number | null;
};
const inShop = (l: Line) => l.owned === false && !l.locked && (l.status === "onsale" || l.status === "free") && l.price !== null;
export function totals(lines: readonly Line[], balance: number | null, plusOf: PlusFn | null = null): Totals {
  const items = lines.filter((l) => l.kind === "Asset"), missing = lines.filter(inShop), missingRobux = missing.reduce((s, l) => s + (l.price ?? 0), 0);
  let plus = 0, any = false, plusAssumed = false;
  for (const { price } of missing) {
    const q = price ? plusOf?.(price) : null, less = !!q && q.plus < (price ?? 0);
    plus += less ? q.plus : price ?? 0;
    any ||= less; plusAssumed ||= less && q.assumed;
  }
  return {
    items: items.length, owned: items.filter((l) => l.status === "owned").length, missing, missingRobux, plusRobux: any ? plus : null, plusAssumed,
    limiteds: lines.filter((l) => l.status === "limited" && l.owned !== true),
    cantBuy: lines.filter((l) => l.owned !== true && (l.status === "offsale" || l.status === "unavailable" || l.status === "unknown")),
    balance, after: balance === null ? null : balance - missingRobux,
  };
}

/** Exactly what would be bought: shop items that are not left out, and the Limiteds whose own box is ticked. Ownership must be known. */
export const buyPlan = (lines: readonly Line[], excluded: ReadonlySet<string>, resale: ReadonlySet<string>): BuyLine[] => lines.flatMap((l): BuyLine[] => {
  const line = { key: l.key, kind: l.kind, id: l.id, name: l.name };
  if (excluded.has(l.key)) return [];
  if (inShop(l)) return [{ ...line, expected: l.price ?? 0, resale: false }];
  return l.status === "limited" && l.kind === "Asset" && l.owned === false && !l.locked && resale.has(l.key) && pos(l.price) ? [{ ...line, expected: l.price, resale: true }] : [];
});
export const planRobux = (plan: readonly Pick<BuyLine, "expected">[]): number => plan.reduce((s, l) => s + l.expected, 0);
export const MAX_ITEMS = 30;
/** Why this purchase needs a second yes. `cap` 0: no limit in Robux. */
export function overCap(plan: readonly Pick<BuyLine, "expected">[], cap: number, max = MAX_ITEMS): string[] {
  const n = planRobux(plan);
  return [plan.length > max && `${plan.length} items is more than ${max}`, cap > 0 && n > cap && `${robux(n)} is more than your limit of ${robux(cap)}`].filter((x) => x !== false);
}

/** The target's look with only what you own. For a body part, head or animation you don't own, your current one stays. */
export function ownedLook(target: Look, owned: ReadonlySet<number>, now: Look): { look: Look; left: WAsset[]; kept: WAsset[] } {
  const have = target.assets.filter((a) => owned.has(a.id)), left = target.assets.filter((a) => !owned.has(a.id));
  const kept = now.assets.filter(({ assetType: { id: t } }) => BUNDLE_TYPES.has(t) && left.some((a) => a.assetType.id === t) && !have.some((a) => a.assetType.id === t));
  return { look: { ...target, assets: [...have, ...kept] }, left, kept };
}
