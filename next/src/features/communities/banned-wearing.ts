// What a banned player is wearing: the avatar in 3D, built by Roblox from the item list, and the items themselves.
import { h, type Ctx } from "../../core";
import { item } from "../../core/lookups";
import { button } from "../../ui";
import { badge, chip, collapse, emptyState, skeleton, swap } from "../../ui/flow.shared";
import { asAvatar3dError, classify, colorList, failNote, formatRobux, groupAssets, loadViewer, lookToV2, renderBody, wornLook, type Look, type PriceInfo, type WAsset } from "../avatar/public";
import { isAbort, sorry } from "./api";
import type { Account } from "./banned";
import { grid, tile } from "./banned-cards";
import { picture } from "./picture";

const ALL = "All";
/** Roblox's editor has one Clothing category, layered clothes included. */
export function categories(items: readonly WAsset[]): Map<string, WAsset[]> {
  const out = new Map<string, WAsset[]>([[ALL, [...items]]]);
  for (const g of groupAssets(items)) { const name = g.title === "Layered clothing" ? "Clothing" : g.title; out.set(name, [...(out.get(name) ?? []), ...g.items]); }
  return out;
}
const priceText = (d: PriceInfo | null): string => {
  const { kind, price } = classify(d);
  return kind === "limited" ? `Limited${price === null ? "" : ` ${formatRobux(price)}`}` : kind === "free" ? "Free" : kind === "offsale" ? "Off sale" : price === null ? "" : formatRobux(price);
};

export async function wearing(ctx: Ctx, at: HTMLElement, who: Account): Promise<void> {
  at.dataset.rxSection = "wearing";
  const title = (...tools: (HTMLElement | null)[]) => h("div", { class: "bar top" }, h("h2", null, "Currently Wearing"), ...tools);
  let look: Look;
  try { look = await wornLook(ctx, who.id); } catch (e) {
    if (isAbort(e) || ctx.signal.aborted) return;
    const again = button({ label: "Try again", size: "s", onPress: () => { void swap(at, skeleton("box", { height: 360 })); void wearing(ctx, at, who); } });
    void swap(at, [title(), emptyState({ title: "Could not load what they are wearing", text: sorry(e, "their avatar"), action: again.el })]);
    return;
  }
  const { assets } = look;
  if (!assets.length) { void swap(at, [title(), h("p", { class: "muted" }, "They are wearing no items.")]); return; }

  const copy = button({ label: "Copy item list", size: "s", onPress: () => {
    navigator.clipboard.writeText(assets.map((a) => `${a.name} [${a.assetType.name}] https://www.roblox.com/catalog/${a.id}`).join("\n")).then(() => copy.set({ label: "Copied" }), () => copy.set({ label: "Not copied" }));
    ctx.after(1500, () => copy.set({ label: "Copy item list" }));
  } });
  const dots = look.colors && h("span", { class: "dots", role: "img", "aria-label": "Body colours" }, ...colorList(look.colors).map((c) => h("i", { title: `${c.label} ${c.hex}`, style: { background: `#${c.hex.replace("#", "")}` } })));
  const note = h("p", { class: "small muted", role: "status" }, "Building this avatar in 3D from its items…"), view = h("div", { class: "view" });

  const by = categories(assets), row = (a: WAsset) => {
    const t = tile({ href: `/catalog/${a.id}/-`, pic: picture(ctx, "assets", a.id, a.name, 120), name: a.name, sub: "", square: true });
    if (ctx.get("profile.prices")) void item(ctx, `Asset:${a.id}`).then((d) => { t.set(a.name, priceText(d as PriceInfo | null)); }, () => {}); // no price is no claim
    return t.el;
  };
  const items = grid<WAsset>(ctx, { title: "Items", first: 12, minWidth: 132, height: 172, key: (a) => String(a.id), row }, assets);
  ctx.watch(["profile.prices"], items.refresh);
  const chips = [...by].map(([name, l]) => ({ name, c: chip({ label: name, count: l.length, pressed: name === ALL, onPress: () => { for (const x of chips) x.c.set({ pressed: x.name === name }); items.items(l); } }) }));
  void swap(at, [title(look.type && badge(look.type), dots, copy.el), note, view, h("div", { class: "bar" }, ...chips.map((x) => x.c.el)), items.el]);

  try {
    const { mountViewer } = await loadViewer();
    if (ctx.signal.aborted) return;
    await mountViewer(ctx, view, renderBody(lookToV2(look))).ready;
    note.textContent = "Rebuilt by Roblox from this player's current items. Their own picture is blocked.";
  } catch (e) {
    if (ctx.signal.aborted) return;
    const why = asAvatar3dError(e); // signed out, no WebGL, or Roblox is busy: the items stay
    note.textContent = failNote(why.kind, why.retryAfter);
    void collapse(view, false);
  }
}
