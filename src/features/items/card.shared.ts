// The ROXTRA card on item pages: one box, its rows in a fixed order, and its place on the page. Small: it is there from the start.
import { h, type Ctx } from "../../core";
import { afterLoad, unseen } from "../../core/loaded";

const ROWS = { market: "", details: "Details", wear: "Avatar", file: "File", watch: "Watch", history: "History" } as const;
export type ItemRow = keyof typeof ROWS;

const CSS = `
:host{display:block;clear:both;container-type:inline-size}
section{margin:16px 0;padding:16px;border-radius:var(--rx-r3,12px);background:var(--rx-surface-1);box-shadow:inset 0 0 0 1px var(--rx-line);color:var(--rx-text);font:400 14px/20px var(--rx-font)}
h2{margin:0 0 4px;font:700 20px/26px var(--rx-font);color:var(--rx-text-strong)}
[hidden]{display:none!important}
div{display:grid;grid-template-columns:76px minmax(0,1fr);gap:12px;padding:12px 0;border-top:1px solid var(--rx-line)}
div.wide{display:block;padding:0 0 12px;border:0}
div:last-child{padding-bottom:0}
b{font-weight:600;line-height:32px;color:var(--rx-text-strong)}
@container (width>=600px){.tall b{line-height:48px}}
@container (width<600px){div{display:block;padding:12px 0}b{display:block;line-height:24px}}`;

/** While Roblox starts, it empties the page and fills it again, the price chart last: the card, Roblox's rows of other items and its star would stand
 *  at the top for seconds and then jump away. So they wait unseen, their room kept. */
const FACTS = "#item-info-container-frontend>:not(.spinner)", UNDRAWN = `#item-details-container:is(:has(>item-details:empty),:has(#item-list-container-recommendations):not(:has(${FACTS})))`;
const WAIT = `${UNDRAWN} #rx-item,${UNDRAWN} :is(#sponsored-catalog-items,[id^=item-list-container-],#favorites-button)`;

const EMPTY = "data-rx-empty";
let card: HTMLElement | null = null, refresh = () => {};
function draw(): HTMLElement {
  const host = h("div", { id: "rx-item" }), title = h("h2", null, "ROXTRA");
  const rows = Object.entries(ROWS).map(([key, label]) => { const slot = h("slot", { name: key }); return { slot, el: h("div", { class: !label ? "wide" : key === "history" ? "tall" : null, hidden: true }, label ? h("b", null, label) : null, slot) }; });
  const all = h("section", { "aria-label": "ROXTRA", hidden: true }, title, ...rows.map((r) => r.el));
  refresh = () => {
    for (const { slot, el } of rows) el.hidden = !slot.assignedElements().some((x) => !x.hasAttribute(EMPTY));
    title.hidden = !rows[0]!.el.hidden; // the market part has a title of its own, as high as this one
    all.hidden = rows.every((r) => r.el.hidden);
  };
  for (const { slot } of rows) slot.addEventListener("slotchange", refresh);
  host.attachShadow({ mode: "open" }).append(h("style", null, CSS), all);
  return host;
}
/** Hide a row that has nothing to say, label and all, or show it again. */
export function showRow(host: HTMLElement, on: boolean): void { host.toggleAttribute(EMPTY, !on); refresh(); }

/** Where the card goes. Signed in, Roblox puts the price chart, "Owned Items" and every reseller in one container: right under the chart, above
 *  the resellers. Signed out, or without that list: after the container. Not a Limited: at the end of the item's details. */
export function cardPlace(): readonly [Element, InsertPosition] | null {
  const box = document.getElementById("asset-resale-data-container"), chart = document.getElementById("price-chart");
  if (!box) { const page = document.querySelector("#item-details-container, #item-container"); return page && [page, "beforeend"]; }
  const list = [...box.querySelectorAll("h1,h2,h3,h4")].find((x) => /^(owned items|resellers)\b/i.test((x.textContent ?? "").trim()));
  let part: Element | undefined = list;
  while (chart && part?.parentElement && part !== box && !part.parentElement.contains(chart)) part = part.parentElement;
  return chart && part && part !== box && !part.contains(chart) ? [part, "beforebegin"] : [box, "afterend"];
}
function putCard(): HTMLElement | null {
  const at = cardPlace();
  card ??= draw();
  if (!at) return card.isConnected ? card : null;
  const [el, where] = at, there = where === "beforebegin" ? el.previousElementSibling : where === "afterend" ? el.nextElementSibling : card.isConnected ? card : null;
  // moving it would drop the focus of someone who is typing in it
  if (there !== card && !(card.isConnected && card.contains(document.activeElement))) el.insertAdjacentElement(where, card);
  return card;
}

/** The features with a row in the card. The first one looks after the card for all of them; when it stops, the next one does. */
const users = new Set<Ctx>();
function tend(ctx: Ctx): void {
  unseen(ctx, WAIT, 15_000);
  // the chart gets 5 s from the facts and from the load: when its data don't come, it spins on for good
  const show = unseen(ctx, "#asset-resale-data-container:has(.price-chart-spinner)~#rx-item", 15_000);
  let one = false;
  const both = () => { if (one) show(); one = true; }; // on a busy computer the facts are there long before the page has loaded
  void ctx.find(FACTS).then(() => ctx.after(5000, both)); afterLoad(ctx, 5000, both);
  // Roblox draws the resale part later than the rest: then the card moves up to it
  ctx.each("#asset-resale-data-container, #price-chart, #asset-resale-data-container :is(h1,h2,h3,h4)", () => { putCard(); });
}
export function itemRow(ctx: Ctx, row: ItemRow): HTMLElement {
  const host = h("div", { slot: row });
  if (!users.size) tend(ctx);
  users.add(ctx);
  ctx.undo(() => {
    const [first] = users;
    users.delete(ctx);
    const [next] = users;
    if (!next) { card?.remove(); card = null; } else if (first === ctx) tend(next);
  });
  ctx.place(host, { at: putCard, where: "last" });
  return host;
}
