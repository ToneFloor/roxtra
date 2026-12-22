// What still can be read about the passes of a game or page Roblox does not open.
import { h, type Ctx } from "../../core";
import { thumb } from "../../core/lookups";
import { read } from "../../core/net";
import { enter, mount } from "../../ui";
import { list } from "../../ui/list.shared";
import { facts } from "../catalog-buying/public";
import { parsePassRecord } from "./logic/items";
import { parseUniverse } from "./logic/manage";
import { placeIdFromPath } from "./logic/places";
import { itemKey } from "./logic/shop";
import { PIC } from "./pic";
import { robux } from "./storebox.shared";
import { itemTile, ROW, storeItems, TILE } from "./storetile.shared";

type At = () => Element | null;
/** `order:1`: the card of games.restricted stays first, whichever of the two is ready first. */
const CSS = `:host{display:block;order:1;box-sizing:border-box;width:100%;max-width:560px;margin:0 auto 24px;text-align:start}h3{margin-bottom:12px!important}${PIC}${TILE}`;

export async function passes(ctx: Ctx, at: At): Promise<void> {
  const place = placeIdFromPath(ctx.page.path);
  if (!place) return;
  const universe = await read(ctx, `https://apis.roblox.com/universes/v1/places/${place}/universe`, { maxAge: 300_000, retry: false, parse: parseUniverse }), { items, whole } = await storeItems(ctx, universe, "pass");
  if (!items.length) return;
  const host = h("section", { "aria-label": "Passes" });
  mount(host, { signal: ctx.signal, css: CSS }).box.append(h("h3", null, `Passes (${items.length}${whole ? "" : "+"})`),
    list({ label: "Passes", items, key: (i) => itemKey(i), row: (i) => itemTile(ctx, i), rowHeight: ROW, gap: 12, minWidth: 240, signal: ctx.signal }).el);
  ctx.place(host, { at, where: "last" });
  void enter(host);
}

export async function pass(ctx: Ctx, id: number, at: At): Promise<void> {
  const p = await read(ctx, `https://apis.roblox.com/game-passes/v1/game-passes/${id}/product-info`, { maxAge: 300_000, retry: false, parse: parsePassRecord });
  const [{ factsCard, link, maker }, picture] = await Promise.all([facts(), p.iconId ? thumb(ctx, "assets", p.iconId).catch(() => null) : null]);
  if (ctx.signal.aborted) return;
  ctx.place(factsCard({ id: "rx-closed-pass", name: p.name, note: "Roblox does not show this pass. This is its public record. Nothing can be bought here.", picture, more: [p.description],
    facts: [["Creator", maker(p.maker)], ["Price", p.price === null ? "Off sale" : p.price === 0 ? "Free" : robux(p.price)], ["Game", p.placeId ? link(`/games/${p.placeId}`, "Open") : null], ["Pass id", String(id)]] }), { at, where: "last" });
}
