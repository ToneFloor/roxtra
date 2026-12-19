// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-97.js (Multiple Accessories equip toggle Ur ~4399-4460, accessory refinement panel sn ~5040-5160, layered move ~6198-6248). Only the behaviour; the UI is Roxtra's own and no RoGold backend, licence, telemetry or branding is used.
// content/avatar-grid.js: UI only. Imported by pages/avatar.ts on /my/avatar when the pointer reaches one of Roblox's item cards, a card is
// clicked, or the "Advanced" button under the avatar preview is clicked. All requests are in shared/wearApi.ts, all planning in shared/gridwear.ts.
//  1. "Equip multiple accessories in the editor" (avatar.gridMulti): a real click on an accessory / layered-clothing card in Roblox's own
//     grid (Recent, Accessories, Clothing, ... any tab) ADDS it instead of swapping the same-type item; a worn one comes off.
//     Roblox's editor keeps its own copy of what you wear and is not told, so after the first such change ("diverged") every wearable asset
//     card is handled here too (a shirt still replaces the shirt), Roblox's Redraw button is clicked so its picture matches, and the worn
//     check marks on the cards are drawn by Roxtra (data-rx-worn). Outfits, bundles, emotes and cards whose type is unknown go to Roblox
//     untouched (the click is handed back to the card as an untrusted click, which the hook lets through).
//  2. "Advanced" panel (avatar.advanced): Wear by ID, the worn list (take off, layered order by drag or buttons) and accessory adjust
//     (position / rotation / scale within avatar-rules' accessoryRefinement bounds). Every change is one explicit click on a ROXTRA button.
import { h, injectStyle } from "../shared/dom";
import { errMsg } from "../shared/avatarwear";
import { layerSequence, isLayered, type WAsset } from "../shared/avatareditor";
import { canRefine, isStackType, refineBounds, refineOf, toastText, REFINE_DEFAULT, type Refine } from "../shared/gridwear";
import * as W from "../shared/wearApi";

const THUMB = ".item-card-thumb[data-thumbnail-target-id]";
const CHECK = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Ccircle cx='12' cy='12' r='12' fill='%23000' fill-opacity='.55'/%3E%3Cpath d='M6.5 12.5l3.5 3.5 7.5-8' fill='none' stroke='%23fff' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")`;
const CSS = `
li.item-card[data-rx-worn] :is(.item-card-equipped,.icon-check-selection,[class*=checkmark],[class*=check-selection],[class*=selected-icon]){display:none!important}
li.item-card[data-rx-worn="1"] .item-card-thumb{position:relative}
li.item-card[data-rx-worn="1"] .item-card-thumb::after{content:"";position:absolute;top:6px;right:6px;width:24px;height:24px;background:${CHECK} center/contain no-repeat;pointer-events:none}
li.item-card[aria-busy=true] .item-card-thumb{opacity:.6}
.rx-gt{position:fixed;left:50%;bottom:24px;translate:-50% 0;z-index:10001;max-width:min(520px,calc(100vw - 32px));padding:9px 14px;border-radius:var(--rx-r2,8px);background:var(--rx-surface-0,#222);color:var(--rx-text-strong,#fff);border:1px solid var(--rx-line-strong,#555);box-shadow:var(--rx-shadow-2,0 4px 16px #0006);font:600 13px/1.4 var(--rx-font,sans-serif)}
.rx-gt[data-err]{border-color:var(--rx-neg,#e5484d)}
#rx-adv{margin:8px 0;padding:10px 12px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);background:var(--rx-surface-1);color:var(--rx-text);font:13px/1.45 var(--rx-font);text-align:left}
#rx-adv h4{margin:10px 0 4px;font:700 13px var(--rx-font);color:var(--rx-text-strong)}
#rx-adv h4:first-child{margin-top:0}
#rx-adv .rx-a-row{display:flex;align-items:center;gap:6px;padding:3px 0;border-top:1px solid var(--rx-line)}
#rx-adv .rx-a-row[draggable=true]{cursor:grab}
#rx-adv .rx-a-row.rx-drop{box-shadow:inset 0 2px 0 var(--rx-brand)}
#rx-adv .rx-a-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-adv .rx-a-type{font-size:11px;color:var(--rx-text-muted)}
#rx-adv button{cursor:pointer;border:1px solid var(--rx-line);border-radius:var(--rx-r1,6px);padding:2px 8px;background:var(--rx-surface-3);color:inherit;font:600 12px var(--rx-font)}
#rx-adv button[disabled]{opacity:.5;cursor:default}
#rx-adv textarea{box-sizing:border-box;width:100%;min-height:38px;resize:vertical;background:var(--rx-surface-0);color:var(--rx-text);border:1px solid var(--rx-line);border-radius:var(--rx-r1,6px);font:12px var(--rx-font)}
#rx-adv .rx-a-adj{display:grid;grid-template-columns:auto repeat(3,1fr);gap:4px;align-items:center;padding:4px 0 6px}
#rx-adv .rx-a-adj input{width:100%;box-sizing:border-box;background:var(--rx-surface-0);color:var(--rx-text);border:1px solid var(--rx-line);border-radius:4px;font:12px var(--rx-font)}
#rx-adv .rx-hint{font-size:12px;color:var(--rx-text-muted)}
#rx-adv .rx-err{color:var(--rx-neg);font-weight:600}
#rx-adv .rx-ok{color:var(--rx-pos);font-weight:600}
`;
injectStyle("rx-avgrid-css", CSS);

