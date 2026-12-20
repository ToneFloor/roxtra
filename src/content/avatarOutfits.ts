// /my/avatar: outfits that contain a deleted or moderated item (setting avatar.repair). Lazy ES module (content/avatar-outfits.js),
// imported by pages/avatar.ts only once an outfit card exists in Roblox's editor. Logic: shared/brokenOutfit.ts, network: brokenOutfitApi.ts.
//  - Only cards that are ON SCREEN (one IntersectionObserver) and whose picture is not a normal image are looked at; their states go out in
//    one batched thumbnails GET. A card is broken when Roblox answers "Blocked"/"Error" for it.
//  - A broken card gets a small badge ("1 item unavailable") and, when Roblox renders it, a picture of the outfit without those items (cached).
//  - A click on a broken card (Roblox would try to wear it) is stopped and a dialog names the unavailable items and offers "Wear the rest"
//    (ROXTRA's wear plan: shared/avatarwear.ts, whitelisted requests only) or Cancel. Healthy cards are never touched.
// No page-wide observer: new cards are found on clicks/scrolls (debounced) and by a childList-only observer on each card list.
import { h, injectStyle } from "../shared/dom";
import { confirmDialog } from "../shared/confirm";
import { describeDiff } from "../shared/avatareditor";
import { errMsg, planOutfit, wearPlanned } from "../shared/avatarwear";
import { badgeText, isBrokenState, itemLine } from "../shared/brokenOutfit";
import { inspectOutfit, repairPicture, repairWhy, states, type Inspection } from "../shared/brokenOutfitApi";
import { isPlaceholderSrc } from "../shared/reveal";

const THUMB = ".item-card-thumb[data-thumbnail-target-id][data-thumbnail-type*=outfit i]";
const CARD = "li.item-card, li.list-item, .item-card-container";
const CSS = `
.rx-ob-host{position:relative}
.rx-ob-pic{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;z-index:1;pointer-events:none}
.rx-ob-fixed img:not(.rx-ob-pic){visibility:hidden}
.rx-ob-fixed .thumbnail-2d-container,.rx-ob-fixed [class*=icon-blocked]{background-image:none!important}
.rx-ob-badge{position:absolute;left:6px;bottom:6px;z-index:2;box-sizing:border-box;max-width:calc(100% - 12px);padding:1px 6px;border-radius:var(--rx-r1);background:var(--rx-surface-0);color:var(--rx-text-strong);box-shadow:inset 0 0 0 1px var(--rx-line-strong);font:600 11px/16px var(--rx-font);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none}
.rx-ob-badge[data-tone=ok]{color:var(--rx-pos)}.rx-ob-badge[data-tone=err]{color:var(--rx-neg)}
`;

const info = new Map<number, Inspection>();
const watched = new WeakSet<Element>(), lists = new WeakSet<Element>();
const idOf = (card: Element): number => Number(card.querySelector<HTMLElement>(THUMB)?.dataset.thumbnailTargetId) || 0;

/** A real picture is showing: nothing to do (no request). */
function looksFine(thumb: Element): boolean {
  if (thumb.querySelector("[class*=icon-blocked]")) return false;
  const img = thumb.querySelector<HTMLImageElement>("img:not(.rx-ob-pic)");
  return !!img && !!img.currentSrc && img.complete && img.naturalWidth > 0 && !isPlaceholderSrc(img.currentSrc);
}

function decorate(card: HTMLElement, ins: Inspection, pic?: string | null) {
  const thumb = card.querySelector<HTMLElement>(THUMB);
  if (!thumb) return;
  card.dataset.rxBroken = String(ins.bad.length); card.dataset.rxObId = String(ins.id);
  thumb.classList.add("rx-ob-host");
  let badge = thumb.querySelector<HTMLElement>(".rx-ob-badge");
  if (!badge) { badge = h("span", { class: "rx-ob-badge", "data-rx": "outfit-unavailable" }); thumb.append(badge); }
  if (!badge.dataset.tone) badge.textContent = badgeText(ins.bad.length);
  badge.title = `Unavailable on Roblox (deleted or moderated): ${ins.bad.map(itemLine).join(", ")}`;
  if (pic && !thumb.querySelector(".rx-ob-pic")) {
    thumb.prepend(h("img", { class: "rx-ob-pic", src: pic, alt: `${ins.name} without its unavailable items`, "data-rx": "outfit-repaired" }));
    thumb.classList.add("rx-ob-fixed");
  }
}

