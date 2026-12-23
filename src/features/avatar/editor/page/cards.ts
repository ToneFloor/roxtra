// One card of any list: picture, name, a line under it, a tick when it is worn, and a small menu.
import { h, type Ctx } from "../../../../core";
import { robux } from "../../../../core/format";
import { iconButton } from "../../../../ui";
import { icon } from "../../../../ui";
import { openMenu } from "../../../../ui/float.shared";
import { iCheck, iMore } from "../../../../ui/icons";
import type { MenuItem } from "../../../../ui";
import { noPicture, picture, whenNear } from "../../view.shared";
import type { Editor } from "./app";
import type { Card } from "./lists";
import { allOn, isOn } from "./state";

const PICTURE = { Asset: "assets", Bundle: "bundles/thumbnails", Outfit: "users/outfits", Look: "looks" } as const;
export const cardPicture = (ctx: Ctx, c: Pick<Card, "kind" | "id">): HTMLElement => picture(ctx, PICTURE[c.kind], c.kind === "Look" ? String(c.id) : Number(c.id));
/** A picture our own 3D engine draws, for things Roblox has none of. */
export function drawnPicture(ctx: Ctx, draw: () => Promise<string | null>): HTMLElement {
  const img = h("img", { alt: "" }), box = h("span", { class: "pic" }, img);
  img.addEventListener("load", () => img.classList.add("on"), { once: true });
  whenNear(ctx, box, () => { draw().then((src) => { if (src) img.src = src; else noPicture(box); }, () => noPicture(box)); });
  return box;
}

export const worn = (e: Editor, c: Card): boolean => !e.store.ready ? false : c.kind === "Asset" ? isOn(e.store.doc, Number(c.id)) : allOn(e.store.doc, c.holds ?? []);
export const priceLine = (c: Card): string => c.expires ? leftOf(c.expires) : c.price === undefined ? "" : c.price === null ? c.offSale ? "Off sale" : "" : c.price === 0 ? "Free" : robux(c.price);
function leftOf(when: string): string {
  const ms = Date.parse(when) - Date.now();
  if (!Number.isFinite(ms)) return "";
  if (ms <= 0) return "Expired";
  const hours = Math.floor(ms / 3_600_000);
  return hours >= 48 ? `${Math.floor(hours / 24)} days left` : hours >= 1 ? `${hours} hours left` : "Less than an hour left";
}
export type CardOptions = { name: string; line?: string; on?: boolean; pic: HTMLElement; press(): void | Promise<unknown>; menu?: () => readonly (MenuItem | "line")[]; key?: string; hint?: string };
export function cardEl(e: Editor, o: CardOptions): HTMLElement {
  const main = h("button", { type: "button", class: "main", title: o.hint ?? o.name, "aria-pressed": o.on === undefined ? null : String(o.on) }, o.pic, h("span", { class: "tick" }, icon(iCheck)), h("span", { class: "name" }, o.name), h("span", { class: "sub small muted num" }, o.line || "\u00a0"));
  const el = h("div", { class: o.on ? "it on" : "it", "data-key": o.key ?? null }, main);
  /** What takes a moment, from the press or from the menu, shows on the card. Until it is over nothing else starts there. */
  const busy = () => el.hasAttribute("aria-busy"), hold = (r: void | Promise<unknown>): void => {
    if (!r) return;
    el.setAttribute("aria-busy", "true");
    r.catch((x: unknown) => e.oops("Couldn't load that.", x)).finally(() => el.removeAttribute("aria-busy"));
  };
  main.addEventListener("click", (ev) => { if (ev.isTrusted && !busy() && e.loaded()) hold(o.press()); });
  if (o.menu) { const m = o.menu, b = iconButton({ icon: iMore, label: `More for ${o.name}`, kind: "quiet", size: "s", onPress: () => { openMenu(b.el, { label: o.name, items: m().map((i) => i === "line" ? i : { ...i, disabled: busy(), onPress: (ev) => hold(i.onPress(ev)) }) }); } }); b.el.classList.add("more"); el.append(b.el); }
  return el;
}
export function mark(el: HTMLElement, on: boolean): void { el.classList.toggle("on", on); el.querySelector(".main")?.setAttribute("aria-pressed", String(on)); }