let diverged = false, busy = false, worn: Set<number> | null = null, cur: WAsset[] | null = null;
const cardId = (li: Element) => Number(li.querySelector(THUMB)?.getAttribute("data-thumbnail-target-id")) || 0;
const isAssetCard = (li: Element) => /^asset$/i.test(li.querySelector(THUMB)?.getAttribute("data-thumbnail-type") ?? "Asset");
const cardName = (li: Element, id: number) => li.querySelector("[data-item-name]")?.getAttribute("data-item-name") || li.querySelector(".item-card-name")?.textContent?.trim() || W.names.get(id) || `#${id}`;
const handled = (t: number) => isStackType(t) || (diverged && W.wearableType(t));

let warmAt = 0;
/** Pointer reached a card: fetch the rules and the types of every card on screen in one batch (at most every 1.5 s). */
export function warm(): void {
  if (Date.now() - warmAt < 1500) return;
  warmAt = Date.now();
  void W.rules();
  void W.assetTypes([...document.querySelectorAll("li.item-card")].filter(isAssetCard).map(cardId)).catch(() => undefined);
}
/** Synchronous check for the click hook: false only when this card is known to be Roblox's job. */
export const claims = (li: Element): boolean => { const t = W.types.get(cardId(li)); return t === undefined || (t !== null && handled(t)); };

// ── feedback ─────────────────────────────────────────────────────────────────
let toastEl: HTMLElement | null = null, toastT = 0;
function toast(text: string, err = false) {
  toastEl ??= h("div", { class: "rx-gt", role: "status", "aria-live": "polite", "data-rx": "grid-toast" });
  toastEl.textContent = text; toastEl.toggleAttribute("data-err", err);
  if (!toastEl.isConnected) document.body.append(toastEl);
  clearTimeout(toastT); toastT = window.setTimeout(() => toastEl?.remove(), err ? 6000 : 3500);
}
/** After Roxtra changed what you wear, Roblox's check marks are stale: Roxtra marks every asset card itself. */
function mark(): void {
  if (!diverged || !worn) return;
  for (const li of document.querySelectorAll<HTMLElement>("li.item-card")) {
    if (!isAssetCard(li)) continue;
    const v = worn.has(cardId(li)) ? "1" : "0";
    if (li.dataset.rxWorn !== v) li.dataset.rxWorn = v;
  }
}
/** Roblox's own "Redraw" so its picture shows the new look. */
function redraw(): void {
  const b = document.querySelector<HTMLElement>(".redraw-avatar button, .redraw-avatar a")
    ?? [...document.querySelectorAll<HTMLElement>("button, a, [role=button]")].find((e) => e.textContent?.trim() === "Redraw" && !e.closest("#rx-adv"));
  b?.click();
}
// tab switches and paging redraw the cards: re-mark shortly after any click or scroll (only once diverged)
let markT = 0;
const later = () => { if (!diverged) return; clearTimeout(markT); markT = window.setTimeout(mark, 350); };
(document.getElementById("content") ?? document.body).addEventListener("click", later, { passive: true });
addEventListener("scroll", later, { passive: true });

/** A write went through: this list is the truth now; sync the cards, Roblox's picture and the panel. */
function synced(assets: WAsset[]) {
  diverged = true; cur = assets; worn = new Set(assets.map((a) => a.id));
  mark(); redraw(); renderAdv();
}

// ── 1. card clicks ───────────────────────────────────────────────────────────
/** A real click on an asset card that the hook stopped. Decide; hand it back to Roblox when it is not ours. */
export async function handle(li: HTMLElement, target: HTMLElement): Promise<void> {
  const id = cardId(li);
  const giveBack = () => { if (target.isConnected) target.click(); }; // untrusted click: the hook lets it through to Roblox's handler
  if (!id || !isAssetCard(li)) return giveBack();
  if (busy) { toast("Still saving the last change…"); return; }
  busy = true; li.setAttribute("aria-busy", "true");
  try {
    await Promise.all([W.rules(), W.assetTypes([id]).catch(() => undefined)]);
    const t = W.types.get(id);
    if (t == null || !handled(t)) { giveBack(); return; }
    const item: WAsset = { id, name: cardName(li, id), assetType: { id: t, name: W.typeName(t) } };
    const { plan, before, result } = await W.toggleWorn(item);
    if ("error" in plan) { worn = new Set(before.map((a) => a.id)); mark(); toast(`Not added. ${plan.error}. Take one off first.`, true); return; }
    if (result?.ok) { synced(result.assets); toast(toastText(plan, item, W.rulesNow())); }
    else toast(result?.error ?? "Roblox refused the change.", true);
  } catch (e) { toast(`Could not change your avatar: ${errMsg(e)}`, true); }
  finally { busy = false; li.removeAttribute("aria-busy"); }
}

