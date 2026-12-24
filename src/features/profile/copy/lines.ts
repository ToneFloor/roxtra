// Copy outfit, the thinking part: one line per item, the bundles that bring parts nobody sells alone, the sums, what would be bought and what would be worn.
import { robux } from "../../../core/format";
import { classify, type Look, type PriceInfo, type WAsset } from "../../avatar/public";
import type { BuyLine } from "../../catalog-buying/public";
import { id, obj, rows, text } from "../parse.shared";

export type Group = "Accessories" | "Clothing" | "Head & face" | "Body" | "Animations" | "Emotes" | "Bundles" | "Other";
/** unavailable: the catalog does not have it. inbundle: comes with a bundle line. unknown: the price could not be read. */
export type Status = "owned" | "free" | "onsale" | "limited" | "offsale" | "unavailable" | "inbundle" | "unknown";
export type Line = {
  key: string; kind: "Asset" | "Bundle"; id: number; name: string; /** 0 for a bundle. */ typeId: number; group: Group; status: Status;
  /** null: none, or not known. */ price: number | null; /** null: not known, which is never "no". */ owned: boolean | null;
  /** Key of the bundle line that brings this part. */ via?: string;
  /** On a bundle: how many missing parts of this look it brings. */ covers?: number;
  /** An earlier payment for it has no clear end. */ locked?: boolean;
  /** Only on a Limited: the id it is resold under. The gate files a resale under this one, not under `key`. */ item?: string;
};
export type TargetItem = { id: number; name: string; typeId: number };
type PriceRow = PriceInfo & { item?: string };
export type BundleInfo = { id: number; name: string; /** undefined: the catalog does not have it. null: its price could not be read. */ row: PriceRow | null | undefined; owned: boolean | null; assetIds: number[] };
export type PlusFn = (price: number) => { plus: number; /** The discount is a guess. */ assumed: boolean } | null;
export type Totals = {
  items: number; owned: number; missing: Line[]; missingRobux: number; plusRobux: number | null; plusAssumed: boolean;
  limiteds: Line[]; cantBuy: Line[]; balance: number | null; /** May be below 0. */ after: number | null;
};

const EMOTE = 61, NAME = 120;
const TYPES: Readonly<Record<Group, readonly number[]>> = {
  Accessories: [8, 41, 42, 43, 44, 45, 46, 47, 57, 58],
  Clothing: [2, 11, 12, 64, 65, 66, 67, 68, 69, 70, 71, 72],
  "Head & face": [17, 18, 76, 77, 78, 79],
  Body: [27, 28, 29, 30, 31],
  Animations: [48, 49, 50, 51, 52, 53, 54, 55, 56],
  Emotes: [EMOTE],
  Bundles: [], Other: [],
};
/** In the order of the window. */
export const GROUPS = Object.keys(TYPES) as readonly Group[];
export const groupOf = (type: number): Group => GROUPS.find((g) => TYPES[g].includes(type)) ?? "Other";
/** Sold inside bundles only. The same types are what an avatar needs to look and move right. */
export const BUNDLE_TYPES: ReadonlySet<number> = new Set([17, 76, 77, 78, 79, ...TYPES.Body, ...TYPES.Animations]);
export const lineKey = (kind: Line["kind"], of: number): string => `${kind}:${of}`;

/** What one catalog row means. `row` undefined: the catalog answered and does not have it. */
function priced(row: PriceRow | undefined, owned: boolean | null): Pick<Line, "status" | "price" | "item"> {
  if (owned) return { status: "owned", price: null };
  if (!row) return { status: "unavailable", price: null };
  const { kind, price } = classify(row);
  if (kind !== "limited") return { status: kind, price };
  const least = row.lowestResalePrice; // the shop's old price can still stand in the row: nobody sells it for that
  return { status: "limited", price: least && Number.isSafeInteger(least) && least > 0 ? least : null, ...(row.item ? { item: row.item } : {}) };
}

const lineOf = (kind: Line["kind"], of: number, typeId: number, spare: string, owned: boolean | null, row?: PriceRow | null): Line =>
  ({ ...priced(row ?? undefined, owned), key: lineKey(kind, of), kind, id: of, typeId, owned, name: row?.name || spare, group: kind === "Bundle" ? "Bundles" : groupOf(typeId) });

