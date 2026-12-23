// One card of any list: picture, name, a line under it, a tick when it is worn, and a small menu.
import { h, type Ctx } from "../../../../core";
import { iconButton } from "../../../../ui";
import { icon } from "../../../../ui";
import { openMenu } from "../../../../ui/float.shared";
import { iCheck, iMore } from "../../../../ui/icons";
import type { MenuItem } from "../../../../ui";
import { batch, read } from "../../../../core/net";
import { rows } from "../../../../core/lookups";
import { formatRobux } from "../../look/cost";
import { noPicture, picture, whenNear } from "../../view.shared";
import type { Editor } from "./app";
import type { Card } from "./lists";
import { allOn, isOn } from "./wear";

/** Pictures of published looks: only the batch address has them. */
const lookPicture = /* @__PURE__ */ batch<string, string>({ max: 100, wait: 30, maxAge: 600_000, load: async (l, ids) => new Map((await read(l, "https://thumbnails.roblox.com/v1/batch", {
  body: ids.map((id) => ({ requestId: id, type: "Look", targetId: id, size: "150x150", format: "webp" })), maxAge: 0, parse: rows })).flatMap((r) => r["state"] === "Completed" && typeof r["requestId"] === "string" && typeof r["imageUrl"] === "string" ? [[r["requestId"], r["imageUrl"]] as const] : [])) });
export function cardPicture(ctx: Ctx, c: Pick<Card, "kind" | "id">): HTMLElement {
  if (c.kind !== "Look") return picture(ctx, c.kind === "Asset" ? "assets" : c.kind === "Bundle" ? "bundles/thumbnails" : "users/outfits", Number(c.id));
  const img = h("img", { alt: "", decoding: "async" }), box = h("span", { class: "pic" }, img);
  img.addEventListener("load", () => img.classList.add("on"), { once: true });
  whenNear(ctx, box, () => { lookPicture(ctx, String(c.id)).then((src) => { if (src) img.src = src; else noPicture(box); }, () => {}); });
  return box;
}
/** A picture our own 3D engine draws, for things Roblox has none of. */
export function drawnPicture(ctx: Ctx, draw: () => Promise<string | null>): HTMLElement {
  const img = h("img", { alt: "" }), box = h("span", { class: "pic" }, img);
  img.addEventListener("load", () => img.classList.add("on"), { once: true });
  whenNear(ctx, box, () => { draw().then((src) => { if (src) img.src = src; else noPicture(box); }, () => noPicture(box)); });
  return box;
}

export const worn = (e: Editor, c: Card): boolean => !e.store.ready ? false : c.kind === "Asset" ? isOn(e.store.doc, Number(c.id)) : allOn(e.store.doc, c.holds ?? []);
export const priceLine = (c: Card): string => c.expires ? leftOf(c.expires) : c.price === undefined ? "" : c.price === null ? c.offSale ? "Off sale" : "" : c.price === 0 ? "Free" : formatRobux(c.price);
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
  main.addEventListener("click", (ev) => {
    if (!ev.isTrusted || el.getAttribute("aria-busy")) return;
    if (!e.store.ready) return e.say("Your avatar is still loading. Try again in a moment.");
    const r = o.press();
    if (!r) return;
    el.setAttribute("aria-busy", "true");
    r.catch((x: unknown) => e.oops("Couldn't load that.", x)).finally(() => el.removeAttribute("aria-busy"));
  });
  if (o.menu) { const m = o.menu, b = iconButton({ icon: iMore, label: `More for ${o.name}`, kind: "quiet", size: "s", onPress: () => { openMenu(b.el, { label: o.name, items: m() }); } }); b.el.classList.add("more"); el.append(b.el); }
  return el;
}
export function mark(el: HTMLElement, on: boolean): void { el.classList.toggle("on", on); el.querySelector(".main")?.setAttribute("aria-pressed", String(on)); }
