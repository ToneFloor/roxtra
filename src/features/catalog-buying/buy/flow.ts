// What happens after a press on Buy: check, ask, pay, say what happened. The gate decides everything about money; this only talks.
import type { Ctx } from "../../../core";
import { dateTime, robux } from "../../../core/format";
import { thumb } from "../../../core/lookups";
import { button, h, mask, type Child } from "../../../ui";
import { rollingNumber, skeleton, swap } from "../../../ui/flow.shared";
import { toast } from "../../../ui/toast.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { plusQuote, plusTier } from "../../trades-money/public";
import { payments } from "../public";
import { itemPath } from "./offer";
import type { Checked, Offer, PayResult, Payment, Ref } from "./types";
import { summary, type Summary } from "./words";

export type Said = "Owned" | "Off sale" | "Not confirmed" | null;

const CSS = `.b-top{display:flex;gap:12px;align-items:center;margin-bottom:16px}.b-pic{flex:none;width:72px;height:72px;border-radius:var(--rx-r2);background:var(--rx-hover);overflow:hidden}.b-pic img{display:block;width:100%;height:100%;object-fit:contain}
.b-name{font-weight:600;font-size:16px;line-height:22px;color:var(--rx-text-strong);overflow-wrap:anywhere}
.b-rows{display:grid;grid-template-columns:1fr auto;gap:8px 16px;align-items:baseline;margin:0}.b-rows dt{color:var(--rx-text-muted)}.b-rows dd{margin:0;text-align:right;font-weight:600;color:var(--rx-text-strong);font-variant-numeric:tabular-nums}
.b-rows .b-price{font-size:20px;line-height:26px}.b-rows .b-short{color:var(--rx-neg)}.b-note{margin-top:12px}`;

/** Roblox's own picture for this id, never the one on the card: the page could swap that. */
function picture(ctx: Ctx, o: Ref): HTMLElement {
  const box = h("div", { class: "b-pic" }, skeleton("box", { height: 72 }));
  thumb(ctx, o.kind === "Bundle" ? "bundles/thumbnails" : "assets", o.id).then((src) => { if (src) void swap(box, h("img", { class: "rx-qb-img", src, alt: "" })); else box.replaceChildren(); }, () => box.replaceChildren());
  return box;
}
function details(ctx: Ctx, o: Offer, balance: number, s: Summary): Child {
  const after = s.after === null ? null : rollingNumber(balance, robux);
  if (after) requestAnimationFrame(() => after.set({ value: balance - o.price }));
  const line = (label: string, value: Child, cls = "", secret = false): Child => { const dd = h("dd", { class: cls }, value); return [h("dt", null, label), " ", secret ? mask(dd, "robux") : dd, " "]; };
  return [h("style", null, CSS),
    h("div", { class: "b-top" }, picture(ctx, o), h("div", null, h("div", { class: "b-name" }, o.name), o.sellerName ? h("div", { class: "muted" }, `By ${o.sellerName}`) : null)),
    h("dl", { class: "b-rows" }, line("Price", s.price, "b-price"), s.plus ? line("With Plus", s.plus.replace(/ with Plus.*/, "")) : null, line("Your balance", s.balance, "", true),
      after ? line("Balance after", after.el, "", true) : line("You need", `${robux(s.short)} more`, "b-short", true)),
    s.plus ? h("p", { class: "b-note muted small" }, `Plus: ${s.plus}. The purchase is sent at the full price above; Roblox refuses it if the price it charges differs.`) : null];
}
async function plus(ctx: Ctx, price: number): Promise<{ plus: number; pct: number; assumed: boolean } | null> {
  if (!ctx.get("buy.plusPrice") || !price) return null;
  const tier = await plusTier(ctx).catch(() => null), q = tier && plusQuote({ price, tier });
  return q ? { plus: q.plus, pct: q.pct, assumed: tier.assumed } : null;
}

