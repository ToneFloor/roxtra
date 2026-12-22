// An item page Roblox answers with "not found": what its public records still say. A normal item page never loads this.
import type { Ctx } from "../../../core";
import { read } from "../../../core/net";
import { date, factsCard, maker } from "./facts-card";
import { normalizeAsset, normalizeBundle, parseRap, priceInfo, thumbState, type HiddenItem, type Thumb } from "./records";

export const ERROR = ".request-error-page-content,.default-error-page,.error-page-container";
const TTL = 600_000;
/** Roblox draws a picture on demand: "Pending" means ask again. */
async function picture(ctx: Ctx, bundle: boolean, id: number): Promise<Thumb> {
  const url = `https://thumbnails.roblox.com/v1/${bundle ? "bundles/thumbnails?bundleIds" : "assets?assetIds"}=${id}&size=420x420&format=Webp`;
  for (let i = 0; i < 4 && !ctx.signal.aborted; i++) {
    const row = await read(ctx, url, { fresh: true, retry: false, parse: (v) => (v as { data?: unknown[] } | null)?.data?.[0] }).catch(() => null);
    if ((row as { state?: unknown } | null | undefined)?.state !== "Pending") return thumbState(row);
    await new Promise<void>((done) => { ctx.after(900, done); });
  }
  return thumbState(null);
}

let shown = "";
export async function show(ctx: Ctx): Promise<void> {
  const id = ctx.page.id, bundle = ctx.page.name === "bundle";
  if (!id || shown === location.pathname) return;
  shown = location.pathname;
  ctx.undo(() => { shown = ""; });
  const o = { maxAge: TTL, retry: false };
  let it = null as HiddenItem | null;
  await ctx.again(async () => { it = await (bundle ? read(ctx, `https://catalog.roblox.com/v1/bundles/${id}/details`, { ...o, parse: normalizeBundle }) : read(ctx, `https://economy.roblox.com/v2/assets/${id}/details`, { ...o, parse: normalizeAsset })); });
  if (!it || ctx.signal.aborted) return; // nothing public is left: Roblox's page stays as it is
  const [thumb, rap] = await Promise.all([picture(ctx, bundle, id), it.limited ? read(ctx, `https://economy.roblox.com/v1/assets/${id}/resale-data`, { ...o, parse: parseRap }).catch(() => null) : null]);
  if (ctx.signal.aborted) return;
  const price = priceInfo(it, rap), el = factsCard({
    id: "rx-hidden", name: it.name, note: "Roblox no longer shows this item in the marketplace. This is what its public records still say.", picture: thumb.url,
    facts: [["Creator", maker(it.creator) ?? "unknown"], ["Type", it.type + (it.limited ? " (Limited)" : "")], ["Created", date(it.created)], ["Updated", date(it.updated)], [price.label, price.value], ["Item ID", String(it.id)]],
    more: [thumb.note, it.description.slice(0, 400)],
  });
  const at = () => { const e = document.querySelector(ERROR); return e?.closest(".request-error-page-content") ?? e; };
  if (at()) ctx.place(el, { at, where: "after" }); else ctx.place(el, { at: "#content", where: "last" });
}