/** `prices` null: the catalog could not be read. */
export function buildLines(items: readonly TargetItem[], prices: ReadonlyMap<number, PriceRow> | null, owned: ReadonlyMap<number, boolean | null>): Line[] {
  const made: Line[] = [], seen = new Set<number>();
  for (const { id: of, name, typeId } of items) {
    if (seen.has(of)) continue;
    seen.add(of);
    const line = lineOf("Asset", of, typeId, name, owned.get(of) ?? null, prices?.get(of));
    if (!prices && !line.owned) line.status = "unknown"; // without an answer nothing is known to be missing there
    made.push(line);
  }
  return made;
}

const nowhere = (s: Status): boolean => s === "offsale" || s === "unavailable";
/** Parts for which it is worth asking which bundle they are from. */
export function bundleCandidates(lines: readonly Line[]): number[] {
  const ask: number[] = [];
  for (const { kind, id: of, typeId, status, owned } of lines) if (!owned && kind === "Asset" && nowhere(status) && BUNDLE_TYPES.has(typeId)) ask.push(of);
  return ask;
}

export function attachBundles(lines: readonly Line[], bundles: readonly BundleInfo[]): Line[] {
  const all = new Map(lines.map((l) => [l.key, l])); // a key that is set again keeps its place, a new one goes last
  // two rounds, yours in the first: else another one would be bought for parts you have
  for (const yours of [true, false]) for (const b of bundles) {
    const line = lineOf("Bundle", b.id, 0, b.name, b.owned, b.row);
    if (b.row === null && !b.owned) line.status = "unknown"; // still listed, so its parts wait for it and its payment record is read
    if ((b.owned === true) !== yours || all.has(line.key) || !["owned", "onsale", "free", "unknown"].includes(line.status)) continue;
    const brings: Line[] = [];
    for (const a of new Set(b.assetIds)) { const part = all.get(lineKey("Asset", a)); if (part && !part.owned && !part.via) brings.push(part); }
    // what makes it worth buying. A price that could not be read does not say that nobody sells it alone
    const only = brings.filter((part) => part.price === null && part.status !== "unknown");
    if (!(yours ? brings : only).length) continue;
    for (const part of brings) { const moved: Line = { ...part, status: "inbundle", price: null, via: line.key }; delete moved.item; all.set(part.key, moved); }
    // none of those is surely missing: maybe the parts sold alone are all there is to buy
    if (!yours && !only.some((part) => part.owned === false)) line.owned = null;
    all.set(line.key, { ...line, covers: brings.length });
  }
  return [...all.values()];
}

export function parsePrices(answer: unknown, kind: Line["kind"]): Map<number, PriceRow> {
  const out = new Map<number, PriceRow>();
  for (const r of rows(answer, "data")) {
    const n = id(r["id"]), type = r["itemType"];
    if (!n || type !== undefined && type !== null && type !== kind) continue;
    const row: PriceRow = { id: n }, name = text(r["name"], NAME), status = text(r["priceStatus"], 40), item = text(r["collectibleItemId"], 80), marks = r["itemRestrictions"];
    for (const f of ["price", "lowestResalePrice"] as const) { const v = r[f]; if (typeof v === "number" && Number.isFinite(v) && v >= 0) row[f] = v; }
    if (name) row.name = name;
    if (status) row.priceStatus = status;
    if (item) row.item = item;
    if (typeof r["isOffSale"] === "boolean") row.isOffSale = r["isOffSale"];
    if (Array.isArray(marks)) row.itemRestrictions = marks.filter((m): m is string => typeof m === "string");
    out.set(n, row);
  }
  return out;
}
/** The first one that is for sale as such: a "UserOutfit" is somebody's saved outfit. */
export function parseBundle(answer: unknown): { id: number; name: string; assetIds: number[] } | null {
  for (const b of rows(answer, "data")) {
    const of = id(b["id"]), assetIds: number[] = [];
    if (!of || b["bundleType"] === "UserOutfit") continue;
    for (const part of rows(b, "items")) { const a = id(part["id"]); if (a && part["type"] === "Asset") assetIds.push(a); }
    return { id: of, name: text(b["name"], NAME) || `Bundle ${of}`, assetIds };
  }
  return null;
}
export function emotesOf(rawAvatar: unknown): TargetItem[] {
  const list = obj(rawAvatar)?.["emotes"];
  return (Array.isArray(list) ? list : []).flatMap((v: unknown) => { const e = obj(v), n = id(e?.["assetId"]); return n && n > 0 ? [{ id: n, name: text(e?.["assetName"], NAME) || `Emote ${n}`, typeId: EMOTE }] : []; });
}