// ── 2. Advanced panel ────────────────────────────────────────────────────────
let adv: HTMLElement | null = null, listEl: HTMLElement | null = null, status: HTMLElement | null = null, adjustId = 0;
const say = (text: string, cls = "rx-hint", extra: string[] = []) => status?.replaceChildren(...(text ? [h("div", { class: cls, "data-rx": "adv-status" }, text)] : []), ...extra.map((x) => h("div", { class: "rx-err" }, x)));
const trusted = (fn: (e: Event) => void) => (e: Event) => { if (e.isTrusted) fn(e); };
/** Run one writer from wearApi on a click; report in the panel. */
async function act(run: () => Promise<W.WearResult>, done: string) {
  if (busy) return;
  busy = true; say("Saving…");
  try { const r = await run(); if (r.ok) { synced(r.assets); say(done, "rx-ok"); } else say(r.error, "rx-err"); }
  catch (e) { say(`Could not change your avatar: ${errMsg(e)}`, "rx-err"); }
  finally { busy = false; }
}
async function wearById(text: string) {
  if (busy) return;
  busy = true; say("Looking up…");
  try {
    const r = await W.wearByIds(text);
    if (!r.result) say(r.errors.join(" · ") || "Nothing to wear.", "rx-err");
    else if (r.result.ok) { synced(r.result.assets); say(`Wearing ${r.added.map((a) => a.name).join(", ")}${r.replaced.length ? ` (replaced ${r.replaced.map((x) => x.name).join(", ")})` : ""}`, "rx-ok", r.errors); }
    else say(r.result.error, "rx-err", r.errors);
  } catch (e) { say(`Could not change your avatar: ${errMsg(e)}`, "rx-err"); }
  finally { busy = false; }
}

function adjustRow(a: WAsset): HTMLElement {
  const b = refineBounds(W.rulesNow(), a.assetType.name), r = refineOf(a);
  const inputs: Record<string, HTMLInputElement> = {};
  const grid = h("div", { class: "rx-a-adj", "data-rx": "adv-adjust" }, h("span"), h("b", null, "X"), h("b", null, "Y"), h("b", null, "Z"));
  for (const [k, label, step] of [["position", "Position", 0.01], ["rotation", "Rotation °", 1], ["scale", "Scale", 0.01]] as const) {
    grid.append(h("span", null, label));
    for (const ax of ["X", "Y", "Z"] as const) {
      const [lo, hi] = b[k][ax];
      grid.append(inputs[k + ax] = h("input", { type: "number", min: lo, max: hi, step, value: r[k][ax], "data-rx": `adj-${k}-${ax}`, "aria-label": `${label} ${ax}` }));
    }
  }
  const read = (): Refine => {
    const v = (k: keyof Refine) => ({ X: Number(inputs[k + "X"].value), Y: Number(inputs[k + "Y"].value), Z: Number(inputs[k + "Z"].value) });
    return { position: v("position"), rotation: v("rotation"), scale: v("scale") };
  };
  grid.append(h("span"),
    h("button", { type: "button", "data-rx": "adj-apply", onclick: trusted(() => void act(() => W.adjustAccessory(a.id, read()), `Adjusted ${a.name}`)) }, "Apply"),
    h("button", { type: "button", "data-rx": "adj-reset", onclick: trusted(() => void act(() => W.adjustAccessory(a.id, REFINE_DEFAULT), `Reset ${a.name}`)) }, "Reset"));
  return grid;
}

