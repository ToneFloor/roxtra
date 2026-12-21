// Point at the balance in the top bar: the exact number, and what it is worth when that is on. Loaded by the first hover, asked then.
import { hides, type Feature, type Start } from "../../../core";
import { robux } from "../money/format";
import { parseRobuxAmount } from "../money/fiat";
import { viewer, whoIs } from "../net";
import { balance } from "../transactions/api";
import { amountTips } from "./amountTips";
import { worthText } from "./worth";

const BALANCE = "#navbar-robux,#nav-robux-amount,#rx-navbal,#nav-robux-balance";
export const feature: Feature = { on: { any: ["ui.robuxExact", "money.mode"] }, pages: "*", when: { hover: "[id*=-robux]" } }; // short: this line is in the file every page loads
export const start: Start = (ctx) => amountTips(ctx, (el) => { const b = el.closest<HTMLElement>(BALANCE); return b && (b.closest<HTMLElement>("button,a") ?? b); }, async (el) => {
  if (hides("robux")) return "";
  const uid = ctx.get("ui.robuxExact") ? viewer() ?? await whoIs(ctx) : null, n = uid ? await balance(ctx, uid).catch(() => null) : null;
  if (hides("robux") || (uid && (viewer() ?? uid) !== uid)) return ""; // switched on, or another account, while we asked
  const shown = n !== null ? { value: n, approx: false } : parseRobuxAmount((el.querySelector("#nav-robux-amount,#nav-robux-balance") ?? el).textContent), worth = shown ? await worthText(ctx, shown) : "";
  return [n !== null ? robux(n) : "", worth && n !== null ? `Worth ${worth}` : worth].filter(Boolean).join(". ");
});
