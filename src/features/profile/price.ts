// What an item costs, from a catalog row. Rows mislead: an off-sale item often says price 0, and a Limited says the shop's old price.
import { robux } from "../../core/format";
import { id, rows } from "./parse.shared";

export type Offer = { id: number; price: number | null; lowest: number | null; status: string; limited: boolean; unique: boolean; offSale: boolean | null };
const amount = (v: unknown): number | null => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null;
export const parseOffers = (v: unknown): Map<number, Offer> => new Map(rows(v).flatMap((r): [number, Offer][] => {
  const n = id(r["id"]), marks = Array.isArray(r["itemRestrictions"]) ? r["itemRestrictions"] : [];
  if (!n || (r["itemType"] ?? "Asset") !== "Asset") return [];
  const resale = [amount(r["lowestResalePrice"]), amount(r["lowestPrice"])].filter((p): p is number => !!p);
  return [[n, { id: n, price: amount(r["price"]), lowest: resale.length ? Math.min(...resale) : null, status: String(r["priceStatus"] ?? "").toLowerCase(), limited: ["Limited", "LimitedUnique", "Collectible"].some((m) => marks.includes(m)), unique: marks.includes("LimitedUnique"), offSale: typeof r["isOffSale"] === "boolean" ? r["isOffSale"] : null }]];
}));

export type Kind = "free" | "onsale" | "limited" | "offsale" | "unknown";
export type Priced = { kind: Kind; price: number | null };
export function priceOf(o: Offer | undefined): Priced {
  if (!o) return { kind: "unknown", price: null };
  const off = o.offSale === true || /off\s*-?sale/.test(o.status);
  if (o.limited) {
    const ways = [off ? null : o.price, o.lowest].filter((p): p is number => !!p);
    return { kind: "limited", price: ways.length ? Math.min(...ways) : null };
  }
  if (o.status === "free") return { kind: "free", price: 0 };
  if (off) return { kind: "offsale", price: null };
  if (o.price) return { kind: "onsale", price: o.price };
  return o.price === 0 && o.offSale === false ? { kind: "free", price: 0 } : { kind: "offsale", price: null };
}

const BODY = [27, 28, 29, 30, 31]; // torso, arms and legs are not bought one by one
/** The look's price and how it adds up. "" when nothing could be priced; "+" when something could not. */
export function lookCost(items: readonly { id: number; type: number }[], offers: ReadonlyMap<number, Offer>): { label: string; how: string; total: number } {
  const n: Record<Kind, number> = { free: 0, onsale: 0, limited: 0, offsale: 0, unknown: 0 };
  let sale = 0, resale = 0, noPrice = 0;
  for (const i of new Map(items.filter((x) => !BODY.includes(x.type)).map((x) => [x.id, x])).values()) {
    const { kind, price } = priceOf(offers.get(i.id));
    n[kind]++;
    if (kind === "onsale") sale += price ?? 0; else if (kind === "limited") { if (price === null) noPrice++; else resale += price; }
  }
  const total = sale + resale, exact = !(n.offsale + n.unknown + noPrice);
  const how = [n.onsale && `${n.onsale} on sale (${robux(sale)})`, n.limited && `${n.limited - noPrice} Limited at lowest resale (${robux(resale)})${noPrice ? ` + ${noPrice} Limited with no listing` : ""}`,
    n.free && `${n.free} free`, n.offsale && `${n.offsale} off sale (not counted)`, n.unknown && `${n.unknown} not found on the Marketplace (not counted)`].filter(Boolean).join(" · ");
  return { total, label: total || exact ? robux(total) + (exact ? "" : "+") : "", how: how || "No priced items" };
}
export const offersUrl = "https://catalog.roblox.com/v1/catalog/items/details";
