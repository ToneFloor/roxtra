// Point at a Robux price: what it is worth in real money. Loaded by the first hover on a price, and off by default. What streamer mode
// masks can't be pointed at, so it gets no tip.
import { hides, type Feature, type Start } from "../../../core";
import { parseRobuxAmount } from "../money/fiat";
import { amountTips } from "./amountTips";
import { worthText } from "./worth";

const PRICE = ".text-robux-lg,.text-robux-tile,.text-robux,#nav-funds-balance", ICON = ".icon-robux-16x16,.icon-robux-gray-16x16";
export const feature: Feature = { on: "money.mode", pages: "*", when: { hover: "[class*=-robux]" } }; // short: this line is in the file every page loads
export const start: Start = (ctx) => amountTips(ctx, (el) => {
  const direct = el.closest<HTMLElement>(PRICE), next = direct ? null : el.closest(ICON)?.nextElementSibling;
  return direct ?? (next instanceof HTMLElement && next.matches(PRICE) ? next : null);
}, (el) => {
  const n = parseRobuxAmount(el.textContent);
  return !n || (hides("robux") && el.id === "nav-funds-balance") ? "" : worthText(ctx, n);
});