/** An earlier payment without a clear answer. Looking again only reads. "again": the user says it did not go through. */
function unclear(ctx: Ctx, viewer: number, p: Payment): Promise<"bought" | "again" | null> {
  return new Promise((resolve) => {
    let end: "bought" | "again" | null = null, looking: Promise<void> | null = null;
    const note = h("p", { class: "b-note", role: "status" });
    const look = button({ label: "Check again", kind: "primary", onPress: () => looking = again() });
    const again = async () => {
      look.set({ busy: true });
      const r = await payments(ctx).then((g) => g.recheck(viewer, p)).catch(() => "unreadable" as const);
      look.set({ busy: false });
      if (r === "bought") { end = r; d.close(); return; }
      void swap(note, r === "no" ? "Roblox says you don't own it. That can still change for a minute or two." : "Couldn't read it. Look at your transactions.");
    };
    const d = openDialog({ title: "Did this go through?", size: "s", closed: true, css: CSS, signal: ctx.signal, onClose: () => { if (end) resolve(end); else void Promise.resolve(looking).then(() => resolve(end)); }, body: [ // closed while it looks: the payment may settle, so its answer still counts
      h("p", null, h("b", null, p.name ?? "This item"), `${p.price === null ? "" : ` for ${p.price ? robux(p.price) : "free"}`}, sent ${dateTime(p.at)}. Roblox gave no clear answer, so it isn't sent again by itself.`), note],
      actions: [button({ label: "It did not go through", kind: "quiet", onPress: () => { end = "again"; d.close(); } }).el, button({ label: "Transactions", href: "/transactions" }).el, look.el] });
  });
}
/** "Did not go through" is only the user's word: Buy starts again from the check, and the second try reuses the first one's key. */
export async function purchase(ctx: Ctx, ref: Ref, label: (text: string | null) => void): Promise<Said> {
  const bad = (text: string) => { toast({ text, kind: "bad", ms: 8000 }); return null; };
  let gate;
  label("Checking…"); // until our question stands. Whoever called takes the word off again
  try { gate = await payments(ctx); } catch (e) { return bad(e instanceof Error ? e.message : "Couldn't load buying. Nothing was bought."); }
  let again: Payment | undefined, c: Checked;
  for (;;) {
    c = await gate.check(ref, again ? { again } : {});
    if (ctx.signal.aborted) return null;
    if (c.ok || c.reason !== "open" || !c.payment) break;
    const viewer = c.viewer, p = c.payment, said = viewer ? await unclear(ctx, viewer, p) : null;
    if (said === "bought") { spent(); toast({ text: `It went through: you own ${p.name ?? "it"}.`, kind: "good" }); return "Owned"; }
    if (said !== "again" || again) return "Not confirmed";
    again = p;
  }
  if (!c.ok) {
    if (c.reason === "owned") { toast({ text: c.message }); return "Owned"; }
    if (c.reason === "limited") { location.assign(itemPath(ref.kind, ref.id)); return null; }
    bad(c.message);
    return c.reason === "offsale" ? "Off sale" : null;
  }
  const { offer, order, balance } = c, q = await plus(ctx, offer.price), s = summary({ price: offer.price, balance, plus: q }), thing = offer.kind === "Bundle" ? "bundle" : "item";
  if (ctx.signal.aborted) return null;
  label(null);
  if (s.after === null) {
    const enough = !!q && balance >= q.plus; // Roblox may take the Plus price there; we can't promise it here
    if (await confirm({ signal: ctx.signal, title: "Not enough Robux", body: details(ctx, offer, balance, s), confirm: enough ? "Open item page" : "Get Robux", cancel: "Close" })) location.assign(enough ? itemPath(ref.kind, ref.id) : "/upgrades/robux");
    return null;
  }
  const yes = await confirm({ signal: ctx.signal, title: `${offer.price ? "Buy" : "Get"} ${thing}?`, body: details(ctx, offer, balance, s), confirm: offer.price ? `Buy for ${s.price}` : "Get for free" });
  if (!yes) return null;
  label("Buying…");
  return tell(ref, offer, await gate.pay(order, again ? { again } : {}));
}
/** Roblox's own top bar reads the balance again. */
export const spent = (): void => { window.dispatchEvent(new CustomEvent("navigation-update-user-currency")); };
function tell(ref: Ref, o: Offer, r: PayResult): Said {
  switch (r.kind) {
    case "bought":
      spent();
      toast({ text: `${o.price ? `Bought ${o.name} for ${robux(o.price)}.` : `Got ${o.name}.`}${r.pending ? " Roblox is still finishing it." : ""}`, kind: "good" });
      return "Owned";
    case "refused":
      toast({ text: r.message, kind: r.owned ? "info" : "bad", ms: 8000, ...(r.openPage ? { action: { label: "Open item page", onPress: () => location.assign(itemPath(ref.kind, ref.id)) } } : {}) });
      return r.owned ? "Owned" : null;
    default:
      toast({ text: r.message, kind: "bad", ms: 0, action: { label: "Transactions", onPress: () => location.assign("/transactions") } });
      return "Not confirmed";
  }
}