let dragId = 0;
function renderAdv(): void {
  if (!listEl?.isConnected || !cur) return;
  const seq = layerSequence(cur).map((a) => a.id);
  const rows: HTMLElement[] = [];
  for (const a of cur) {
    const layered = isLayered(a.assetType.id), at = seq.indexOf(a.id);
    const row = h("div", { class: "rx-a-row", "data-rx": "adv-item", "data-id": a.id, draggable: layered ? "true" : null },
      h("span", { class: "rx-a-name", title: a.name }, a.name, " ", h("span", { class: "rx-a-type" }, a.assetType.name)),
      layered ? h("button", { type: "button", title: "Move inward (under the others)", "data-rx": "adv-in", disabled: at === 0, onclick: trusted(() => void act(() => W.moveLayerTo(a.id, "in"), "Layer order saved")) }, "▲") : null,
      layered ? h("button", { type: "button", title: "Move outward (over the others)", "data-rx": "adv-out", disabled: at === seq.length - 1, onclick: trusted(() => void act(() => W.moveLayerTo(a.id, "out"), "Layer order saved")) }, "▼") : null,
      canRefine(W.rulesNow(), a.assetType.id) ? h("button", { type: "button", "data-rx": "adv-adjust-btn", "aria-expanded": String(adjustId === a.id), onclick: trusted(() => { adjustId = adjustId === a.id ? 0 : a.id; renderAdv(); }) }, "Adjust") : null,
      h("button", { type: "button", "data-rx": "adv-remove", title: "Take off", onclick: trusted(() => void act(() => W.takeOff(a.id), `Took off ${a.name}`)) }, "Remove"));
    if (layered) {
      row.addEventListener("dragstart", (e) => { dragId = a.id; e.dataTransfer?.setData("text/plain", String(a.id)); });
      row.addEventListener("dragover", (e) => { if (dragId && dragId !== a.id) { e.preventDefault(); row.classList.add("rx-drop"); } });
      row.addEventListener("dragleave", () => row.classList.remove("rx-drop"));
      row.addEventListener("drop", (e) => { e.preventDefault(); row.classList.remove("rx-drop"); const id = dragId; dragId = 0; if (e.isTrusted && id) void act(() => W.moveLayerTo(id, at), "Layer order saved"); });
    }
    rows.push(row);
    if (adjustId === a.id) rows.push(adjustRow(a));
  }
  listEl.replaceChildren(...(rows.length ? rows : [h("div", { class: "rx-hint" }, "Nothing worn.")]));
}

// ── the "Advanced" button under Roblox's Redraw line (moved here from pages/avatar.ts to keep the page bundle small) ──
let advRow: HTMLElement | undefined, advWired = false;
const idle = (fn: () => void) => { if ("requestIdleCallback" in window) requestIdleCallback(fn, { timeout: 2000 }); else setTimeout(fn, 200); };
function findAdv(n: number): void {
  if (advRow?.isConnected) return;
  const red = [...document.querySelectorAll<HTMLElement>("button,a")].find((b) => b.textContent?.trim() == "Redraw" && !b.closest("#rx-aved-left")), line = red?.parentElement;
  if (!line) { if (n) setTimeout(idle, 500, () => findAdv(n - 1)); return; }
  const b = h("button", { type: "button", class: red!.className, "data-rx": "advanced-btn", style: { background: "none", border: "0", padding: "0", cursor: "pointer", font: "inherit", color: "inherit" } }, "Advanced");
  b.onclick = (e) => { if (e.isTrusted) void openAdvanced(advRow!); };
  line.after(advRow = h("div", { class: line.className }, b));
}
/** Called by pages/avatar.ts on idle while avatar.advanced is on (and the ROXTRA avatar editor is not up): look for the Redraw line, re-check after clicks. */
export function mountAdvanced(): void {
  findAdv(40);
  if (!advWired) { advWired = true; document.addEventListener("click", () => setTimeout(findAdv, 300, 2), { capture: true, passive: true }); }
}

/** Open or close the panel right under the Advanced row. */
export async function openAdvanced(row: HTMLElement): Promise<void> {
  const btn = row.querySelector("button");
  if (adv?.isConnected) { adv.remove(); adv = null; btn?.setAttribute("aria-expanded", "false"); return; }
  const input = h("textarea", { "data-rx": "adv-ids", placeholder: "Asset ids or item links, e.g. 1234567 or roblox.com/catalog/1234567", "aria-label": "Asset ids or item links" });
  listEl = h("div", { "data-rx": "adv-list" }, h("div", { class: "rx-hint" }, "Loading…"));
  status = h("div", { role: "status" });
  adv = h("div", { id: "rx-adv", "data-rx": "advanced" },
    h("h4", null, "Wear by ID"),
    input, h("div", null, h("button", { type: "button", "data-rx": "adv-wear", onclick: trusted(() => void wearById(input.value)) }, "Wear on top")),
    status,
    h("h4", null, "Worn now"),
    h("div", { class: "rx-hint" }, "Remove takes an item off. Layered clothing: drag a row, or use ▲ ▼, to change which layer is drawn over which. Adjust moves, turns or resizes an accessory within Roblox's limits."),
    listEl);
  row.after(adv);
  btn?.setAttribute("aria-expanded", "true");
  try { await W.rules(); cur = await W.readWorn(); renderAdv(); }
  catch (e) { listEl.replaceChildren(h("div", { class: "rx-err" }, `Could not load your avatar: ${errMsg(e)}. Are you logged in?`)); }
}