async function check(card: HTMLElement) {
  const id = idOf(card), thumb = card.querySelector<HTMLElement>(THUMB);
  if (!id || !thumb) return;
  const done = info.get(id);
  if (done) { io.unobserve(card); settle(card, done, await repairPicture(id, done.look, done.bad)); return; }
  if (card.dataset.rxOb === String(id)) return; // in progress or found healthy
  if (looksFine(thumb)) { io.unobserve(card); return; }
  const st = (await states("users/outfits", [id])).get(id);
  if (st === "Completed") { io.unobserve(card); return; }
  if (!isBrokenState(st)) { again(card); return; } // Pending / unknown (429): asked again with backoff while on screen
  card.dataset.rxOb = String(id); io.unobserve(card);
  let ins: Inspection;
  try { ins = await inspectOutfit(id); } catch { delete card.dataset.rxOb; again(card); return; }
  if (!ins.bad.length) return; // blocked for another reason: Roblox's own click is left alone
  info.set(id, ins);
  decorate(card, ins);
  settle(card, ins, await repairPicture(id, ins.look, ins.bad));
}
/** Apply the repaired picture; when it failed, record why on the card and look again when it is next on screen (after the 90 s retry gap). */
function settle(card: HTMLElement, ins: Inspection, pic: string | null) {
  if (!card.isConnected || idOf(card) !== ins.id) return;
  if (pic) { delete card.dataset.rxObErr; decorate(card, ins, pic); return; }
  card.dataset.rxObErr = repairWhy.get(ins.id) ?? "failed";
  clearTimeout(retryT.get(card)); retryT.set(card, window.setTimeout(() => { if (card.isConnected) io.observe(card); }, 95_000));
}
const retryT = new WeakMap<HTMLElement, number>();
/** Look at a card again later (4 s, 12 s, 36 s, ... capped at 5 tries per card): Roblox still rendering, or a request was refused. */
const tries = new WeakMap<HTMLElement, number>();
function again(card: HTMLElement) {
  const n = tries.get(card) ?? 0;
  if (n >= 5) return;
  tries.set(card, n + 1);
  io.unobserve(card);
  clearTimeout(retryT.get(card)); retryT.set(card, window.setTimeout(() => { if (card.isConnected) io.observe(card); }, 4000 * 3 ** n));
}
const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) void check(e.target as HTMLElement); }, { rootMargin: "150px 0px" });

let scanT = 0;
function scan() {
  for (const t of document.querySelectorAll(THUMB)) {
    const card = (t.closest(CARD) ?? t) as HTMLElement;
    const id = idOf(card);
    if (card.dataset.rxObId && Number(card.dataset.rxObId) !== id) { delete card.dataset.rxBroken; delete card.dataset.rxObId; delete card.dataset.rxOb; } // React reused the node
    const ins = info.get(id);
    if (ins && !card.querySelector(".rx-ob-badge")) io.observe(card); // Roblox redrew it: decorate again when visible
    if (!watched.has(card)) { watched.add(card); io.observe(card); }
    const list = card.parentElement;
    if (list && !lists.has(list)) { lists.add(list); new MutationObserver(later).observe(list, { childList: true }); }
  }
}
function later() { clearTimeout(scanT); scanT = window.setTimeout(scan, 250); }
// a tab click (Avatars > Creations) draws a NEW card list only after Roblox's fetch: look again a little later too (live 2026-12-19:
// without this the new list was only found on the next scroll, so its blocked outfits kept the grey placeholder)
let lateT = 0;
function afterClick() { later(); clearTimeout(lateT); lateT = window.setTimeout(() => { scan(); lateT = window.setTimeout(scan, 2500); }, 1200); }

let asking = false;
async function askWear(ins: Inspection, card: HTMLElement) {
  if (asking) return;
  asking = true;
  try {
    const lost = h("ul", { "data-rx": "unavailable-list" }, ins.bad.map((a) => h("li", null, itemLine(a))));
    let plan;
    try { plan = await planOutfit(ins.id, new Set(ins.bad.map((a) => a.id))); } catch (e) {
      await confirmDialog({ title: `"${ins.name}" has ${badgeText(ins.bad.length)}`, body: [h("div", null, "Roblox no longer has these items (deleted or moderated):"), lost, h("div", null, `Could not read your avatar to wear the rest: ${errMsg(e)}.`)], confirm: "OK", cancel: "Close" });
      return;
    }
    const ok = await confirmDialog({
      title: `"${ins.name}" has ${badgeText(ins.bad.length)}`,
      body: [h("div", null, "Roblox no longer has these items (deleted or moderated), so it cannot show or wear them:"), lost,
        h("div", { style: { marginTop: "8px" } }, "Wear the rest changes your avatar:"), h("ul", { "data-rx": "wear-rest-diff" }, describeDiff(plan.diff).map((l) => h("li", null, l))),
        h("div", { style: { marginTop: "8px", fontSize: "12px", opacity: ".8" } }, `Requests: ${plan.steps.map((s) => `${s.method} ${s.url.replace("https://avatar.roblox.com", "")}`).join(", ")}`)],
      confirm: "Wear the rest", cancel: "Cancel",
    });
    if (!ok) return;
    const r = await wearPlanned(plan);
    const badge = card.querySelector<HTMLElement>(".rx-ob-badge");
    if (badge) {
      badge.dataset.tone = r.ok ? "ok" : "err";
      badge.textContent = r.ok ? "Worn without them" : (r.report.find((x) => !x.ok)?.text ?? "Could not wear it");
      setTimeout(() => { delete badge.dataset.tone; badge.textContent = badgeText(ins.bad.length); }, 6000);
    }
    if (r.report.some((x) => x.ok)) document.querySelector<HTMLElement>(".redraw-avatar button")?.click();
  } finally { asking = false; }
}

injectStyle("rx-ob-css", CSS);
document.addEventListener("click", (e) => {
  const t = e.target as Element | null;
  const card = t?.closest?.<HTMLElement>("[data-rx-broken]");
  if (card) {
    const menu = t!.closest("button, select, input, [role=menu], [role=menuitem], .dropdown-menu, [class*=settings], [class*=dropdown]");
    const ins = info.get(Number(card.dataset.rxObId));
    if (ins && !(menu && card.contains(menu) && menu !== card)) { e.preventDefault(); e.stopImmediatePropagation(); void askWear(ins, card); return; }
  }
  afterClick();
}, { capture: true });
addEventListener("scroll", later, { passive: true });
scan();
