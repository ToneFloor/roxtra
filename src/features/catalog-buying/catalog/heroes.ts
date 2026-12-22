// Adapted from RoValra (GPL-3.0) src/content/features/catalog/heroUnits.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// The featured collections in Roblox's answer for the Marketplace's front page. Pure.
import { itemKey, type ItemRef } from "../../items/public";
import { posInt, row } from "../buy/offer";

const SIZE = "xLarge", MOST = 5, ITEMS = 12;
export const HEROES = `https://apis.roblox.com/marketplace-widgets/v1/widgets?screenSize=${SIZE}&context=catalog-tab:all&requestId=`;
export type Hero = { title: string; text: string; until: number | null; /** An image asset. */ picture: number | null; items: ItemRef[] };

const words = (v: unknown, max: number): string => typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
function pictureOf(style: unknown, theme: "light" | "dark"): number | null {
  const layers = row(row(style)?.["backgroundLayers"]), list = layers?.[theme] ?? layers?.["default"];
  const image = Array.isArray(list) ? row(list.map(row).find((l) => l?.["type"] === "ImageBackground")?.["resourceIdentifier"]) : null;
  return posInt(Number(/^rbxassetid:\/\/(\d{1,16})$/.exec(String(image?.[SIZE] ?? image?.["default"]))?.[1]));
}
export function parseHeroes(json: unknown, theme: "light" | "dark", now = Date.now()): Hero[] {
  const widgets = row(json)?.["widgets"];
  if (!widgets || typeof widgets !== "object") throw new Error("not a list of banners");
  return Object.values(widgets).map(row).flatMap((w): Hero[] => {
    if (w?.["type"] !== "HeroUnitWidget" || !Array.isArray(w["content"])) return [];
    const t = row(w["template"]) ?? {}, until = Date.parse(String(t["availableUntil"])), title = words(t["localizedTitle"] || t["title"], 80);
    const items = new Map(w["content"].map(row).flatMap((c) => { const id = posInt(c?.["id"]), ref: ItemRef | null = id ? { id, type: c?.["type"] === "Bundle" ? "Bundle" : "Asset" } : null; return ref ? [[itemKey(ref), ref] as const] : []; }));
    if (!title || !items.size || until <= now) return []; // over: Roblox's list can be a little old
    return [{ title, text: words(t["localizedDescription"], 240), until: until || null, picture: pictureOf(t["widgetStyle"], theme), items: [...items.values()].slice(0, ITEMS) }];
  }).slice(0, MOST);
}
