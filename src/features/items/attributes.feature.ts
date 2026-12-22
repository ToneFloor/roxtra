// Adapted from RoValra (GPL-3.0) src/content/features/catalog/improvedAttributes.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// What an item does besides looking good (particles, sounds, scripts, light), in Roblox's own Attributes row or one like it. Read from the item's file,
// once its list of facts is almost on screen; Download and Explorer then use that same file. RoValra asks its 3D renderer; Roxtra reads the names of the parts.
import { h, type Feature, type Start } from "../../core";
import { enter, pageCss } from "../../ui";
import { collapse } from "../../ui/flow.shared";
import { asker } from "./ask";
import { attributesIn, shopOnly } from "./attributes";
import { detailsOf } from "./data";
import { AssetFileError, fileBytes, fileKind } from "./files/fetch.shared";
import { created, factsAfter, infoRow, ROW, rows } from "./info";
import { itemOf } from "./page.shared";

export const feature: Feature = { on: "item.attributes", pages: ["item"], when: { near: ROW } };
/** Nobody waits for this row: read the file only while the page has nothing else to do. */
const idle = () => new Promise<void>((r) => { requestIdleCallback(() => r(), { timeout: 1000 }); });
export const start: Start = async (ctx) => {
  const item = itemOf(ctx);
  if (!item) return;
  const d = await detailsOf(asker(ctx), item), found = shopOnly(d) ? ["Can't be sold in games"] : [];
  if (fileKind(d.assetType ?? 0) === "textured") try {
    const [{ readModel }, bytes] = await Promise.all([import("./files/rbxm.shared"), fileBytes({ ask: asker, signal: ctx.signal }, item.id)]);
    found.push(...attributesIn((await readModel(bytes, ctx.signal, idle)).roots));
  } catch (e) { // private, or packed in a way we can't read: then nothing is said about it. No answer: the core asks again
    if (e instanceof AssetFileError && e.why === "network" && !found.length) throw e;
  }
  if (ctx.signal.aborted) return;

  const own = () => rows().find((r) => /^\s*Attributes\s*$/i.test(r.querySelector(".row-label")?.textContent ?? ""))?.querySelector<HTMLElement>(".font-body, .row-label + *") ?? null;
  const said = own()?.textContent?.toLowerCase(), more = found.filter((x) => !said?.includes(x.toLowerCase())).join(", ");
  if (!more) return;
  if (said) {
    const text = h("span", null, `, ${more}`);
    ctx.place(text, { at: own, where: "last" });
    return void enter(text, { from: "fade" });
  }
  pageCss(`[data-rx-row=attributes][hidden]{display:none!important}[data-rx-row=attributes] .font-body{white-space:normal}`);
  const row = infoRow("Attributes", more);
  row.hidden = true;
  ctx.place(row, created() ? { at: created, where: "before" } : { at: factsAfter });
  void collapse(row, true);
};
