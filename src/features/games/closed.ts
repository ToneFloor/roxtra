// What still can be read about the passes of a game or page Roblox does not open.
import { h, type Ctx } from "../../core";
import { thumb } from "../../core/lookups";
import { read } from "../../core/net";
import { enter, mount } from "../../ui";
import { list } from "../../ui/list.shared";
import { parsePassRecord } from "./logic/items";
import { parseUniverse } from "./logic/manage";
import { placeIdFromPath } from "./logic/places";
import { itemKey } from "./logic/shop";
import { noIs } from "./game.shared";
import { PIC, pic } from "./pic";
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

/** Looks like the card of games.restricted. That one can't be shared: MCP's worker reads catalog-buying's public.ts, so no page code goes in there. */
const FACTS = `:host{display:block;box-sizing:border-box;width:100%;max-width:560px;margin:24px auto;text-align:start}.rx{padding:16px;border-radius:var(--rx-r3);background:var(--rx-surface-1)}h3,dd,p{overflow-wrap:anywhere}p{margin:4px 0 0!important;white-space:pre-line}
.one{display:flex;gap:16px;margin:12px 0}dl{display:grid;grid-template-columns:max-content minmax(0,1fr);align-content:start;gap:4px 16px;margin:0}dt{color:var(--rx-text-muted)}dd{margin:0;color:var(--rx-text-strong)}${PIC}`;
export async function pass(ctx: Ctx, id: number, at: At): Promise<void> {
  const p = await read(ctx, `https://apis.roblox.com/game-passes/v1/game-passes/${id}/product-info`, { maxAge: 300_000, retry: false, parse: (r) => { try { return parsePassRecord(r); } catch { return null; } } }).catch(noIs(null)); // no record: Roblox's error stands alone
  if (!p) return;
  const link = (path: string, text: string) => h("a", { href: `https://www.roblox.com${path}` }, text), by = p.maker, host = h("section", { id: "rx-closed-pass", "aria-label": p.name });
  const fact = (name: string, value: Node | string | null) => value && [h("dt", null, name), h("dd", null, value)];
  mount(host, { signal: ctx.signal, css: FACTS }).box.append(h("h3", null, p.name), h("p", { class: "small muted" }, "Roblox does not show this pass. This is its public record. Nothing can be bought here."),
    h("div", { class: "one" }, pic(p.iconId ? thumb(ctx, "assets", p.iconId) : null, 112), h("dl", null,
      fact("Creator", by && (by.id ? link(by.type === "Group" ? `/communities/${by.id}` : `/users/${by.id}/profile`, by.name) : by.name)),
      fact("Price", p.price === null ? "Off sale" : p.price === 0 ? "Free" : robux(p.price)), fact("Game", p.placeId ? link(`/games/${p.placeId}`, "Open") : null), fact("Pass ID", String(id)))),
    h("p", { class: "small" }, p.description));
  ctx.place(host, { at, where: "last" });
  void enter(host);
}
