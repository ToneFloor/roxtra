// The card beside a trade row while it is pointed at: both sides' items, Value and RAP, and three links. Reading a trade happens once, in the store.
// Nothing here accepts, declines or sends.
// Adapted from RoValra (GPL-3.0) src/content/features/trading/{tradePreview,tradeQuickActions}.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h } from "../../../core";
import { thumb } from "../../../core/lookups";
import { button, iconButton, mask, tip, use } from "../../../ui";
import { tooltip } from "../../../ui/float.shared";
import { iCopy, iDownload } from "../../../ui/icons";
import { playerLink } from "../rolimons/table";
import { detail, isKnown, known, price, robux, sidesOf, signed, values, verdict, VERDICT, myId, worthOf, type Trade, type TradeAsset, type View } from "./store.shared";

const CSS = `.tp{display:grid;gap:12px;width:288px}.tp-top{display:flex;justify-content:space-between;gap:12px}.tp-top>:first-child,.tp-it>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tp [data-verdict=win]{color:var(--rx-pos)}.tp [data-verdict=loss]{color:var(--rx-neg)}.tp section{display:grid;gap:4px}.tp header{display:flex;justify-content:space-between;gap:8px}
.tp-it{display:grid;grid-template-columns:36px minmax(0,1fr) auto;gap:8px;align-items:center}.tp-it>i{width:36px;height:36px;border-radius:var(--rx-r1);overflow:hidden;background:var(--rx-surface-3)}.tp-it img{display:block;width:100%;height:100%}
.tp-do{display:flex;align-items:center;gap:4px;padding-top:8px;border-top:1px solid var(--rx-line)}.tp-do:empty{display:none}.tp-do>:first-child{margin-left:-12px}`;

/** The foot of the card: links to this partner, the trade's id, and its proof picture. */
function quick(ctx: View, t: Trade): HTMLElement {
  use(CSS);
  const link = (label: string, href: string) => { const el = button({ label, href, kind: "quiet", size: "s" }).el; el.setAttribute("target", "_blank"); el.setAttribute("rel", "noopener noreferrer"); return el; };
  const say = (text: string, kind: "good" | "bad") => void import("../../../ui/toast.shared").then((m) => m.toast({ text, kind }));
  const copy = iconButton({ icon: iCopy, label: "Copy trade ID", kind: "quiet", size: "s", onPress: () => void navigator.clipboard.writeText(String(t.id)).then(() => say("Trade ID copied", "good"), () => say("Couldn't copy", "bad")) });
  const save = t.list === "Completed" && ctx.get("trades.proof") && iconButton({ icon: iDownload, label: "Save proof picture", kind: "quiet", size: "s", onPress: () => import("./proofPicture").then((m) => m.saveProof(ctx, t, save as ReturnType<typeof iconButton>)) });
  return h("div", { class: "tp-do" }, ctx.get("trades.quick") && [link("Profile", `/users/${t.user.id}/profile`), link("New trade", `/users/${t.user.id}/trade`), link("Rolimons", playerLink(t.user.id)), copy.el], save && save.el);
}

function card(ctx: View, t: Trade): HTMLElement | "" {
  const s = verdict(ctx, t.shown), sides = t.shown && sidesOf(t.shown, myId());
  if (!s || !sides) return "";
  const item = (a: TradeAsset) => {
    const box = h("i"), worth = s.basis === "value" ? worthOf(a) : a.recentAveragePrice, name = `${a.name || `Item ${a.assetId}`}${a.serialNumber && ctx.get("trades.showSerials") ? ` #${a.serialNumber.toLocaleString("en-US")}` : ""}`;
    void thumb(ctx, "assets", a.assetId).then((src) => { if (src) box.append(h("img", { src, alt: "" })); }, () => {});
    return h("div", { class: "tp-it" }, box, tip(h("span", null, name), "trades", name), h("b", { class: "num" }, worth ? robux(worth) : "No price"));
  };
  const side = (name: string, items: TradeAsset[], x: typeof s.give, total: number, rap: number) => h("section", null, h("header", null, h("span", { class: "muted" }, name), h("b", { class: "num" }, known(total, (s.basis === "value" ? x.unknownValue : x.unknownRap) || x.unknownRobux))),
    s.basis === "value" && h("div", { class: "small muted num" }, `RAP ${known(rap, x.unknownRap || x.unknownRobux)}`), items.map(item), x.unknownRobux ? h("div", { class: "small" }, "Robux amount not readable") : x.robux > 0 && h("div", { class: "small num" }, `Includes ${robux(x.robuxNet)}${x.robuxNet !== x.robux ? " after the 30% fee" : ""}`));
  return mask(h("div", { class: "tp" }, h("div", { class: "tp-top" }, h("h3", null, t.user.displayName || t.user.name), h("b", { class: "num", "data-verdict": s.verdict }, s.verdict === "unknown" ? VERDICT.unknown : signed(s.diff, s.diffPct))),
      side("You give", sides.mine.userAssets, s.give, s.giveTotal, s.giveRapTotal), side("You get", sides.theirs.userAssets, s.get, s.getTotal, s.getRapTotal), quick(ctx, t)), "trades");
}

/** From now on `row` opens the card of the trade that `find` gives, this time included when the pointer is on it. */
export function peek(ctx: View, row: HTMLElement, find: () => Trade | null): void {
  let busy = false;
  const again = () => { if (row.matches(":hover")) row.dispatchEvent(new PointerEvent("pointerenter", { pointerType: "mouse" })); };
  /** The partner's own link opens the player card instead: never two cards over the list. */
  const onName = () => ctx.get("peek.enabled") && !!row.querySelector("a[href*='/users/']:is(:hover,:focus-visible)");
  row.addEventListener("pointerover", (e) => { if (e.pointerType !== "touch") row.dispatchEvent(new PointerEvent(onName() ? "pointerleave" : "pointerenter", { pointerType: "mouse" })); });
  tooltip(row, () => {
    const t = ctx.signal.aborted || onName() ? null : find();
    if (!t) return "";
    const ready = t.shown && (values.state !== "ok" || t.shown.offers.every((o) => o.userAssets.every((a) => isKnown(a.assetId)))) && verdict(ctx, t.shown);
    if (ready) return card(ctx, t);
    if (!busy) {
      busy = true;
      void (t.shown ? Promise.resolve() : detail(ctx, t)).then(() => price(ctx, t.shown?.offers.flatMap((o) => o.userAssets.map((a) => a.assetId)) ?? [])).catch(() => {}).finally(() => { busy = false; if (verdict(ctx, t.shown)) again(); });
    }
    return "";
  }, { card: "Trade" });
  ctx.signal.addEventListener("abort", () => row.dispatchEvent(new FocusEvent("blur"))); // switched off while open: the card goes too
  again();
}
