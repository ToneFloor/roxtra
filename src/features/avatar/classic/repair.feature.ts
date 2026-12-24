// Outfits with deleted items on /my/avatar: a badge that says so, a real picture instead of Roblox's grey one, and "Wear the rest" instead of a
// press that can't work. Only cards on screen whose picture is not fine are looked at. Healthy cards are never touched.
import { h, type Ctx, type Feature, type Start } from "../../../core";
import { enter, pageCss } from "../../../ui";
import { inspect, outfitState, repairedPicture, type Inspection } from "../api/broken";
import { askAndWear, toneOf } from "../ask.shared";
import { badgeText, isBrokenState, itemLine, withoutAssets } from "../look/repair";
import { isPlaceholderSrc } from "../../profile/public";
import { CARD, redraw } from "./page.shared";

const OUTFIT = ".item-card-thumb[data-thumbnail-target-id][data-thumbnail-type*=outfit i]";
export const feature: Feature = { on: "avatar.repair", pages: ["avatar"], when: { near: OUTFIT } };

const CSS = `
.rx-ob-host{position:relative}
.rx-ob-pic{position:absolute;inset:0;z-index:1;width:100%;height:100%;object-fit:contain;pointer-events:none}
.rx-ob-fixed img:not(.rx-ob-pic){visibility:hidden}
.rx-ob-fixed :is(.thumbnail-2d-container,[class*=icon-blocked]){background-image:none!important}
.rx-ob-badge{position:absolute;left:6px;bottom:6px;z-index:2;box-sizing:border-box;max-width:calc(100% - 12px);overflow:hidden;padding:1px 6px;border-radius:var(--rx-r1);background:var(--rx-surface-0);box-shadow:inset 0 0 0 1px var(--rx-line-strong);color:var(--rx-text-strong);font:600 11px/16px var(--rx-font);white-space:nowrap;text-overflow:ellipsis}
.rx-ob-badge[data-tone=ok]{color:var(--rx-pos)}.rx-ob-badge[data-tone=err]{color:var(--rx-neg)}`;
const TRIES = 5, PICTURE_AGAIN = 95_000, PASSES = ["rate", "timeout", "error"]; // these can go well later, the other failures can't

/** A real picture is showing: nothing to do, and nothing to ask. */
function looksFine(thumb: Element): boolean {
  const img = thumb.querySelector<HTMLImageElement>("img:not(.rx-ob-pic)");
  return !thumb.querySelector("[class*=icon-blocked]") && !!img?.currentSrc && img.complete && img.naturalWidth > 0 && !isPlaceholderSrc(img.currentSrc);
}

