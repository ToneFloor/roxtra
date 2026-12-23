// How a look is drawn, wherever it is shown: item tiles in groups, cost, colours, pictures that load when they are near the screen.
import { h, report } from "../../core";
import { back, passes } from "../../core/again";
import { robux } from "../../core/format";
import { item as itemRow, thumb, type ThumbKind } from "../../core/lookups";
import { button, icon } from "../../ui";
import { failed, skeleton, swap } from "../../ui/flow.shared";
export { failed, waitText } from "../../ui/flow.shared";
import { iCopy, iEyeOff } from "../../ui/icons";
import { classify, costBreakdown, costLabel, isBodyPart, summarizeCost, type PriceInfo } from "./look/cost";
import { colorList, groupAssets } from "./look/groups";
import { catalogUrl } from "./look/text";
import type { Colors, WAsset } from "./look/types";
import type { Life } from "./net";

export const VIEW_CSS = `
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:var(--rx-s3)}
.grid.wide{grid-template-columns:repeat(auto-fill,minmax(144px,1fr))}
.tile{position:relative;display:block;min-width:0;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:start;text-decoration:none;cursor:pointer}
.pic{display:block;position:relative;aspect-ratio:1;overflow:hidden;border-radius:var(--rx-rp);background:var(--rx-surface-3)}
.pic img{display:block;width:100%;height:100%;object-fit:contain;opacity:0;transition:opacity var(--rx-dur-2) var(--rx-ease)}
.pic img.on{opacity:1}.pic>.none{position:absolute;inset:0;display:grid;place-items:center;color:var(--rx-text-muted)}
.tile:is(:hover,:focus-visible) .pic{box-shadow:inset 0 0 0 2px var(--rx-emph)}
.tile .name{display:block;margin-top:var(--rx-s1);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rx-text-strong)}
.group{margin-top:var(--rx-s5)}.group>h3{margin:0 0 var(--rx-s2)}
.row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--rx-s2)}
.dots{display:flex;gap:6px}.dots i{width:20px;height:20px;border-radius:50%;box-shadow:inset 0 0 0 1px var(--rx-line-strong)}
.cost b{font:700 20px/26px var(--rx-font)}
.stack{display:grid;gap:var(--rx-s3);align-content:start}
.err{color:var(--rx-neg)}.ok{color:var(--rx-pos)}`;

/** Out of sight and out of reach, but still laid out. Not `visibility`: every root of the kit starts afresh, so a 3D model inside would stay in sight. */
export function away(el: HTMLElement, on: boolean): void { el.style.opacity = on ? "0" : ""; el.inert = on; }
// ── pictures ──
const waiting = new WeakMap<Element, () => void>(); // weak, like the observer: a tile that was scrolled away and dropped goes with its picture
let io: IntersectionObserver | undefined;
/** Runs once, when `el` is almost on screen. */
export function whenNear(life: Life, el: Element, run: () => void): void {
  io ??= new IntersectionObserver((es) => { for (const { target, isIntersecting } of es) if (isIntersecting) { io!.unobserve(target); const go = waiting.get(target); waiting.delete(target); go?.(); } }, { rootMargin: "240px" });
  waiting.set(el, () => { if (!life.signal.aborted) run(); });
  io.observe(el);
}
/** Roblox has no picture (it blocks some outfits), so the tile must not look as if it still loads. */
export const noPicture = (box: HTMLElement): void => { if (!box.querySelector(".none")) box.append(h("span", { class: "none", title: "Roblox has no picture of this" }, icon(iEyeOff))); };
/** `now`: for a few in a small scrolling box, where "almost on screen" can't be seen. */
export function picture(life: Life, kind: ThumbKind, id: number | string, size = "150x150", alt = "", now = false): HTMLElement {
  const img = h("img", { alt, decoding: "async" }), box = h("span", { class: "pic" }, img);
  img.addEventListener("load", () => img.classList.add("on"), { once: true });
  const load = () => { thumb(life, kind, id, size).then((src) => { if (src) img.src = src; else noPicture(box); }, (e: unknown) => { if (passes(e)) back(load, life.signal); }); };
  if (now) load(); else whenNear(life, box, load);
  return box;
}