/** Surely not yours, no unclear payment, and a price we know. */
const open = (l: Line): l is Line & { price: number } => l.owned === false && !l.locked && l.price !== null;
const inShop = (l: Line): l is Line & { price: number } => open(l) && (l.status === "onsale" || l.status === "free");

export function totals(lines: readonly Line[], balance: number | null, plusOf?: PlusFn | null): Totals {
  const sum: Totals = { items: 0, owned: 0, missing: [], missingRobux: 0, plusRobux: null, plusAssumed: false, limiteds: [], cantBuy: [], balance, after: null };
  let withPlus = 0;
  for (const l of lines) {
    if (l.kind === "Asset") { sum.items++; if (l.status === "owned") sum.owned++; }
    if (inShop(l)) {
      const cheaper = plusOf?.(l.price);
      sum.missing.push(l); sum.missingRobux += l.price; withPlus += cheaper?.plus ?? l.price;
      sum.plusAssumed ||= !!cheaper?.assumed;
    } else if (l.owned !== true) {
      if (l.status === "limited") sum.limiteds.push(l);
      else if (l.status === "unknown" || nowhere(l.status)) sum.cantBuy.push(l);
    }
  }
  if (withPlus < sum.missingRobux) sum.plusRobux = withPlus;
  if (balance !== null) sum.after = balance - sum.missingRobux;
  return sum;
}

/** Exactly what the gate gets. `excluded`: taken out by the user. `resale`: Limiteds the user ticked. */
export function buyPlan(lines: readonly Line[], excluded: ReadonlySet<string>, resale: ReadonlySet<string>): BuyLine[] {
  const plan: BuyLine[] = [];
  for (const l of lines) {
    if (!open(l) || excluded.has(l.key)) continue;
    const { key, kind, id: of, name, price: expected } = l, resold = l.status === "limited";
    if (resold ? kind === "Asset" && resale.has(key) : inShop(l)) plan.push({ key, kind, id: of, name, expected, resale: resold });
  }
  return plan;
}
export const planRobux = (plan: readonly BuyLine[]): number => plan.reduce((n, l) => n + l.expected, 0);

export const MAX_ITEMS = 30;
/** Why this purchase needs a second yes. `cap` 0: no limit in Robux. */
export function overCap(plan: readonly BuyLine[], cap: number, max = MAX_ITEMS): string[] {
  const sum = planRobux(plan), why: string[] = [];
  if (plan.length > max) why.push(`These are ${plan.length} items, more than ${max} at once.`);
  if (cap > 0 && sum > cap) why.push(`This costs ${robux(sum)}, more than your limit of ${robux(cap)}.`);
  return why;
}

/** The look with only what is owned. Where a slot the avatar needs would stay empty, what is worn now stays. */
export function ownedLook(target: Look, owned: ReadonlySet<number>, now: Look): { look: Look; left: WAsset[]; kept: WAsset[] } {
  const left: WAsset[] = [], assets: WAsset[] = [], bare = new Set<number>();
  for (const a of target.assets) (owned.has(a.id) ? assets : left).push(a);
  for (const { assetType } of left) if (BUNDLE_TYPES.has(assetType.id)) bare.add(assetType.id);
  for (const { assetType } of assets) bare.delete(assetType.id);
  const kept = now.assets.filter((a) => bare.has(a.assetType.id));
  return { look: { ...target, assets: assets.concat(kept) }, left, kept };
}