export const start: Start = (ctx) => {
  pageCss(CSS);
  const known = new Map<number, Inspection>(), broken = new Map<Element, Inspection>();
  ctx.each(OUTFIT, (thumb: HTMLElement) => {
    const card = thumb.closest<HTMLElement>(CARD) ?? thumb, id = Number(thumb.dataset["thumbnailTargetId"]), life = new AbortController();
    if (!Number.isSafeInteger(id) || id <= 0) return;
    const mine: Ctx = Object.create(ctx, { signal: { value: AbortSignal.any([ctx.signal, life.signal]) } }) as Ctx, gone = () => mine.signal.aborted;
    let tries = 0, drawn = 0, off = () => {};
    const look = () => { if (!gone()) off = ctx.near(card, () => { if (!gone()) void check(); }); };
    /** 4 s, 12 s, 36 s... Roblox is still drawing, or did not answer. */
    const later = (ms = 4000 * 3 ** tries++) => { if (tries <= TRIES) ctx.after(ms, look); };
    async function check(): Promise<void> {
      let found = known.get(id);
      if (!found) {
        if (looksFine(thumb)) return;
        const state = await outfitState(mine, id).catch(() => null);
        if (gone() || state === "Completed") return;
        if (!isBrokenState(state)) { later(); return; }
        try { found = await inspect(mine, id); } catch { if (!gone()) later(); return; }
        if (gone() || !found.bad.length) return; // blocked for another reason: Roblox's own press stays as it is
        known.set(id, found);
      }
      broken.set(card, found);
      card.dataset["rxBroken"] = String(found.bad.length); card.dataset["rxObId"] = String(id);
      thumb.classList.add("rx-ob-host");
      if (!thumb.querySelector(".rx-ob-badge")) {
        const badge = h("span", { class: "rx-ob-badge", "data-rx": "outfit-unavailable", title: `Not on Roblox any more: ${found.bad.map(itemLine).join(", ")}` }, badgeText(found.bad.length));
        thumb.append(badge); void enter(badge, { from: "fade" });
      }
      await picture(found);
    }
    async function picture(found: Inspection): Promise<void> {
      const r = await repairedPicture(mine, found, gone);
      if (gone()) return;
      if ("why" in r) { card.dataset["rxObErr"] = r.why; if (PASSES.includes(r.why) && drawn++ < 2) ctx.after(PICTURE_AGAIN, () => { if (!gone()) off = ctx.near(card, () => void picture(found)); }); return; }
      delete card.dataset["rxObErr"];
      if (thumb.querySelector(".rx-ob-pic")) return;
      const img = h("img", { class: "rx-ob-pic", alt: `${found.outfit.name} without its missing items`, "data-rx": "outfit-repaired" });
      img.addEventListener("load", () => { if (!gone()) { thumb.prepend(img); thumb.classList.add("rx-ob-fixed"); void enter(img, { from: "fade" }); } }, { once: true });
      img.src = r.url;
    }
    look();
    return () => {
      life.abort(); off(); broken.delete(card);
      thumb.classList.remove("rx-ob-host", "rx-ob-fixed");
      thumb.querySelectorAll(".rx-ob-badge,.rx-ob-pic").forEach((x) => x.remove());
      for (const k of ["rxBroken", "rxObId", "rxObErr"]) delete card.dataset[k];
    };
  }, { attrs: ["data-thumbnail-target-id", "data-thumbnail-type"] });

  let asking = false;
  ctx.on(window, "click", (e) => {
    const t = e.target as Element | null, card = t?.closest?.<HTMLElement>("[data-rx-broken]"), found = card && broken.get(card);
    if (!card || !found) return;
    const menu = t!.closest("button, select, input, [role=menu], [role=menuitem], .dropdown-menu, [class*=settings], [class*=dropdown]");
    if (menu && menu !== card && card.contains(menu)) return; // rename, delete: Roblox's own menu
    e.preventDefault(); e.stopImmediatePropagation(); // Roblox would try to wear what does not exist
    if (asking || !e.isTrusted) return;
    asking = true;
    void wearRest(ctx, card, found).finally(() => { asking = false; });
  }, { capture: true });
};

async function wearRest(ctx: Ctx, card: HTMLElement, { outfit, bad: gone }: Inspection): Promise<void> {
  const rest = withoutAssets(outfit.look, gone), usual = badgeText(gone.length), first = card.querySelector(".rx-ob-badge");
  if (first) first.textContent = "One moment…";
  const r = await askAndWear(ctx, { title: `"${outfit.name}" has ${usual}`, confirm: "Wear the rest", edit: () => rest,
    note: h("div", null, h("p", null, "Roblox does not have these items any more, so it can't show or wear them:"), h("ul", null, gone.map((a) => h("li", null, itemLine(a))))) });
  const badge = card.querySelector<HTMLElement>(".rx-ob-badge"), done = r.state === "done", text = done ? "Worn without them" : r.text, bad = toneOf(r) === "bad";
  if (first) first.textContent = usual;
  if (done) redraw();
  if (!text) return;
  if (!badge?.isConnected) return void import("../../../ui/toast.shared").then((m) => m.toast({ text: `${outfit.name}: ${text}`, kind: bad ? "bad" : "info" })); // Roblox drew the card anew, or the page was left
  badge.dataset["tone"] = bad ? "err" : "ok";
  badge.textContent = text;
  badge.title = badge.textContent;
  ctx.after(6000, () => { delete badge.dataset["tone"]; badge.textContent = usual; });
}