// ── prices ──
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
/** Roblox's catalog row, only the fields cost.ts knows, each checked. */
export function toPrice(r: Readonly<Record<string, unknown>>): PriceInfo {
  const list = r["itemRestrictions"], put = <K extends keyof PriceInfo>(k: K, v: PriceInfo[K] | undefined) => (v === undefined ? {} : { [k]: v });
  return { ...put("price", num(r["price"])), ...put("lowestPrice", num(r["lowestPrice"])), ...put("lowestResalePrice", num(r["lowestResalePrice"])),
    ...put("name", typeof r["name"] === "string" ? r["name"] : undefined), ...put("priceStatus", typeof r["priceStatus"] === "string" ? r["priceStatus"] : undefined),
    ...put("isOffSale", typeof r["isOffSale"] === "boolean" ? r["isOffSale"] : undefined), ...put("itemRestrictions", Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : undefined) };
}
/** Prices of the items Roblox answers for. Rejects when it could not be asked. */
export async function pricesOf(life: Life, ids: readonly number[]): Promise<Map<number, PriceInfo>> {
  const rows = await Promise.all([...new Set(ids)].map(async (id) => [id, await itemRow(life, `Asset:${id}`)] as const));
  return new Map(rows.flatMap(([id, r]) => (r ? [[id, toPrice(r)] as const] : [])));
}
const priceText = (d?: PriceInfo): string => {
  const { kind, price } = classify(d);
  return kind === "free" ? "Free" : kind === "unknown" ? "" : price === null ? (kind === "limited" ? "Limited, none for sale" : "Off sale") : (kind === "limited" ? "Limited · " : "") + robux(price);
};

// ── a look ──
export function itemTile(life: Life, a: WAsset): HTMLElement {
  return h("a", { class: "tile", href: catalogUrl(a.id), target: "_blank", rel: "noopener", title: a.name, "data-id": a.id },
    picture(life, "assets", a.id), h("span", { class: "name" }, a.name), h("span", { class: "small muted" }, a.assetType.name));
}
export const colorDots = (c: Colors): HTMLElement => h("span", { class: "dots", role: "img", "aria-label": "Body colors" }, colorList(c).map((x) => h("i", { title: `${x.label} ${x.hex}`, style: { background: x.hex } })));
/** The items in groups. `price()` fills the prices in when they are known. */
export function itemGroups(life: Life, assets: readonly WAsset[]): { el: HTMLElement; price(d: ReadonlyMap<number, PriceInfo>): void } {
  const el = h("div", null, groupAssets(assets).map((g) => h("section", { class: "group" }, h("h3", null, `${g.title} (${g.items.length})`), h("div", { class: "grid" }, g.items.map((a) => itemTile(life, a))))));
  return { el, price(d) {
    for (const t of el.querySelectorAll<HTMLElement>(".tile")) {
      const text = priceText(d.get(Number(t.dataset["id"]))), line = t.querySelector(".small");
      if (text && line) line.textContent = text;
    }
  } };
}
/** What it costs, or why we can't say. Streamer mode leaves it: everybody can add it up. */
export function costBox(life: Life, assets: readonly WAsset[], o: { prices: boolean; onPrices?(d: ReadonlyMap<number, PriceInfo>): void }): HTMLElement {
  const box = h("div", { class: "cost", role: "status" });
  if (!o.prices) { box.append(h("p", { class: "small muted" }, "Prices are off. Turn on \"Item prices\" in the ROXTRA settings to see what this costs.")); return box; }
  const ask = () => {
    box.replaceChildren(skeleton("text", { count: 2, width: 200 }));
    pricesOf(life, assets.filter((a) => !isBodyPart(a)).map((a) => a.id)).then((d) => {
      const s = summarizeCost(assets, d);
      void swap(box, h("div", null, h("b", { class: "num" }, costLabel(s) || "Price unknown"), h("div", { class: "small muted" }, costBreakdown(s)),
        s.counts.limited ? h("div", { class: "small muted" }, "Limiteds count at their lowest resale price.") : null), { from: "fade" });
      o.onPrices?.(d);
    }, (e: unknown) => { if (!life.signal.aborted) box.replaceChildren(failed("Couldn't load prices.", e, ask)); });
  };
  ask();
  return box;
}

// ── small things ──
export const CUBE = "M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5";
/** False when the browser said no. */
export async function copyText(text: string): Promise<boolean> {
  try { await Promise.race([navigator.clipboard.writeText(text), new Promise((_, no) => setTimeout(() => no(new Error("no answer")), 1500))]); return true; } catch { /* the old way */ }
  const ta = h("textarea", { style: { position: "fixed", opacity: "0" } });
  ta.value = text; document.body.append(ta); ta.select();
  try { return document.execCommand("copy"); } catch (e) { report("avatar copy", e); return false; } finally { ta.remove(); }
}
/** A button that says for a moment that it worked. */
export function copyButton(label: string, text: () => string | Promise<string>): HTMLElement {
  const b = button({ label, icon: iCopy, kind: "quiet", size: "s", onPress: () => { void (async () => {
    const ok = await Promise.resolve(text()).then(copyText, () => false);
    b.set({ label: ok ? "Copied" : "Copy failed" });
    setTimeout(() => b.set({ label }), 1500);
  })(); } });
  return b.el;
}
