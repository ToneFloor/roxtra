// create.roblox.com: a Download button on Creator Store assets and on your own creations. Same buttons and rules as the File row.
import { h, type Feature, type Start } from "../../../core";
import { mount } from "../../../ui";
import { asker } from "../ask";
import { economyOf } from "../data";
import { assetFacts, posId } from "../parse.shared";
import { MISSING } from "../create/parse";
import { jobButton, jobs, note } from "./buttons";

export const assetOnPage = (path: string): number | null => posId(/^\/(?:store\/asset|dashboard\/creations\/(?:store|catalog|marketplace))\/(\d{1,20})(?:\/|$)/.exec(path)?.[1]);
/** The store page has no h1: its box of buttons comes first. */
const THERE = `[data-testid="assetButtonsTestId"], ${MISSING}, main h1, main h2, h1`;
/** Under Roblox's own "Get" button, else under "not found" or the title. */
function spot(): Element | null {
  const get = [...document.querySelectorAll<HTMLElement>("main button, button")].find((b) => /^Get\b/.test((b.textContent ?? "").trim()) && b.checkVisibility());
  return get?.parentElement ?? document.querySelector('[data-testid="assetButtonsTestId"] > *') ?? document.querySelector(MISSING) ?? document.querySelector("main h1, main h2, h1");
}
export const feature: Feature = { on: "item.assetTools", pages: ["create"], when: "idle" };
export const start: Start = async (ctx) => {
  const id = assetOnPage(ctx.page.path);
  if (!id) return;
  const facts = await economyOf(asker(ctx), id), { typeId } = assetFacts(facts), name = String((facts as { Name?: unknown }).Name || `asset-${id}`);
  if (!typeId || !await ctx.find(THERE)) return;
  const { el, say } = note(), host = h("div", { id: "rx-create-download" });
  const list = jobs(ctx, { id, name, typeId }).filter((j, i) => i === 0 || j.label === "Texture").map((j, i) => (i === 0 && j.label !== "Download" ? { ...j, label: `Download ${j.label.toLowerCase()}` } : j));
  mount(host, { signal: ctx.signal, css: `:host{display:block;margin:8px 0}.files{display:flex;flex-wrap:wrap;gap:8px}` }).box.append(h("div", { class: "files" }, list.map((j) => jobButton(ctx, j, say)), h("slot")), el) /* the slot: Favourite, create/favorite.feature.ts */;
  ctx.place(host, { at: spot });
  ctx.each("#rx-offsale", (card) => { card.append(host); }); // the card of create/offSale.feature.ts shows it inside. When that card goes, place() puts it back
};
