// The block list on the Marketplace: hides items whose name has a blocked keyword, or whose maker is blocked. The list itself, its window
// and its storage belong to discover-chat. Makers are looked up only while the list has some.
import { h, type Feature, type Start } from "../../../core";
import { many } from "../../../core/format";
import { blockedBy, hiddenList, LISTS, onHiddenList, openBlockList, type Rules } from "../../discover-chat/public";
import { toast } from "../../../ui/toast.shared";
import { cellOf, onCards, signedIn, type Drawn } from "./cards.shared";
import { filterButton, rearrange } from "./marks.shared";

export const feature: Feature = { on: "discover.hide", pages: ["catalog"], when: { near: ".catalog-item-container" } };

const nameOf = (card: HTMLElement): string => { const n = card.querySelector<HTMLElement>(".item-card-name"); return n?.title || n?.textContent?.trim() || ""; };

export const start: Start = async (ctx) => {
  if (!await signedIn()) return; // the list belongs to an account
  let rules: Rules = await hiddenList(); // unreadable: rejects, and nothing is hidden or offered
  if (ctx.signal.aborted) return;

  const count = h("span"), b = h("button", { type: "button", id: "rx-bl-pill", class: "rx-filter", [LISTS]: "" }, "Block list", count);
  const tally = () => {
    const n = document.querySelectorAll('.catalog-item-container[data-rx-block="1"]').length, all = rules.keywords.length + rules.creators.length;
    count.textContent = n ? ` (${n})` : ""; // what is hidden, as in "Hide owned" beside it
    b.title = all ? `${many(all, "rule")}, ${many(n, "item")} hidden on this page` : "Hide items by creator or keyword";
  };
  ctx.on(b, "click", () => { openBlockList().catch((e: Error) => toast({ text: e.message, kind: "bad" })); });
  filterButton(ctx, b, "last");

  // on the card and on its cell: hiding only the card would leave a hole in the grid
  const hide = (card: HTMLElement, on: boolean) => { for (const el of [card, cellOf(card)]) if (on) el.setAttribute("data-rx-block", "1"); else el.removeAttribute("data-rx-block"); };
  const again = onCards(ctx, () => rules.creators.length ? "maker" : null, (list: readonly Drawn[]) => {
    const change = list.map(({ card, facts }) => ({ card, on: !!blockedBy(rules, nameOf(card), facts.maker ?? undefined) })).filter(({ card, on }) => on !== card.hasAttribute("data-rx-block"));
    if (change.length) rearrange(change.map((c) => c.card), () => { for (const { card, on } of change) hide(card, on); });
    tally();
  }, (card) => hide(card, false));
  ctx.undo(onHiddenList((s) => { rules = s; again(); }));
  tally();
};
