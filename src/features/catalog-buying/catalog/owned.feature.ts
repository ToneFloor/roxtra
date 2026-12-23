// "Owned" on the Marketplace items you have, and a switch that hides them.
import { h, type Feature, type Start } from "../../../core";
import { oops } from "../../../ui";
import { cellOf, onCards, signedIn } from "./cards.shared";
import { filterButton, pill, rearrange, styles } from "./marks.shared";

const KEY = "roxtra.catalog.hideOwned"; // one choice for all accounts, as before
export const feature: Feature = { on: "catalog.ownedMarker", pages: ["catalog"], when: { near: ".catalog-item-container" } };

export const start: Start = async (ctx) => {
  if (!await signedIn() || ctx.signal.aborted) return;
  styles();
  const root = document.documentElement, hiding = () => root.hasAttribute("data-rx-hide-owned");
  const count = h("span", { "aria-live": "polite" });
  let on = false, sw: HTMLButtonElement | null = null, undo = () => {};

  const clear = (card: HTMLElement) => { pill(card, "rx-own", null); cellOf(card).removeAttribute("data-rx-owned"); };
  onCards(ctx, () => "owned", (list) => {
    const mark = () => {
      for (const { card, facts } of list) {
        pill(card, "rx-own", facts.owned ? "Owned" : null, { tick: true, title: "You own this" });
        cellOf(card).toggleAttribute("data-rx-owned", facts.owned === true);
      }
    };
    if (hiding() && list.some((c) => c.facts.owned)) rearrange(list.map((c) => c.card), mark); else mark();
    tally();
  }, clear);
  const tally = () => { const n = document.querySelectorAll("[data-rx-owned]").length; count.textContent = n ? ` (${n})` : ""; if (sw) sw.title = n ? `${n} you own on this page` : "Hide the items you already own"; };

  const show = (next: boolean) => {
    if (next === hiding()) return;
    rearrange([...document.querySelectorAll<HTMLElement>("[data-rx-owned]")], () => root.toggleAttribute("data-rx-hide-owned", next));
  };
  const saved = async () => (await chrome.storage.local.get(KEY))[KEY] === true;
  const offer = async () => {
    undo(); undo = () => {};
    if (!ctx.get("catalog.hideOwned")) { show(false); return; }
    on = await saved().catch(() => false);
    if (ctx.signal.aborted || !ctx.get("catalog.hideOwned") || sw?.isConnected) return;
    const b = sw = h("button", { type: "button", id: "rx-hide-owned", class: "rx-filter", "aria-pressed": String(on) }, "Hide owned", count);
    ctx.on(b, "click", async () => {
      on = !on;
      b.setAttribute("aria-pressed", String(on));
      show(on);
      try { await chrome.storage.local.set({ [KEY]: on }); } catch (e) { oops(e); } // an old tab after an update: it holds here, but not on the next page
    });
    undo = filterButton(ctx, b, "first");
    show(on); tally();
  };
  ctx.watch(["catalog.hideOwned"], () => void offer());
  ctx.undo(() => root.removeAttribute("data-rx-hide-owned"));
  await offer();
};
