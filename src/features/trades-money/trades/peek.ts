// The card beside a trade in a list: both sides, without opening it. Only to look at, plus three links.
import { h } from "../../../core";
import { thumb } from "../../../core/lookups";
import { button, iconButton, mask, tip, use } from "../../../ui";
import { tooltip } from "../../../ui/float.shared";
import { iCopy, iDownload } from "../../../ui/icons";
import { playerLink } from "../rolimons/table";
import { detail, known, myId, price, robux, sidesOf, signed, VERDICT, verdict, worthOf, type Side, type Trade, type TradeAsset, type TradeDetail, type View } from "./store.shared";

const CSS = `
.tp{width:300px;max-width:calc(100vw - 60px);display:grid;gap:12px}.tp-line{display:flex;align-items:center;gap:8px}.tp-line>:first-child{flex:1;min-width:0}
.tp-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.tp-result{font-weight:700;color:var(--rx-text-strong)}.tp-result[data-verdict=win]{color:var(--rx-pos)}.tp-result[data-verdict=loss]{color:var(--rx-neg)}
.tp-side{display:grid;gap:4px}.tp-rap{text-align:end}.tp-item>.tp-pic{flex:none;width:32px;height:32px;border-radius:var(--rx-r1);background:var(--rx-surface-3);overflow:hidden}.tp-pic img{width:100%;height:100%}.tp-item .tp-name{flex:1;min-width:0}
.tp-foot{display:flex;flex-wrap:wrap;padding-top:12px;border-top:1px solid var(--rx-line)}.tp-foot>a.k-s{padding:0 8px}.tp-foot>:first-child{margin-inline-start:-8px}.tp-foot>:last-child{margin-inline-end:-8px}`;
const LINK = 'a[href*="/users/"]';

/** From now on `row` opens the card of the trade that `find` gives at that moment. Call it once per row. */
export function peek(ctx: View, row: HTMLElement, find: () => Trade | null): void {
  let ready: Trade | null = null, reading = false, missed = false;
  // the player card opens on the partner's own link
  const onLink = () => ctx.get("peek.enabled") && !!row.querySelector(`${LINK}:hover,${LINK}:focus-visible`);
  const wake = () => row.dispatchEvent(new PointerEvent("pointerenter", { pointerType: "mouse" })), close = () => row.dispatchEvent(new FocusEvent("blur"));

  tooltip(row, () => {
    const t = ctx.signal.aborted ? null : find();
    if (!t || onLink()) return "";
    const s = ready === t && t.shown ? card(ctx, t, t.shown) : null;
    missed = !s;
    return s ?? "";
  }, { card: "Trade" });

  /** Once per visit of the pointer: a trade or a value that can't be read is not asked for in a circle. */
  async function prepare(again = true): Promise<void> {
    const t = ctx.signal.aborted || reading ? null : find();
    if (!t) return;
    reading = true;
    if (again) missed = false; // else a card was asked for while the first one was read
    try {
      if (!t.shown) await detail(ctx, t);
      if (t.shown) {
        await price(ctx, t.shown.offers.flatMap((o) => o.userAssets.map((a) => a.assetId))).catch(() => {}); // without it the card shows a gap
        ready = t;
        if (missed && !ctx.signal.aborted && row.matches(":hover,:focus-visible")) wake();
      }
    } catch { /* nothing opens; the next visit asks again */ } finally { reading = false; }
    if (again && find() !== t && row.matches(":hover,:focus-visible")) await prepare(false); // the row got another trade meanwhile
  }
  const o = { signal: ctx.signal, passive: true };
  row.addEventListener("pointerenter", (e) => { if (e.isTrusted && e.pointerType !== "touch") void prepare(); }, o);
  row.addEventListener("focus", () => { if (row.matches(":focus-visible")) void prepare(); }, o);
  row.addEventListener("pointerover", (e) => {
    if (onLink()) close();
    else if (e.pointerType !== "touch" && e.relatedTarget instanceof Element && row.contains(e.relatedTarget) && e.relatedTarget.closest(LINK)) wake();
  }, o);
  row.addEventListener("focusin", () => { if (onLink()) close(); }, o);
  ctx.signal.addEventListener("abort", close, { once: true });
  if (row.matches(":focus-visible") || (matchMedia("(hover:hover)").matches && row.matches(":hover"))) { void prepare(); wake(); }
}

