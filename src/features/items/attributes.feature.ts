// "Attributes" in Roblox's own list of facts: particles, sounds, scripts and so on, and "Marketplace only". Reads the item's file once, before Roblox
// draws that list: a row that comes later pushes the whole page down. Without the UI kit: this loads on every item page.
import { h, type Feature, type Start } from "../../core";
import { asker } from "./ask";
import { attributesIn, SHOP_ONLY, shopOnly } from "./attributes";
import { detailsOf } from "./data";
import { created, factsAfter, infoRow, ROW, rows } from "./info";
import { itemOf } from "./page.shared";

/** Its texts with spaces between them, so that words in elements of their own don't run together. */
function textOf(el: Element | null, without: Element): string {
  const all: string[] = [], walk = el && document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (walk?.nextNode()) if (!without.contains(walk.currentNode)) all.push(walk.currentNode.nodeValue ?? "");
  return all.join(" ").replace(/\s+/g, " ").trim();
}
/** Between two parts of a big file: first what the page has to do. */
const quiet = () => new Promise<void>((go) => { requestIdleCallback(() => go(), { timeout: 200 }); });
const theirs = () => rows().find((r) => /^\s*Attributes\s*$/i.test(r.querySelector(".row-label")?.textContent ?? "")) ?? null;
const valueOf = (row: Element | null): Element | null => row && (row.querySelector(".font-body") ?? row.querySelector(".row-label + *"));

export const feature: Feature = { on: "item.attributes", pages: ["item"], when: "idle" };
export const start: Start = async (ctx) => {
  const item = itemOf(ctx);
  if (!item) return;
  const d = await detailsOf(asker(ctx), item), words = shopOnly(d) ? [SHOP_ONLY] : [], { AssetFileError, fileBytes, fileKind } = await import("./files/fetch.shared");
  if (d.assetType && fileKind(d.assetType) === "textured") try {
    const bytes = await fileBytes({ ask: asker, signal: ctx.signal }, item.id), { readModel } = await import("./files/rbxm.shared");
    words.unshift(...attributesIn((await readModel(bytes, ctx.signal, quiet)).roots));
  } catch (e) { if (!words.length && e instanceof AssetFileError && e.why === "network") throw e; } // the core tries again. A private or strange file: nothing is said about it
  if (!words.length || ctx.signal.aborted) return;
  ctx.style("[data-rx-row=attributes]>.text{white-space:normal}");

  let row: HTMLElement | null | undefined, out: (() => Promise<void>) | undefined, more = h("span");
  const eye = new MutationObserver(() => draw()); // Roblox may fill or change its row later
  ctx.undo(() => eye.disconnect());
  const draw = () => { // Roblox may draw its own row late, or again: there is never a second one
    const now = theirs();
    if (now !== row) {
      row = now; void out?.(); out = undefined; more = h("span");
      eye.disconnect();
      if (now) eye.observe(now, { childList: true, subtree: true, characterData: true });
      else {
        const own = infoRow("Attributes", words.join(", ")), before = created();
        out = ctx.place(own, before ? { at: created, where: "before" } : { at: factsAfter });
      }
    }
    if (!now) return;
    const said = textOf(valueOf(now), more), missing = words.filter((w) => !new RegExp(`(?<![a-z])${w}(?![a-z])`, "i").test(said)).join(", "), text = missing && (said ? `, ${missing}` : missing);
    if (text === more.textContent) return;
    more.textContent = text;
    out ??= ctx.place(more, { at: () => valueOf(theirs()), where: "last" });
  };
  ctx.each(ROW, draw); // the first time in the frame in which Roblox draws its list
};
