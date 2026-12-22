// Which links get a name, and where the names come from.
import { linkTarget, type LinkTarget } from "../../core/links";
import { experience, id, item, person, rows, text, type ThumbKind } from "../../core/lookups";
import { batch, read, type Life } from "../../core/net";
import type { Part } from "./streamer/parts";

/** Only a pasted address, where the text is the address, and both lead to the same place. An invite to a private server keeps its words. */
export function pasted(shown: string, href: string): LinkTarget | null {
  const t = shown.trim();
  if (/\s|privateServer/i.test(t + href)) return null;
  const from = linkTarget("https://" + t.replace(/^https?:\/\//i, "")), to = linkTarget(href);
  return from && from.url === to?.url ? to : null;
}

type Row = Readonly<Record<string, unknown>>;
export type Named = { readonly name: string; readonly picture: ThumbKind; readonly pictureId: number; readonly part?: Part };
const named = (r: Row | null, picture: ThumbKind, pictureId: number | null, part?: Part): Named | null => { const name = text(r?.["name"], 60); return name && pictureId ? { name, picture, pictureId, ...(part ? { part } : {}) } : null; };

const place = /* @__PURE__ */ batch<number, number>({ max: 50, maxAge: 600_000, load: async (l, ids) => new Map((await read(l, `https://games.roblox.com/v1/games/multiget-place-details?${ids.map((i) => `placeIds=${i}`).join("&")}`, { parse: (v) => rows({ data: v }), maxAge: 0, retry: false }))
  .flatMap((r) => { const p = id(r["placeId"]), u = id(r["universeId"]); return p && u ? [[p, u] as const] : []; })) });
const group = /* @__PURE__ */ batch<number, Row>({ max: 100, maxAge: 600_000, load: async (l, ids) => new Map((await read(l, `https://groups.roblox.com/v2/groups?groupIds=${ids.join(",")}`, { parse: rows, maxAge: 0, retry: false }))
  .flatMap((r) => id(r["id"]) ? [[id(r["id"])!, r] as const] : [])) });

/** null: Roblox did not say, or not a kind we name. */
export async function nameOf(life: Life, { kind, id: n }: LinkTarget): Promise<Named | null> {
  if (kind === "user") { const p = await person(life, n); return p && { name: p.displayName, picture: "users/avatar-headshot", pictureId: n, part: "friends" }; }
  if (kind === "group") return named(await group(life, n), "groups/icons", n, "groups");
  if (kind === "item") return named(await item(life, `Asset:${n}`), "assets", n);
  if (kind === "bundle") return named(await item(life, `Bundle:${n}`), "bundles/thumbnails", n);
  if (kind !== "game") return null;
  const universe = await place(life, n);
  return universe ? named(await experience(life, universe), "games/icons", universe) : null;
}