function card(ctx: View, t: Trade, d: TradeDetail): HTMLElement | null {
  const s = verdict(ctx, d), sides = sidesOf(d, myId());
  if (!s || !sides) return null;
  use(CSS);
  const value = s.basis === "value";
  const item = (a: TradeAsset) => {
    const pic = h("span", { class: "tp-pic" }), name = a.name || `Item ${a.assetId}`, worth = (value ? worthOf(a) : a.recentAveragePrice) || 0;
    void thumb(ctx, "assets", a.assetId).then((src) => { if (src) pic.append(h("img", { src, alt: "" })); }).catch(() => {}); // the square stays
    return h("div", { class: "tp-line tp-item small" }, pic, tip(h("span", { class: "tp-name" }, name), "trades", name), ctx.get("trades.showSerials") && a.serialNumber ? h("span", { class: "muted num" }, `#${a.serialNumber}`) : null, h("span", { class: "num" }, worth ? robux(worth) : "No price"));
  };
  const side = (name: string, sum: Side, total: number, items: TradeAsset[]) => h("div", { class: "tp-side" },
    h("div", { class: "tp-line" }, h("span", null, name), h("b", { class: "num" }, known(total, (value ? sum.unknownValue : sum.unknownRap) || sum.unknownRobux))),
    value && h("div", { class: "tp-rap small muted num" }, `RAP ${known(sum.rap + sum.robuxNet, sum.unknownRap || sum.unknownRobux)}`),
    items.map(item),
    sum.unknownRobux ? h("div", { class: "small muted" }, "Robux amount not readable") : sum.robux > 0 && h("div", { class: "small muted num" }, `Includes ${robux(sum.robuxNet)}${sum.robuxNet !== sum.robux ? " after the 30% fee" : ""}`));

  const foot: HTMLElement[] = [], id = t.user.id;
  if (ctx.get("trades.quick")) {
    for (const [label, href] of [["Profile", `/users/${id}/profile`], ["New trade", `/users/${id}/trade`], ["Rolimons", playerLink(id)]] as const) {
      const b = button({ label, href, size: "s", kind: "quiet" });
      b.el.setAttribute("target", "_blank"); b.el.setAttribute("rel", "noopener noreferrer");
      foot.push(b.el);
    }
    foot.push(iconButton({ label: "Copy trade ID", icon: iCopy, size: "s", onPress: () => void copy(String(t.id)) }).el);
  }
  if (t.list === "Completed" && ctx.get("trades.proof")) {
    const b = iconButton({ label: "Save proof picture", icon: iDownload, size: "s", onPress: () => void import("./proofPicture").then((m) => m.saveProof(ctx, t, b)).catch(() => {}) });
    foot.push(b.el);
  }
  return mask(h("div", { class: "tp" },
    h("div", { class: "tp-line" }, h("b", { class: "tp-name" }, t.user.displayName || t.user.name), h("span", { class: "tp-result num", "data-verdict": s.verdict }, s.verdict === "unknown" ? VERDICT.unknown : signed(s.diff, s.diffPct))),
    side("You give", s.give, s.giveTotal, sides.mine.userAssets), side("You get", s.get, s.getTotal, sides.theirs.userAssets),
    foot.length > 0 && h("div", { class: "tp-foot" }, foot)), "trades");
}

async function copy(id: string): Promise<void> {
  const ok = await navigator.clipboard.writeText(id).then(() => true, () => false), { toast } = await import("../../../ui/toast.shared");
  toast(ok ? { text: "Trade ID copied", kind: "good" } : { text: "Couldn't copy", kind: "bad" });
}
