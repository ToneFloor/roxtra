// Roblox's answer about the Marketplace's front page, as a short, safe list of featured collections.
import { itemKey, type ItemRef } from "../../items/public";
import { posInt, row } from "../buy/offer";

/** A request id comes behind it. */
export const HEROES = "https://apis.roblox.com/marketplace-widgets/v1/widgets?screenSize=xLarge&context=catalog-tab%3Aall&requestId=";
export type Hero = { title: string; text: string; until: number | null; picture: number | null; items: ItemRef[] };
// one is shown at a time: more than five nobody steps through, and twelve cards are two or three widths of the shelf. A title fits two lines, the text a few
const UNITS = 5, ITEMS = 12, TITLE = 80, TEXT = 240;
const words = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max).trim() : "");

/** An asset id or null: no other address ever reaches the page. */
function pictureOf(style: unknown, theme: "light" | "dark"): number | null {
  const layers = row(row(style)?.["backgroundLayers"]), mine = layers?.[theme], list = Array.isArray(mine) && mine.length ? mine : layers?.["default"];
  const at = row(row(Array.isArray(list) ? list.find((l) => row(l)?.["type"] === "ImageBackground") : null)?.["resourceIdentifier"]);
  return posInt(Number(/^rbxassetid:\/\/(\d{1,16})$/.exec(String(at?.["xLarge"] ?? at?.["default"]))?.[1]));
}
export function parseHeroes(json: unknown, theme: "light" | "dark", now = Date.now()): Hero[] {
  const widgets = row(row(json)?.["widgets"]);
  if (!widgets) throw new Error("no widgets in the answer");
  return Object.values(widgets).flatMap((x): Hero[] => {
    const w = row(x), t = row(w?.["template"]), content = w?.["content"], title = words(t?.["localizedTitle"], TITLE) || words(t?.["title"], TITLE);
    if (w?.["type"] !== "HeroUnitWidget" || !title || !Array.isArray(content)) return [];
    const items = new Map<string, ItemRef>(), end = Date.parse(String(t?.["availableUntil"] ?? "")), until = Number.isNaN(end) ? null : end;
    for (const c of content) { const id = posInt(row(c)?.["id"]), ref = id && { id, type: row(c)?.["type"] === "Bundle" ? "Bundle" as const : "Asset" as const }; if (ref && !items.has(itemKey(ref))) items.set(itemKey(ref), ref); }
    return items.size && (until === null || until > now) ? [{ title, text: words(t?.["localizedDescription"], TEXT), until, picture: pictureOf(t?.["widgetStyle"], theme), items: [...items.values()].slice(0, ITEMS) }] : [];
  }).slice(0, UNITS);
}
