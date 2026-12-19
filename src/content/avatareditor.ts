// Adapted from RoValra (GPL-3.0) content/features/avatar/{advancedTab,filters,bodyColors}.js and features/games/actions/quickOutfits.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-118.js (outfit-roller UI model: per-slot winner/lock/reroll, ~6952/8190-8274). Only the Roller tab here; it wears only through the existing whitelisted set-wearing-assets confirm.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-97.js (emote slot grid and layered move, ~6198-6551) and chunk-118.js (outfit rotator tab 10864-11767, outfit-per-game assignment list 11767-12166). The Emotes, Outfit rotator and Game outfits tabs here; drag-to-add is Roxtra's own.
// "Roxtra avatar tools" panel on /my/avatar. Self-contained: it does not read or change Roblox's editor grid or its item cards
// (Roblox Plus prices on those cards are another bundle, plus.ts). The only touch on the page is an optional click on the editor's own
// "redraw avatar" button after a confirmed change, so the preview matches.
// Read-only by default: current avatar summary, outfits manager, owned-item search. Nothing loads until the panel is opened;
// outfit details load 10 at a time on a click; owned items load one page per click (never more than 2 pages on their own).
// State-changing parts (wear outfit, multi-equip, save / replace outfit, scales and exact colours) exist only when their setting is on,
// and every one goes through a confirm card that lists exactly what will change and which requests will be sent.
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, closeAnimated } from "../shared/dom";
import { icon } from "../shared/icons";
import { requireViewerId } from "../shared/session";
import { getCatalogDetails, getResaleData, rbx, thumb, type CatalogItem } from "../shared/api";
import { errMsg, runSteps } from "../shared/avatarwear";
import { gmRefresh } from "../shared/gridMerge";
import { readGameOutfits, readRotator, updateRotator, watchRotator, writeGameOutfits } from "../shared/avatarstore";
import { AVATAR_CSS, groupAssets, itemTile } from "../shared/avatarView";
import { classify } from "../shared/outfitMath";
import { renderBody, definitionKey, plainNote, type RenderBody } from "../shared/avatar3d";
import { loadViewer, asAvatar3dError, type ViewerHandle } from "../shared/view3dLoader";
import { thumbPane, THUMB_CSS } from "./avatarThumb";
import { unavailableIn } from "../shared/brokenOutfitApi";
import { badgeText, itemLine, withoutAssets } from "../shared/brokenOutfit";
import {
  AVATAR_URL, COLOR_KEYS, COLOR_LABEL, EDITABLE_SCALES, EDITOR_ACCESSORY_CAP, EMOTE_ASSET_TYPE, EMOTE_SLOTS, FALLBACK_SCALE_RULES, GAME_SLOTS, MAX_ROTATION_OUTFITS, MIN_ROTATION_OUTFITS, ROTATION_INTERVALS, RULES_URL, SCALE_KEYS,
  applyLayerMeta, applyOrders, applyRoll, assetIdsText, autoLoadAllowed, buildPlan, capsFrom, checkOutfitName, colorsStep, costOf, createOutfitStep, decodeLook, describeDiff,
  describeEmoteChanges, diffEmotes, diffLooks, dropVerdict, emoteStep, emotesFromAvatar, encodeLook, filterItems, intervalLabel, inventoryUrl, isRotationActive, itemListText, layerOrders, layerSequence,
  limitedValue, lookFromAvatar, lookFromOutfit, lookToV2, moveLayered, nameOfHex, nextRotationAt, outfitDetailsUrl, outfitsUrl, overwriteOutfitStep, parseColor, parsePlaceId,
  rollSlots, rotatorConfirmLines, scalesStep, setEmoteSlot, setGameOutfit, toggleRotationOutfit, typeChoices, typeStep, validateScales, wearOutfitSteps, wearStep,
  type Caps, type Colors, type Cost, type Diff, type DropVerdict, type Emote, type EmoteSlots, type GameOutfits, type GameSlot, type Look, type OwnedItem, type RollSlot, type Rules, type RotatorState,
  type Scales, type Step, type WAsset,
} from "../shared/avatareditor";

const CSS = `
#rx-av{display:block;box-sizing:border-box;width:100%;margin:12px 0 16px;clear:both;font:13px var(--rx-font);color:var(--rx-text);animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
#rx-av .rx-panel{box-sizing:border-box;width:100%;max-height:max(420px,calc(100vh - 140px));overflow:auto;overscroll-behavior:contain;border-radius:var(--rx-r3);background:var(--rx-surface-1);padding:0 16px 14px;border:1px solid var(--rx-line)}
#rx-av h3{margin:0;padding:12px 0 6px;font-size:16px;display:flex;align-items:center;gap:8px;color:var(--rx-text-strong)}
#rx-av h3 .rx-hint{font-weight:400;margin:0}
#rx-av .rx-tabs{position:sticky;top:0;z-index:5;background:var(--rx-surface-1);padding-top:2px}
#rx-av h4{margin:12px 0 6px;font-size:13px}
#rx-av .rx-x{margin-left:auto;cursor:pointer;border:0;background:none;color:inherit;font-size:18px}
#rx-av .rx-tabs{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px;border-bottom:1px solid var(--rx-line)}
#rx-av .rx-tab{cursor:pointer;border:0;background:none;padding:6px 10px;font:inherit;font-weight:600;color:var(--rx-text-muted);border-bottom:2px solid transparent}
#rx-av .rx-tab.rx-on{color:var(--rx-text-strong);border-bottom-color:var(--rx-emph)}
#rx-av .rx-sum{padding:8px 10px;margin-bottom:6px;border-radius:var(--rx-r2);background:var(--rx-surface-2);line-height:1.55}
#rx-av .rx-chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}
#rx-av .rx-hint{font-size:12px;color:var(--rx-text-muted);margin:4px 0}
#rx-av .rx-btn{cursor:pointer;border:0;border-radius:var(--rx-r2);padding:6px 11px;font:inherit;font-weight:700;background:var(--rx-primary);color:var(--rx-on-primary);margin:3px 6px 3px 0}
#rx-av .rx-btn.rx-sec{background:var(--rx-surface-3);color:inherit}
#rx-av .rx-btn.rx-danger{background:var(--rx-neg)}
#rx-av .rx-btn[disabled]{opacity:.5;cursor:default}
#rx-av input{accent-color:var(--rx-emph)}
#rx-av input,#rx-av select{box-sizing:border-box;padding:5px 7px;border-radius:var(--rx-r1);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:inherit;font:inherit;min-width:0}
#rx-av .rx-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:4px 0}
#rx-av .rx-row input[type=search],#rx-av .rx-row input[type=text]{flex:1 1 140px}
#rx-av .rx-outfit{display:flex;gap:10px;align-items:flex-start;border-top:1px solid var(--rx-line);padding:8px 0}
#rx-av .rx-outfit img,#rx-av .rx-outfit .rx-ph{width:64px;height:64px;border-radius:var(--rx-r2);flex:none;background:var(--rx-surface-3)}
#rx-av .rx-oinfo{flex:1;min-width:0}
#rx-av .rx-oname{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-av .rx-diff{margin:4px 0 0;padding-left:16px;font-size:12px;line-height:1.5}
#rx-av .rx-item{display:flex;gap:10px;align-items:center;border-top:1px solid var(--rx-line);padding:6px 0}
#rx-av .rx-item img,#rx-av .rx-item .rx-ph{width:44px;height:44px;border-radius:var(--rx-r1);flex:none;background:var(--rx-surface-3)}
#rx-av .rx-item .rx-meta{flex:1;min-width:0}
#rx-av .rx-item a{color:var(--rx-link);font-weight:600}
#rx-av .rx-colors{display:flex;flex-wrap:wrap;gap:10px}
#rx-av .rx-cpart{display:flex;flex-direction:column;align-items:center;gap:3px;font-size:12px}
#rx-av .rx-cpart .rx-swatch{width:26px;height:26px}
#rx-av .rx-form{display:grid;grid-template-columns:130px 1fr;gap:6px 8px;align-items:center;margin-bottom:6px}
#rx-av .rx-confirm{border:2px solid var(--rx-neg);border-radius:var(--rx-r2);padding:10px;margin:6px 0 10px;background:var(--rx-surface-0)}
#rx-av .rx-confirm ul{margin:4px 0;padding-left:18px;line-height:1.5}
#rx-av .rx-confirm .rx-req{font-family:ui-monospace,monospace;font-size:12px;opacity:.85}
#rx-av .rx-err{color:var(--rx-neg);font-weight:600}
#rx-av .rx-ok{color:var(--rx-pos);font-weight:600}
#rx-av .rx-over{color:var(--rx-warn);font-weight:600}
#rx-av .rx-full{color:var(--rx-neg)}
#rx-av .rx-more{margin-top:8px}
#rx-av .rx-stage-wrap{position:relative;margin:0 0 10px}
#rx-av .rx-stage{position:relative;height:300px;border-radius:var(--rx-r2);overflow:hidden;background:var(--rx-surface-2)}
#rx-av .rx-stage-skel{position:absolute;inset:0;background:var(--rx-surface-3);animation:rx-av-pulse 1.2s var(--rx-ease) infinite alternate}
#rx-av .rx-stage-badge{position:absolute;top:8px;right:8px;z-index:3;background:var(--rx-surface-0);color:var(--rx-text);border:1px solid var(--rx-line);border-radius:999px;padding:3px 11px;font-size:12px;font-weight:600;box-shadow:var(--rx-shadow-2);display:inline-flex;gap:6px;align-items:center}
#rx-av .rx-stage-badge[hidden]{display:none}
#rx-av .rx-stage-badge .rx-spin{width:10px;height:10px;border-radius:50%;border:2px solid var(--rx-line);border-top-color:var(--rx-emph);animation:rx-av-spin .7s linear infinite}
#rx-av .rx-stage-note{position:absolute;left:10px;right:10px;bottom:10px;z-index:3;font-size:12px;color:var(--rx-text);opacity:.9;text-align:center;pointer-events:none}
#rx-av .rx-banner{display:flex;gap:8px;align-items:center;font-size:12px;padding:6px 10px;margin:0 0 8px;border-radius:var(--rx-r2);background:var(--rx-surface-2);border:1px solid var(--rx-line)}
#rx-av .rx-tray{display:flex;gap:6px;overflow-x:auto;padding:2px 0 6px}
#rx-av .rx-tray .rx-chip{cursor:pointer;white-space:nowrap}
#rx-av .rx-seg{display:inline-flex;border:1px solid var(--rx-line);border-radius:999px;overflow:hidden}
#rx-av .rx-seg button{cursor:pointer;border:0;background:transparent;color:inherit;padding:4px 12px;font:inherit;font-weight:600}
#rx-av .rx-seg button[aria-pressed=true]{background:var(--rx-primary);color:var(--rx-on-primary)}
#rx-av .rx-slider{min-width:0;display:flex;gap:8px;align-items:center}
#rx-av .rx-slider input[type=range]{flex:1}
@media(max-width:480px){#rx-av .rx-form{grid-template-columns:minmax(0,1fr);gap:4px}#rx-av .rx-form>label{margin-top:6px}}
#rx-av .rx-slider input[type=text]{width:66px;flex:none}
#rx-av .rx-code{width:100%;font-family:ui-monospace,monospace;font-size:12px}
#rx-av .rx-compact .rx-stage{height:200px}
#rx-av .rx-dropstrip{position:relative;border:2px dashed var(--rx-line-strong);border-radius:var(--rx-r2);padding:8px 10px;margin:0 0 8px;background:var(--rx-surface-0);transition:border-color var(--rx-dur-2) var(--rx-ease),background-color var(--rx-dur-2) var(--rx-ease)}
#rx-av .rx-dropstrip b{color:var(--rx-text-strong)}
#rx-av .rx-grip{cursor:grab;flex:none;opacity:.55;padding:0 2px;letter-spacing:-2px;touch-action:none;font-weight:700}
#rx-av .rx-draggable{cursor:grab;user-select:none;-webkit-user-select:none}
#rx-av .rx-draggable.rx-dragging{opacity:.4}
#rx-av.rx-dnd [data-drop]{border-color:var(--rx-emph)}
#rx-av.rx-dnd .rx-stage-wrap[data-drop]{outline:2px dashed var(--rx-emph);outline-offset:-2px;border-radius:var(--rx-r2)}
#rx-av [data-drop=ok]{background:var(--rx-pos-soft);border-color:var(--rx-pos);outline-color:var(--rx-pos)}
#rx-av [data-drop=no]{background:var(--rx-neg-soft);border-color:var(--rx-neg);outline-color:var(--rx-neg)}
#rx-av [data-drop][data-drop-msg]::after{content:attr(data-drop-msg);position:absolute;top:-10px;right:10px;max-width:70%;z-index:4;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:12px;font-weight:700;padding:3px 8px;border-radius:var(--rx-r1);background:var(--rx-surface-0);color:var(--rx-text-strong);border:1px solid var(--rx-line);pointer-events:none}
#rx-av .rx-stage-wrap[data-drop][data-drop-msg]::after{top:auto;bottom:8px;right:auto;left:50%;transform:translateX(-50%)}
#rx-av .rx-landed{animation:rx-av-land var(--rx-dur-3) var(--rx-ease)}
#rx-av .rx-chip-new{animation:rx-av-land var(--rx-dur-3) var(--rx-ease)}
.rx-ghost{position:fixed;left:0;top:0;z-index:2147483000;pointer-events:none;display:flex;gap:8px;align-items:center;max-width:280px;padding:6px 10px;border-radius:var(--rx-r2);background:var(--rx-surface-0);color:var(--rx-text-strong);border:1px solid var(--rx-emph);box-shadow:var(--rx-shadow-2);font:600 13px var(--rx-font);will-change:transform,opacity}
.rx-ghost img{width:36px;height:36px;border-radius:var(--rx-r1);flex:none;background:var(--rx-surface-3)}
.rx-ghost span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-av .rx-emotes{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:6px 0 10px}
#rx-av .rx-slot{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px;padding:8px 6px;border:2px solid var(--rx-line);border-radius:var(--rx-r2);background:var(--rx-surface-0);text-align:center;font-size:12px;min-width:0}
#rx-av .rx-slot[aria-pressed=true]{border-color:var(--rx-emph)}
#rx-av .rx-slot .rx-sn{font-weight:700;color:var(--rx-text-strong)}
#rx-av .rx-slot img,#rx-av .rx-slot .rx-ph{width:56px;height:56px;border-radius:var(--rx-r1);background:var(--rx-surface-3)}
#rx-av .rx-slot .rx-en{width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-av .rx-slot .rx-btn{margin:0;padding:3px 8px;font-size:12px}
#rx-av .rx-layer{display:flex;gap:8px;align-items:center;border-top:1px solid var(--rx-line);padding:4px 0}
#rx-av .rx-layer .rx-btn{margin:0;padding:3px 9px}
#rx-av .rx-rot-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px;margin:6px 0}
#rx-av .rx-rot-tile{cursor:pointer;display:flex;flex-direction:column;gap:4px;align-items:center;padding:6px;border:2px solid var(--rx-line);border-radius:var(--rx-r2);background:var(--rx-surface-0);color:inherit;font:inherit;font-size:12px;min-width:0}
#rx-av .rx-rot-tile[aria-pressed=true]{border-color:var(--rx-emph);background:var(--rx-surface-2)}
#rx-av .rx-rot-tile img,#rx-av .rx-rot-tile .rx-ph{width:64px;height:64px;border-radius:var(--rx-r1);background:var(--rx-surface-3)}
#rx-av .rx-rot-tile .rx-on-name{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-av .rx-rot-status{display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:8px 10px;border-radius:var(--rx-r2);background:var(--rx-surface-2);border:1px solid var(--rx-line);margin:6px 0}
#rx-av .rx-rot-status[data-running=true]{border-color:var(--rx-pos);background:var(--rx-pos-soft)}
#rx-av .rx-gamerow{display:grid;grid-template-columns:minmax(120px,1.2fr) repeat(3,minmax(90px,1fr)) auto;gap:6px;align-items:end;border-top:1px solid var(--rx-line);padding:8px 0}
#rx-av .rx-gamerow label{display:flex;flex-direction:column;gap:2px;font-size:12px;opacity:.85}
#rx-av .rx-gamerow .rx-gname{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-av .rx-gamerow .rx-gname a{color:var(--rx-link)}
@keyframes rx-av-land{0%{transform:scale(1)}40%{transform:scale(1.04)}100%{transform:scale(1)}}
@keyframes rx-av-pulse{from{opacity:.45}to{opacity:1}}
@keyframes rx-av-spin{to{transform:rotate(360deg)}}
@media (prefers-reduced-motion: reduce){#rx-av .rx-stage-skel,#rx-av .rx-spin{animation:none}}
${AVATAR_CSS}
${THUMB_CSS}
`;

const R = (n: number) => `R$ ${Math.round(n).toLocaleString()}`;
type Cfg = { wear: boolean; multi: boolean; save: boolean; body: boolean; studio3d: boolean; emotes: boolean; rotator: boolean; gameOutfits: boolean; thumb: boolean };
type St = {
  uid: number; rules: Rules | null; cur: Look | null; emotes: EmoteSlots | null; details: Map<number, CatalogItem>; rap: Map<number, number>; redraw: () => void;
  cfg: Cfg; caps: Caps; plan: { add: Map<number, WAsset>; remove: Set<number>; orders: Map<number, number> }; onPlan: () => void; refreshAll: () => Promise<void>; confirm: (c: ConfirmSpec) => void; readError: (text: string) => void;
};
const st = {
  uid: 0, rules: null, cur: null, emotes: null, details: new Map(), rap: new Map(),
  cfg: { wear: false, multi: false, save: false, body: false, studio3d: true, emotes: false, rotator: false, gameOutfits: false, thumb: false }, caps: capsFrom(20),
  plan: { add: new Map(), remove: new Set(), orders: new Map() }, onPlan: () => {}, refreshAll: async () => {}, confirm: () => {}, readError: () => {},
  redraw: () => { document.querySelector<HTMLElement>(".redraw-avatar button")?.click(); },
} as St;

// Recently used items (this visit only): added when an item goes into the wear plan; shown as a quick tray in the Owned items tab.
const recent: OwnedItem[] = [];
const RECENT_MAX = 12;
// Every owned item loaded this visit (any category). The roller spins these, so it never fetches on its own (rate-limit safe).
const loadedItems: OwnedItem[] = [];
const rememberLoaded = (i: OwnedItem) => { if (!loadedItems.some((x) => x.id === i.id && x.typeId === i.typeId)) loadedItems.push(i); };
function pushRecent(i: OwnedItem) {
  const at = recent.findIndex((x) => x.id === i.id);
  if (at >= 0) recent.splice(at, 1);
  recent.unshift(i);
  if (recent.length > RECENT_MAX) recent.length = RECENT_MAX;
}
/** Copy text to the clipboard; the text is also mirrored to the button's data-copy so it is inspectable without clipboard access. */
async function copyText(btn: HTMLButtonElement, text: string) {
  btn.dataset.copy = text;
  const label = btn.textContent;
  try { await navigator.clipboard.writeText(text); btn.textContent = "Copied"; }
  catch { btn.textContent = "Press Ctrl+C"; }
  setTimeout(() => { btn.textContent = label; }, 1400);
}

// ── data ─────────────────────────────────────────────────────────────────────
let rulesP: Promise<Rules | null> | null = null;
const ensureRules = (): Promise<Rules | null> => (rulesP ??= rbx<Rules>(RULES_URL, { ttl: 3_600_000 }).then((r) => (st.rules = r)).catch(() => null));
async function addDetails(ids: number[]) {
  const need = ids.filter((id) => !st.details.has(id));
  if (!need.length) return;
  for (const [id, d] of await getCatalogDetails(need)) st.details.set(id, d);
}
const clearPlan = () => { st.plan.add.clear(); st.plan.remove.clear(); st.plan.orders.clear(); };
/** Null = it failed and already said why in the panel; the caller just stops. */
async function refreshAvatar(): Promise<Look | null> {
  try {
    const raw = await rbx<unknown>(AVATAR_URL, { fresh: true });
    st.cur = lookFromAvatar(raw); st.emotes = emotesFromAvatar(raw);
    await addDetails(st.cur.assets.map((a) => a.id));
    st.readError("");
    return st.cur;
  } catch (e) { st.readError(`Could not load your avatar: ${errMsg(e)}. Are you logged in?`); return null; }
}
/** RAP for the worn classic Limiteds (resale-data, at most 12 calls). Collectibles have no RAP here and fall back to their cheapest listing. */
async function loadRap(assets: WAsset[]) {
  const ids = assets.filter((a) => { const r = st.details.get(a.id)?.itemRestrictions; return r?.some((x) => x === "Limited" || x === "LimitedUnique") && !st.rap.has(a.id); }).slice(0, 12).map((a) => a.id);
  await Promise.all(ids.map((id) => getResaleData(id).then((d) => { if (d.recentAveragePrice) st.rap.set(id, d.recentAveragePrice); }).catch(() => undefined)));
}

// ── confirm card (the only way a state-changing request can leave this file) ─
type ConfirmSpec = { title: string; lines: string[]; notes?: string[]; steps: Step[]; confirmLabel: string; nameOf?: (id: number) => string; after?: () => Promise<void> };
function buildConfirm(host: HTMLElement) {
  st.confirm = (c: ConfirmSpec) => {
    const yes = h("button", { class: "rx-btn rx-danger", "data-rx": "confirm-yes" }, c.confirmLabel);
    const no = h("button", { class: "rx-btn rx-sec", "data-rx": "confirm-no" }, "Cancel");
    const result = h("div", { "data-rx": "confirm-result" });
    const card = h("div", { class: "rx-confirm", "data-rx": "confirm" },
      h("b", null, c.title),
      h("div", { class: "rx-hint" }, "This changes your Roblox account. Exactly this will happen:"),
      h("ul", null, ...c.lines.map((l) => h("li", null, l))),
      ...(c.notes ?? []).map((n) => h("div", { class: "rx-hint" }, n)),
      h("div", { class: "rx-hint" }, "Requests that will be sent, in order:"),
      h("ul", { class: "rx-req" }, ...c.steps.map((s) => h("li", null, `${s.method} ${s.url.replace("https://avatar.roblox.com", "")} (${s.label})`))),
      result, yes, no);
    no.onclick = () => closeAnimated(card, { remove: true });
    yes.onclick = async (event) => {
      if (!event.isTrusted) return;
      yes.setAttribute("disabled", ""); no.setAttribute("disabled", "");
      result.replaceChildren(h("div", { class: "rx-hint" }, "Sending…"));
      const r = await runSteps(c.steps, c.nameOf ?? ((id) => `#${id}`));
      gmRefresh();
      result.replaceChildren(...r.report.map((x) => h("div", { class: x.ok ? "rx-ok" : "rx-err", "data-rx": x.ok ? "step-ok" : "step-fail" }, x.text)));
      no.removeAttribute("disabled"); no.textContent = "Close";
      yes.remove();
      if (r.ok || r.report.some((x) => x.ok)) { try { await c.after?.(); await st.refreshAll(); st.redraw(); } catch { /* the write already happened; the list just stays stale */ } }
    };
    host.replaceChildren(card);
    card.scrollIntoView({ block: "nearest" });
  };
}

// ── small UI helpers ─────────────────────────────────────────────────────────
const chip = (t: string, cls = "") => h("span", { class: `rx-chip ${cls}` }, t);
const swatch = (hex: string, title: string) => h("span", { class: "rx-swatch", title, style: { background: hex } });
function pic(kind: "assets" | "users/outfits", id: number): HTMLElement {
  const ph = h("div", { class: "rx-ph" });
  thumb(kind, id, "150x150").then((u) => { if (u) ph.replaceWith(h("img", { src: u, alt: "", loading: "lazy" })); });
  return ph;
}
const typeLabel = (t: string | null) => t ?? "R6/R15 unknown";
const diffLine = (d: Diff) => d.noop ? "same as your avatar now" : [d.added.length && `+${d.added.length} to put on`, d.removed.length && `-${d.removed.length} to take off`, d.type && `${d.type.from} to ${d.type.to}`, (d.colors.length || d.scales.length) && "body differs"].filter(Boolean).join(" · ");

// ── drag and drop (pointer events; the buttons next to each row stay as the keyboard way to do the same thing) ──
// A row becomes a drag source: press and move more than a few pixels and a ghost follows the pointer. Zones under the pointer light up green or
// red (with the reason) while it is over them; releasing on a green zone lands the item with a short fly-in, anywhere else the ghost glides back.
// Mouse and pen drag from anywhere on the row; touch drags only from the grip so the list still scrolls. Escape cancels.
type Zone = { el: HTMLElement; verdict: () => DropVerdict; drop: () => void };
const DRAG_START_PX = 6;
function dragSource(row: HTMLElement, o: { label: string; img?: () => string | null; zones: () => Zone[]; onReject: (msg: string) => void }) {
  row.classList.add("rx-draggable");
  row.addEventListener("dragstart", (e) => e.preventDefault()); // the thumbnail <img> and links would start the browser's own drag (and cancel the pointer events)
  row.addEventListener("pointerdown", (e: PointerEvent) => {
    const t = e.target as HTMLElement;
    if (e.button !== 0 || !e.isPrimary || t.closest("a,button,input,select,textarea")) return;
    if (e.pointerType === "touch" && !t.closest(".rx-grip")) return;
    const sx = e.clientX, sy = e.clientY, box = row.getBoundingClientRect();
    const root = row.closest<HTMLElement>("#rx-av");
    let ghost: HTMLElement | null = null, hot: Zone | null = null, hotV: DropVerdict | null = null, zones: Zone[] = [];
    const at = (x: number, y: number, scale = 1) => { ghost!.style.transform = `translate(${x}px,${y}px) scale(${scale})`; };
    const setHot = (z: Zone | null) => {
      if (z === hot) return;
      hot = z; hotV = z ? z.verdict() : null;
      for (const q of zones) { if (q === z) { q.el.dataset.drop = hotV!.ok ? "ok" : "no"; q.el.dataset.dropMsg = hotV!.ok ? "Drop to add" : hotV!.reason; } else { q.el.dataset.drop = "idle"; delete q.el.dataset.dropMsg; } }
    };
    const begin = () => {
      zones = o.zones();
      const src = o.img?.();
      ghost = h("div", { class: "rx-ghost", "data-rx": "drag-ghost" }, src ? h("img", { src, alt: "" }) : null, h("span", null, o.label)) as HTMLElement;
      document.body.append(ghost);
      root?.classList.add("rx-dnd"); row.classList.add("rx-dragging");
      for (const z of zones) z.el.dataset.drop = "idle";
    };
    const hit = (x: number, y: number): Zone | null => zones.find((z) => { const r = z.el.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; }) ?? null;
    const move = (ev: PointerEvent) => {
      if (!ghost) { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < DRAG_START_PX) return; begin(); }
      at(ev.clientX - (sx - box.left) + 8, ev.clientY - (sy - box.top) + 8);
      setHot(hit(ev.clientX, ev.clientY));
    };
    const fly = (x: number, y: number, scale: number) => {
      const g = ghost!;
      g.style.transition = "transform var(--rx-dur-3) var(--rx-ease), opacity var(--rx-dur-3) var(--rx-ease)";
      void g.offsetWidth;
      at(x, y, scale); g.style.opacity = "0";
      const ms = parseFloat(getComputedStyle(g).transitionDuration) * 1000 || 0; // 0 under prefers-reduced-motion
      if (ms > 0) setTimeout(() => g.remove(), ms + 60); else g.remove();
    };
    const end = (ev: PointerEvent | null) => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel); window.removeEventListener("keydown", key, true);
      if (!ghost) return; // never moved far enough: it was a plain click
      const swallow = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
      window.addEventListener("click", swallow, { capture: true, once: true }); setTimeout(() => window.removeEventListener("click", swallow, true), 0);
      const z = ev ? hot : null, v = z ? hotV : null;
      root?.classList.remove("rx-dnd"); row.classList.remove("rx-dragging");
      for (const q of zones) { delete q.el.dataset.drop; delete q.el.dataset.dropMsg; }
      if (z && v?.ok) {
        const r = z.el.getBoundingClientRect(), g = ghost.getBoundingClientRect();
        fly(r.left + r.width / 2 - g.width * 0.15, r.top + r.height / 2 - g.height * 0.15, 0.3);
        z.drop();
        z.el.classList.add("rx-landed"); setTimeout(() => z.el.classList.remove("rx-landed"), 400);
      } else {
        if (z && v && !v.ok) o.onReject(v.reason);
        fly(box.left, box.top, 1);
      }
    };
    const up = (ev: PointerEvent) => end(ev);
    const cancel = () => end(null);
    const key = (ev: KeyboardEvent) => { if (ev.key === "Escape") { ev.stopPropagation(); end(null); } };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); window.addEventListener("pointercancel", cancel); window.addEventListener("keydown", key, true);
  });
}

// ── live 3D preview ──────────────────────────────────────────────────────────
// Shows a Look in 3D via the shared viewer (POST /v1/avatar/render → CDN model). Updates are DEBOUNCED and DEDUPED by the
// render definition hash, so rapid edits never spam the rate-limited render route: at most one render is ever in flight, and
// re-showing a look already built this visit is free (the viewer caches per definition). Instant optimistic UI lives in the
// item lists; this preview "catches up" after the debounce. Nothing renders until update() is called with a look.
const PREVIEW_DEBOUNCE = 400;
type Preview = { el: HTMLElement; update: (look: Look | null) => void; destroy: () => void };
function preview3d(): Preview {
  const stage = h("div", { class: "rx-stage", "data-rx": "preview-stage" }, h("div", { class: "rx-stage-skel" }));
  const badge = h("div", { class: "rx-stage-badge", "data-rx": "preview-status", hidden: true }, h("span", { class: "rx-spin" }), "Updating…") as HTMLElement;
  const note = h("div", { class: "rx-stage-note", "data-rx": "preview-note" });
  const el = h("div", { class: "rx-stage-wrap", "data-rx": "preview" }, stage, badge, note);
  let handle: ViewerHandle | null = null, shownKey = "", seq = 0, timer = 0, pending: Look | null = null, firstDone = false;

  const run = async () => {
    const look = pending;
    if (!el.isConnected || !look?.assets) return;
    let body: RenderBody, key: string;
    try { body = renderBody(lookToV2(look)); key = definitionKey(body); } catch { return; }
    if (key === shownKey && handle) { badge.hidden = true; return; } // this exact look is already on screen
    const my = ++seq;
    badge.hidden = false; note.textContent = "";
    try {
      const viewer = await loadViewer();
      if (my !== seq) return;
      handle?.destroy();
      handle = viewer.mountViewer(stage, body);
      shownKey = key;
      await handle.ready;
      if (my !== seq) return;
      firstDone = true; badge.hidden = true;
    } catch (e) {
      if (my !== seq) return;
      const err = asAvatar3dError(e);
      handle = null;
      badge.hidden = true; stage.replaceChildren();
      note.textContent = plainNote(err.kind, err.retryAfter);
    }
  };
  const update = (look: Look | null) => {
    pending = look;
    if (!look) { clearTimeout(timer); return; }
    badge.hidden = false;
    clearTimeout(timer);
    timer = window.setTimeout(run, firstDone ? PREVIEW_DEBOUNCE : 0);
  };
  const destroy = () => { seq++; clearTimeout(timer); handle?.destroy(); handle = null; firstDone = false; };
  return { el, update, destroy };
}

// ── 1. current avatar summary (+ live 3D preview, copy tools, shareable look code) ──
function summaryPane(): { el: HTMLElement; render: () => void; destroy: () => void } {
  const el = h("div", { "data-pane": "summary" });
  const pv = st.cfg.studio3d ? preview3d() : null;
  let imported: Look | null = null; // a look being previewed from an imported code (never applied)

  const shareSection = (cur: Look): HTMLElement => {
    const idsBtn = h("button", { class: "rx-btn rx-sec", "data-rx": "copy-ids", onclick: () => copyText(idsBtn, assetIdsText(cur)) }, "Copy asset ids") as HTMLButtonElement;
    const listBtn = h("button", { class: "rx-btn rx-sec", "data-rx": "copy-list", onclick: () => copyText(listBtn, itemListText(cur)) }, "Copy item list") as HTMLButtonElement;
    const code = h("input", { class: "rx-code", type: "text", readonly: true, "data-rx": "lookcode-out", value: encodeLook(cur) }) as HTMLInputElement;
    const codeBtn = h("button", { class: "rx-btn rx-sec", "data-rx": "copy-code", onclick: () => copyText(codeBtn, code.value) }, "Copy look code") as HTMLButtonElement;
    const inp = h("input", { type: "text", placeholder: "Paste a look code to preview", "data-rx": "lookcode-in" }) as HTMLInputElement;
    const status = h("span", { class: "rx-hint", "data-rx": "lookcode-status" });
    const importBtn = h("button", { class: "rx-btn rx-sec", "data-rx": "lookcode-import", onclick: () => {
      const look = decodeLook(inp.value);
      if (!look) { status.textContent = "That is not a valid Roxtra look code."; return; }
      imported = look; status.textContent = ""; render();
    } }, "Preview look code");
    return h("div", { class: "rx-sum", "data-rx": "share" },
      h("div", { class: "rx-row" }, idsBtn, listBtn, codeBtn),
      h("div", { class: "rx-row" }, code),
      h("div", { class: "rx-hint" }, "A look code is a local string that encodes a look's items, colours and scales. Importing one only previews it here; it never changes your avatar."),
      h("div", { class: "rx-row" }, inp, importBtn, status));
  };

  const render = () => {
    const cur = st.cur;
    if (!cur) { el.replaceChildren(h("div", { class: "rx-hint" }, "Loading your avatar…")); return; }
    const cost = costOf(cur.assets, st.details);
    const val = limitedValue(cur.assets, st.details, st.rap);
    const parts: Node[] = [];
    if (pv) parts.push(pv.el);
    if (imported) {
      const back = h("button", { class: "rx-btn rx-sec", "data-rx": "lookcode-back", onclick: () => { imported = null; render(); } }, "Show my avatar");
      const load = st.cfg.multi ? h("button", { class: "rx-btn", "data-rx": "lookcode-load", onclick: () => {
        clearPlan();
        for (const a of cur.assets) if (!imported!.assets.some((x) => x.id === a.id)) st.plan.remove.add(a.id);
        for (const a of imported!.assets) if (!cur.assets.some((x) => x.id === a.id)) st.plan.add.set(a.id, a);
        imported = null; render();
      } }, "Load into Wear plan") : null;
      parts.push(h("div", { class: "rx-banner", "data-rx": "import-banner" }, h("b", null, "Previewing an imported look"),
        ` — ${typeLabel(imported.type)}, ${imported.assets.length} item${imported.assets.length === 1 ? "" : "s"} (ids ${assetIdsText(imported) || "none"}). Not applied.`, back, load));
    }
    parts.push(h("div", { class: "rx-chips" },
      chip(typeLabel(cur.type), "rx-chip-type"), chip(`${cur.assets.length} worn items`),
      h("span", { class: "rx-chip", "data-rx": "cost" }, `Outfit cost ${R(cost.total)}`),
      h("span", { class: "rx-chip", "data-rx": "limited-value" }, val.lines.length ? `Limited value ${R(val.total)} (${val.lines.length} limited${val.lines.length === 1 ? "" : "s"})` : "No Limiteds worn")));
    parts.push(h("div", { class: "rx-sum", "data-rx": "cost-text" },
      `Buying everything at today's prices: ${R(cost.total)}${cost.exact ? "" : " or more"}. ${cost.text}.`,
      val.lines.length ? h("div", { class: "rx-hint" }, "Limited value uses RAP where Roblox has one, otherwise the cheapest listing: ", val.lines.map((l) => `${l.name} ${l.source === "none" ? "no data" : R(l.value) + (l.source === "rap" ? " RAP" : " listed")}`).join(" · ")) : null));
    for (const g of groupAssets(cur.assets)) {
      parts.push(h("h4", null, `${g.title} (${g.items.length})`), h("div", { class: "rx-grid rx-small" }, g.items.map((a) => itemTile(a, st.details.get(a.id)))));
    }
    if (cur.colors) {
      parts.push(h("h4", null, "Body colours"), h("div", { class: "rx-colors", "data-rx": "colors" },
        COLOR_KEYS.map((k) => h("div", { class: "rx-cpart" }, swatch(cur.colors![k], `${COLOR_LABEL[k]} ${cur.colors![k]}`), h("span", null, COLOR_LABEL[k]), h("span", { class: "rx-hint" }, cur.colors![k])))));
    }
    if (cur.scales) parts.push(h("h4", null, "Body scales"), h("div", { class: "rx-sum", "data-rx": "scales" }, SCALE_KEYS.map((k) => `${k} ${Math.round(cur.scales![k] * 100) / 100}`).join(" · ")));
    parts.push(h("h4", null, "Share and copy"), shareSection(cur));
    el.replaceChildren(...parts);
    pv?.update(imported ?? cur);
  };
  return { el, render, destroy: () => pv?.destroy() };
}

// ── 2. outfits manager ───────────────────────────────────────────────────────
type OutRow = { id: number; name: string; look?: Look; cost?: Cost; diff?: Diff; open: boolean; busy: boolean; el: HTMLElement };
function outfitsPane(): { el: HTMLElement; render: () => void; reload: () => void } {
  const rows: OutRow[] = [];
  let token: string | null = null, started = false, busy = false, nonce = 0;
  const list = h("div", null), note = h("div", { class: "rx-hint" });
  const q = h("input", { type: "search", placeholder: "Search outfits by name", "data-rx": "outfit-search" }) as HTMLInputElement;
  const more = h("button", { class: "rx-btn rx-sec", "data-rx": "outfits-more" }, "Load more outfits");
  const detailsBtn = h("button", { class: "rx-btn rx-sec", "data-rx": "outfits-details" }, "Load item counts and cost (10 more)");
  const el = h("div", { "data-pane": "outfits" });
  const saveHost = h("div", null);

  const detail = async (row: OutRow) => {
    if (row.look || row.busy) return;
    row.busy = true;
    try { row.look = lookFromOutfit(await rbx<unknown>(outfitDetailsUrl(row.id), { ttl: 600_000, retry429: false })); }
    catch { row.busy = false; return; }
    row.busy = false;
  };
  const finish = async (batch: OutRow[]) => {
    await addDetails(batch.flatMap((r) => r.look?.assets.map((a) => a.id) ?? []));
    if (!st.cur) await refreshAvatar();
    for (const r of batch) if (r.look) { r.cost = costOf(r.look.assets, st.details); if (st.cur) r.diff = diffLooks(st.cur, r.look); }
  };
  const loadDetails = async (batch: OutRow[]) => { await Promise.all(batch.map(detail)); await finish(batch); draw(); };

  const wear = async (r: OutRow) => {
    if (!await refreshAvatar()) return;
    await loadDetails([r]);
    if (!r.look || !st.cur) { note.textContent = `Could not load "${r.name}".`; return; }
    // deleted or moderated items (brokenOutfit.ts): named in the confirm and left out, so the rest is worn
    const bad = await unavailableIn(r.look.assets).catch(() => []);
    const target = bad.length ? withoutAssets(r.look, bad) : r.look;
    const steps = wearOutfitSteps(st.cur, target);
    const d = diffLooks(st.cur, target);
    st.confirm({ title: bad.length ? `Wear the outfit "${r.name}" without ${badgeText(bad.length).replace(" unavailable", "")} that Roblox no longer has` : `Wear the outfit "${r.name}"`,
      lines: [...(bad.length ? [`Left out, unavailable on Roblox (deleted or moderated): ${bad.map(itemLine).join(", ")}`] : []), ...describeDiff(d)], steps, confirmLabel: bad.length ? "Wear the rest" : "Wear this outfit",
      notes: ["Items in the outfit that you no longer own, or that are off sale, are refused by Roblox and listed in the result."],
      nameOf: (id) => r.look?.assets.find((a) => a.id === id)?.name ?? `#${id}` });
  };
  const replace = async (r: OutRow) => {
    if (!await refreshAvatar()) return;
    await loadDetails([r]);
    if (!r.look || !st.cur) { note.textContent = `Could not load "${r.name}".`; return; }
    const d = diffLooks(r.look, st.cur); // outfit as it is now -> your avatar as it is now
    const step = overwriteOutfitStep(r.id, r.name, st.cur);
    st.confirm({ title: `Replace the outfit "${r.name}" with your current avatar`, lines: [`The outfit keeps its name "${r.name}" and now holds ${st.cur.assets.length} items (it held ${r.look.assets.length}).`, ...describeDiff(d, { add: "Added to the outfit", remove: "Removed from the outfit" })],
      steps: [step], confirmLabel: "Overwrite this outfit", notes: ["The old contents of this outfit are lost."],
      after: async () => { r.look = undefined; r.diff = undefined; r.cost = undefined; } });
  };

  const rowEl = (r: OutRow): HTMLElement => {
    const meta = r.look
      ? `${r.look.assets.length} items · ${r.cost ? R(r.cost.total) : "…"} · ${typeLabel(r.look.type)}`
      : "item count and cost: not loaded yet";
    const btns: Node[] = [h("button", { class: "rx-btn rx-sec", "data-rx": "outfit-details", onclick: async () => { r.open = !r.open; if (!r.look) await loadDetails([r]); else draw(); } }, r.open ? "Hide changes" : "What would change")];
    if (st.cfg.wear) btns.push(h("button", { class: "rx-btn", "data-rx": "outfit-wear", onclick: () => wear(r) }, "Wear…"));
    if (st.cfg.save) btns.push(h("button", { class: "rx-btn rx-sec", "data-rx": "outfit-replace", onclick: () => replace(r) }, "Replace with current look…"));
    const body: Node[] = [h("div", { class: "rx-oname", title: r.name }, r.name), h("div", { class: "rx-hint", "data-rx": "outfit-meta" }, meta, r.diff ? ` · ${diffLine(r.diff)}` : ""), ...btns];
    if (r.open && r.diff && r.look) body.push(h("ul", { class: "rx-diff", "data-rx": "outfit-diff" }, describeDiff(r.diff).map((l) => h("li", null, l)),
      r.cost ? h("li", { "data-rx": "outfit-cost-text" }, `Cost: ${r.cost.text}${r.cost.exact ? "" : " (a lower bound)"}`) : null));
    return h("div", { class: "rx-outfit", "data-outfit": String(r.id) }, pic("users/outfits", r.id), h("div", { class: "rx-oinfo" }, body));
  };
  function draw() {
    const needle = q.value.trim().toLowerCase();
    const shown = rows.filter((r) => !needle || r.name.toLowerCase().includes(needle));
    list.replaceChildren(...shown.map((r) => (r.el = rowEl(r))));
    const have = rows.filter((r) => r.look).length;
    note.textContent = started ? `${rows.length} outfit${rows.length === 1 ? "" : "s"} loaded${needle ? `, ${shown.length} match` : ""} · details for ${have}` : "";
    more.style.display = token ? "" : "none";
    detailsBtn.style.display = rows.some((r) => !r.look) ? "" : "none";
  }
  const load = async () => {
    if (busy) return; busy = true; started = true;
    const my = nonce;
    try {
      const uid = st.uid || (st.uid = await requireViewerId());
      const r = await rbx<{ data?: { id: number; name: string }[]; paginationToken?: string }>(outfitsUrl(uid, token), { ttl: 0, retry429: false });
      if (my !== nonce) return;
      for (const o of r.data ?? []) if (Number.isSafeInteger(o.id) && !rows.some((x) => x.id === o.id)) rows.push({ id: o.id, name: String(o.name ?? `Outfit ${o.id}`), open: false, busy: false, el: h("div") });
      token = r.paginationToken || null;
      note.textContent = "";
    } catch (e) { note.textContent = `Could not load outfits: ${errMsg(e)}`; }
    finally { busy = false; draw(); }
  };
  q.oninput = draw;
  more.onclick = load;
  detailsBtn.onclick = async () => {
    const batch = rows.filter((r) => !r.look).slice(0, 10);
    detailsBtn.setAttribute("disabled", "");
    await loadDetails(batch);
    detailsBtn.removeAttribute("disabled");
  };

  const toolbar: Node[] = [q, detailsBtn];
  if (st.cfg.save) {
    toolbar.push(h("button", { class: "rx-btn rx-sec", "data-rx": "outfit-save", onclick: async () => {
      if (!await refreshAvatar()) return;
      const cur = st.cur!;
      const name = h("input", { type: "text", placeholder: "Outfit name", value: "Roxtra look", "data-rx": "save-name", maxlength: "100" }) as HTMLInputElement;
      const go = h("button", { class: "rx-btn", "data-rx": "save-review" }, "Review…");
      const err = h("span", { class: "rx-err" });
      go.onclick = () => {
        const bad = checkOutfitName(name.value);
        if (bad) { err.textContent = bad; return; }
        err.textContent = "";
        const step = createOutfitStep(name.value, cur);
        st.confirm({ title: `Save your current look as a new outfit "${name.value.trim()}"`,
          lines: [`${typeLabel(cur.type)} avatar with ${cur.assets.length} items: ${cur.assets.map((a) => a.name).join(", ") || "none"}`, cur.colors ? `Body colours: ${COLOR_KEYS.map((k) => `${COLOR_LABEL[k]} ${cur.colors![k]}`).join(", ")}` : "Body colours: not loaded (left out)", cur.scales ? `Body scales: ${SCALE_KEYS.map((k) => `${k} ${Math.round(cur.scales![k] * 100) / 100}`).join(", ")}` : "Body scales: not loaded (left out)"],
          steps: [step], confirmLabel: "Create this outfit", notes: ["Uses one of your outfit slots. Roblox refuses with 'You already have the maximum number of outfits' when you are full."],
          after: async () => { saveHost.replaceChildren(); rows.length = 0; token = null; nonce++; busy = false; await load(); } });
      };
      saveHost.replaceChildren(h("div", { class: "rx-row" }, name, go, err));
    } }, "Save current look as new outfit…"));
  }
  el.append(h("div", { class: "rx-row" }, ...toolbar), saveHost, note, list, h("div", { class: "rx-more" }, more));
  return { el, render: () => { if (!started) load(); else { for (const r of rows) if (r.look && st.cur) r.diff = diffLooks(st.cur, r.look); draw(); } }, reload: () => { rows.length = 0; token = null; started = false; nonce++; busy = false; load(); } };
}

// ── 3. owned items search ────────────────────────────────────────────────────
type CatState = { token: string | null; pages: number; autoPages: number; loading: boolean; done: boolean };
function itemsPane(): { el: HTMLElement; render: () => void; destroy: () => void } {
  const items: OwnedItem[] = [];
  const cats = new Map<number, CatState>();
  const el = h("div", { "data-pane": "items" });
  const sel = h("select", { "aria-label": "Load a category", "data-rx": "item-category" }) as HTMLSelectElement;
  const q = h("input", { type: "search", placeholder: "Name or id", "data-rx": "item-q" }) as HTMLInputElement;
  const cr = h("input", { type: "search", placeholder: "Creator", "data-rx": "item-creator" }) as HTMLInputElement;
  const tf = h("select", { "aria-label": "Filter loaded categories", "data-rx": "item-type" }) as HTMLSelectElement;
  const list = h("div", { "data-rx": "item-list" }), note = h("div", { class: "rx-hint", "data-rx": "item-note" });
  const more = h("button", { class: "rx-btn rx-sec", "data-rx": "items-more" }, "Load more");
  const tray = h("div", { class: "rx-tray", "data-rx": "recent-tray" });
  let rulesDone = false;

  // drag-to-add: the 3D preview and the plan strip are the drop zones (only with the wear plan on); the "+ Wear plan" button does the same by keyboard
  const pv = st.cfg.multi && st.cfg.studio3d ? preview3d() : null;
  pv?.el.classList.add("rx-compact");
  const strip = st.cfg.multi ? h("div", { class: "rx-dropstrip", "data-rx": "plan-strip" }) : null;
  const dropStatus = h("div", { class: "rx-hint", role: "status", "aria-live": "polite", "data-rx": "drop-status" });
  let justAdded = 0;
  const asW = (i: OwnedItem): WAsset => ({ id: i.id, name: i.name, assetType: { id: i.typeId, name: i.typeName } });
  const verdictFor = (i: OwnedItem): DropVerdict => (st.cur ? dropVerdict(st.cur.assets, [...st.plan.add.values()], st.plan.remove, asW(i), st.rules, st.caps) : { ok: false, reason: "Your avatar is still loading" });
  const zonesFor = (i: OwnedItem): Zone[] => [...(pv ? [pv.el] : []), ...(strip ? [strip] : [])].map((zel) => ({ el: zel, verdict: () => verdictFor(i), drop: () => { dropStatus.textContent = ""; addToPlan(i); } }));
  const drawStrip = () => {
    if (!strip) return;
    const adds = [...st.plan.add.values()];
    strip.replaceChildren(h("b", null, "Wear plan"), ` ${adds.length || st.plan.remove.size ? `(${adds.length} to put on, ${st.plan.remove.size} to take off) ` : "is empty "}`,
      h("span", { class: "rx-hint" }, "Drag an owned item onto the 3D preview or here, or press + Wear plan. Review and apply on the Wear plan tab."),
      ...(adds.length ? [h("div", { class: "rx-chips" }, adds.map((a) => h("span", { class: `rx-chip${a.id === justAdded ? " rx-chip-new" : ""}`, "data-rx": "plan-chip", "data-asset": String(a.id) }, a.name)))] : []));
    justAdded = 0;
  };
  const paintPlan = () => {
    if (!pv || !st.cur) return;
    pv.update({ ...st.cur, assets: applyOrders(buildPlan(st.cur.assets, [...st.plan.add.values()], st.plan.remove, st.rules, st.caps).assets, st.plan.orders) });
  };

  const addToPlan = (i: OwnedItem) => { st.plan.add.set(i.id, asW(i)); st.plan.remove.delete(i.id); pushRecent(i); justAdded = i.id; st.onPlan(); };
  const drawTray = () => {
    tray.replaceChildren();
    if (!st.cfg.multi || !recent.length) { tray.style.display = "none"; return; }
    tray.style.display = "";
    tray.append(h("span", { class: "rx-hint" }, "Recent:"), ...recent.map((i) => {
      const added = st.plan.add.has(i.id) || st.cur?.assets.some((a) => a.id === i.id && !st.plan.remove.has(a.id));
      return h("span", { class: "rx-chip", "data-recent": String(i.id), title: `${i.name} · ${i.typeName}`, onclick: () => { if (!added) addToPlan(i); } }, added ? [icon("check", 14), ` ${i.name}`] : [icon("plus", 14), ` ${i.name}`]);
    }));
  };

  const fillSelects = () => {
    const ch = typeChoices(st.rules);
    sel.replaceChildren(h("option", { value: "" }, "Load a category…"), ...ch.map((g) => h("optgroup", { label: g.group }, g.types.map((t) => h("option", { value: String(t.id) }, t.name)))));
  };
  const loadedTypes = () => [...cats.keys()];
  const refreshTypeFilter = () => {
    const keep = tf.value;
    tf.replaceChildren(h("option", { value: "0" }, `All loaded categories (${cats.size})`), ...loadedTypes().map((id) => {
      const n = items.find((i) => i.typeId === id)?.typeName ?? sel.querySelector(`option[value="${id}"]`)?.textContent ?? String(id);
      return h("option", { value: String(id) }, n);
    }));
    if ([...tf.options].some((o) => o.value === keep)) tf.value = keep;
  };
  const typeName = (id: number) => (st.rules?.wearableAssetTypes ?? []).find((t) => t.id === id)?.name ?? typeChoices(st.rules).flatMap((g) => g.types).find((t) => t.id === id)?.name ?? `Type ${id}`;

  const loadPage = async (typeId: number, auto: boolean, cont = false): Promise<void> => {
    const c = cats.get(typeId) ?? { token: null, pages: 0, autoPages: 0, loading: false, done: false };
    cats.set(typeId, c);
    if (c.loading || c.done) return;
    if (auto && !cont && c.pages > 0) return; // already loaded once: further pages only through Load more
    if (auto) { if (!autoLoadAllowed(c.autoPages)) return; c.autoPages++; }
    c.loading = true; draw();
    try {
      const r = await rbx<{ avatarInventoryItems?: { itemId?: number; itemName?: string }[]; nextPageToken?: string }>(inventoryUrl(typeId, c.token), { private: true, ttl: 60_000, retry429: false });
      const raw = (r.avatarInventoryItems ?? []).filter((x) => Number.isSafeInteger(x.itemId) && (x.itemId as number) > 0);
      const info = await getCatalogDetails(raw.map((x) => x.itemId as number)).catch(() => new Map<number, CatalogItem>());
      for (const x of raw) {
        const id = x.itemId as number;
        if (items.some((i) => i.id === id && i.typeId === typeId)) continue;
        const d = info.get(id); if (d) st.details.set(id, d);
        const it: OwnedItem = { id, name: d?.name || x.itemName || `#${id}`, typeId, typeName: typeName(typeId), creator: d?.creatorName };
        items.push(it); rememberLoaded(it);
      }
      c.token = r.nextPageToken || null; c.pages++; c.done = !c.token;
    } catch (e) { note.textContent = `Could not load: ${errMsg(e)}`; c.done = false; }
    c.loading = false;
    // typed a search and nothing matched yet: one more page on its own, but never beyond MAX_AUTO_PAGES
    refreshTypeFilter(); draw();
    if (auto && c.token && !filterItems(items, { q: q.value, typeId, creator: cr.value }).length && (q.value.trim() || cr.value.trim())) await loadPage(typeId, true, true);
  };

  const row = (i: OwnedItem): HTMLElement => {
    const d = st.details.get(i.id);
    const c = d ? classify(d) : null;
    const p = !c ? "" : c.kind === "limited" ? `Limited · ${c.price ? R(c.price) : "no listing"}` : c.kind === "free" ? "Free" : c.kind === "onsale" ? R(c.price!) : "Off sale";
    const btns: Node[] = [];
    if (st.cfg.multi) {
      const added = st.plan.add.has(i.id) || st.cur?.assets.some((a) => a.id === i.id && !st.plan.remove.has(a.id));
      btns.push(h("button", { class: "rx-btn rx-sec", "data-rx": "plan-add", ...(added ? { disabled: true } : {}), onclick: () => addToPlan(i) }, added ? "In plan" : "+ Wear plan"));
    }
    const rowEl = h("div", { class: "rx-item", "data-item": String(i.id) }, pic("assets", i.id),
      h("div", { class: "rx-meta" }, h("a", { href: `https://www.roblox.com/catalog/${i.id}`, target: "_blank", rel: "noopener" }, i.name), h("div", { class: "rx-hint" }, [i.typeName, i.creator && `by ${i.creator}`, p].filter(Boolean).join(" · "))), ...btns);
    if (st.cfg.multi && !(st.plan.add.has(i.id) || st.cur?.assets.some((a) => a.id === i.id && !st.plan.remove.has(a.id)))) {
      rowEl.prepend(h("span", { class: "rx-grip", "aria-hidden": "true", title: "Drag onto the 3D preview or the wear plan" }, "\u22EE\u22EE"));
      dragSource(rowEl, { label: i.name, img: () => rowEl.querySelector("img")?.getAttribute("src") ?? null, zones: () => zonesFor(i), onReject: (m) => { dropStatus.textContent = m; dropStatus.className = "rx-err"; } });
    }
    return rowEl;
  };
  function draw() {
    const f = { q: q.value, typeId: Number(tf.value) || 0, creator: cr.value };
    const hits = filterItems(items, f);
    list.replaceChildren(...hits.slice(0, 150).map(row));
    const loading = [...cats.values()].some((c) => c.loading);
    note.textContent = !cats.size ? "Pick a category to load your owned items from it. Roblox limits how fast these lists can be read, so each category loads one page (up to 50 items) at a time."
      : `${hits.length} match${hits.length === 1 ? "" : "es"}${hits.length > 150 ? " (first 150 shown)" : ""} · ${items.length} items loaded from ${cats.size} categor${cats.size === 1 ? "y" : "ies"}${loading ? " · loading…" : ""}`;
    const c = f.typeId ? cats.get(f.typeId) : undefined;
    more.style.display = c && c.token ? "" : "none";
    if (!f.typeId && [...cats.values()].some((x) => x.token)) note.textContent += " · choose one category in the filter to load more of it";
    drawTray(); drawStrip();
  }
  sel.onchange = () => { const id = Number(sel.value); sel.value = ""; if (id) { void loadPage(id, true); refreshTypeFilter(); tf.value = String(id); draw(); } };
  more.onclick = () => { const id = Number(tf.value); if (id) loadPage(id, false); };
  q.oninput = draw; cr.oninput = draw; tf.onchange = draw;
  el.append(...(pv ? [pv.el] : []), ...(strip ? [strip, dropStatus] : []), h("div", { class: "rx-row" }, sel, tf), h("div", { class: "rx-row" }, q, cr), tray, note, list, h("div", { class: "rx-more" }, more));
  fillSelects(); refreshTypeFilter(); draw();
  return { el, destroy: () => pv?.destroy(), render: () => { paintPlan(); if (!rulesDone) { rulesDone = true; ensureRules().then(() => { fillSelects(); draw(); }); } else draw(); } };
}

// ── 4a. multi-equip plan (the headline: equip MANY accessories at once) ──────
function planPane(): { el: HTMLElement; render: () => void; destroy: () => void } {
  const el = h("div", { "data-pane": "plan" });
  const pv = st.cfg.studio3d ? preview3d() : null;
  const capA = () => st.caps.accessories, capL = () => st.caps.layered;
  const render = () => {
    const cur = st.cur;
    if (!cur) { el.replaceChildren(h("div", { class: "rx-hint" }, "Loading your avatar…")); return; }
    const adds = [...st.plan.add.values()];
    const plan = buildPlan(cur.assets, adds, st.plan.remove, st.rules, st.caps);
    const ordered = applyOrders(plan.assets, st.plan.orders); // the plan with any layer-order moves applied
    const dirty = st.plan.add.size > 0 || st.plan.remove.size > 0 || st.plan.orders.size > 0;
    const acc = plan.limits.accessories, lay = plan.limits.layered;
    const parts: Node[] = [];
    if (pv) parts.push(pv.el);
    parts.push(h("div", { class: "rx-sum" }, "Roblox's editor swaps an accessory of the same type for a new one. This plan sends your whole worn list in one request instead, so several of the same type can be worn together. ",
      h("span", { class: acc >= capA() ? "rx-full" : "", "data-rx": "limit-acc" }, `Accessories ${acc}/${capA()}`), " · ",
      h("span", { class: lay >= capL() ? "rx-full" : "", "data-rx": "limit-lay" }, `Layered clothing ${lay}/${capL()}`),
      h("div", { class: "rx-hint" }, `Roxtra's cap is ${capA()} (set it in Roxtra settings → Avatar). Roblox's API docs list no limit; the server answers "Failed to wear asset" or lists invalid ids when it refuses.`)));
    if (acc > EDITOR_ACCESSORY_CAP) parts.push(h("div", { class: "rx-over", "data-rx": "beyond-editor" }, `${acc} accessories is more than Roblox's own editor allows (${EDITOR_ACCESSORY_CAP}); only the avatar API accepts this.`));
    if (plan.beyondEditor.length) parts.push(h("div", { class: "rx-over", "data-rx": "beyond" }, `Beyond the editor's per-type rule: ${plan.beyondEditor.map((b) => `${b.name} ${b.count} (editor ${b.max})`).join(", ")}`));
    for (const e of plan.errors) parts.push(h("div", { class: "rx-err", "data-rx": "plan-error" }, `Skipped: ${e}`));
    parts.push(h("h4", null, "Worn now (tick to take off)"));
    parts.push(...cur.assets.map((a) => {
      const cb = h("input", { type: "checkbox", "data-rx": "plan-remove", "data-asset": String(a.id) }) as HTMLInputElement;
      cb.checked = st.plan.remove.has(a.id);
      cb.onchange = () => { cb.checked ? st.plan.remove.add(a.id) : st.plan.remove.delete(a.id); render(); };
      return h("label", { class: "rx-row" }, cb, `${a.name} `, h("span", { class: "rx-hint" }, a.assetType.name));
    }));
    parts.push(h("h4", null, `To put on (${adds.length})`));
    if (!adds.length) parts.push(h("div", { class: "rx-hint" }, "Nothing yet. Add items from the Owned items tab with + Wear plan, or load a look code / outfit."));
    parts.push(...adds.map((a) => h("div", { class: "rx-row", "data-rx": "plan-add-row" }, `${a.name} `, h("span", { class: "rx-hint" }, a.assetType.name),
      h("button", { class: "rx-btn rx-sec", onclick: () => { st.plan.add.delete(a.id); st.onPlan(); } }, "Remove"))));
    // Layered clothing order: outermost first, one step at a time (RoGold's move up/down). Sent as meta.order in the same set-wearing-assets.
    const layers = layerSequence(ordered).reverse();
    if (layers.length >= 2) {
      parts.push(h("h4", null, `Layered clothing order (${layers.length})`), h("div", { class: "rx-hint" }, "Top is the outermost layer, drawn over the ones below it. Moves are part of the plan: nothing is sent until you review and apply."));
      layers.forEach((a, i) => {
        const move = (dir: "out" | "in") => { const moved = moveLayered(ordered, a.id, dir); if (!moved) return; st.plan.orders.clear(); for (const [id, o] of layerOrders(moved)) st.plan.orders.set(id, o); st.onPlan(); };
        parts.push(h("div", { class: "rx-layer", "data-rx": "layer-row", "data-asset": String(a.id) }, h("span", { class: "rx-hint" }, `#${layers.length - i}`), h("span", { style: { flex: "1", minWidth: "0" } }, `${a.name} `, h("span", { class: "rx-hint" }, a.assetType.name)),
          h("button", { class: "rx-btn rx-sec", "data-rx": "layer-out", "aria-label": `Move ${a.name} outward`, ...(i === 0 ? { disabled: true } : {}), onclick: () => move("out") }, "Outward"),
          h("button", { class: "rx-btn rx-sec", "data-rx": "layer-in", "aria-label": `Move ${a.name} inward`, ...(i === layers.length - 1 ? { disabled: true } : {}), onclick: () => move("in") }, "Inward")));
      });
    }
    const review = h("button", { class: "rx-btn", "data-rx": "plan-review", ...(dirty ? {} : { disabled: true }) }, "Review and apply…");
    review.onclick = async () => {
      const fresh = await refreshAvatar();
      if (!fresh) return;
      const p2 = buildPlan(fresh.assets, [...st.plan.add.values()], st.plan.remove, st.rules, st.caps);
      const fin = applyOrders(p2.assets, st.plan.orders);
      const reordered = st.plan.orders.size > 0 && layerSequence(fin).length >= 2;
      const d = diffLooks(fresh, { ...fresh, assets: fin });
      const step = wearStep(reordered ? applyLayerMeta(fin) : fin, `Set worn items (${fin.length})${reordered ? " with layer order" : ""}`);
      st.confirm({ title: "Wear this exact set of items", lines: [...describeDiff(d), ...(reordered ? [`Layer order, innermost to outermost: ${layerSequence(fin).map((a) => a.name).join(" > ")}`] : []), `After this you wear ${p2.assets.length} items: accessories ${p2.limits.accessories}/${capA()}, layered clothing ${p2.limits.layered}/${capL()}.`,
        ...(p2.limits.accessories > EDITOR_ACCESSORY_CAP ? [`This is more accessories (${p2.limits.accessories}) than Roblox's own editor allows (${EDITOR_ACCESSORY_CAP}).`] : []),
        ...p2.beyondEditor.map((b) => `More ${b.name} than the editor allows (${b.count}, editor ${b.max}): only the API accepts this.`), ...p2.errors.map((e) => `Not added: ${e}`)],
        steps: [step], confirmLabel: `Wear these ${p2.assets.length} items`, notes: ["Roblox replaces the whole worn list with this one. Items you do not own are refused and listed in the result."],
        nameOf: (id) => [...p2.assets, ...fresh.assets].find((a) => a.id === id)?.name ?? `#${id}`,
        after: async () => { clearPlan(); } });
    };
    parts.push(h("div", { class: "rx-row" }, review, dirty ? h("button", { class: "rx-btn rx-sec", "data-rx": "plan-clear", onclick: () => { clearPlan(); st.onPlan(); } }, "Clear plan") : null));
    el.replaceChildren(...parts);
    pv?.update({ ...cur, assets: ordered }); // optimistic draft: the list above updated instantly, the 3D catches up
  };
  return { el, render, destroy: () => pv?.destroy() };
}

// ── 4b. body scales, exact colours, R6/R15 ───────────────────────────────────
function bodyPane(): { el: HTMLElement; render: () => void; destroy: () => void } {
  const el = h("div", { "data-pane": "body" });
  const pv = st.cfg.studio3d ? preview3d() : null;
  const scaleIn = new Map<string, HTMLInputElement>(), colorIn = new Map<string, HTMLInputElement>();
  let allIn: HTMLInputElement | null = null;
  let pendingType: "R6" | "R15" | null = null;

  // best-effort look from the current field values (invalid entries keep the live value), for the live preview
  const computePending = (cur: Look): Look => {
    const palette = st.rules?.bodyColorsPalette ?? [];
    let colors = cur.colors ? { ...cur.colors } : null;
    if (colors) {
      const all = allIn?.value.trim();
      if (all) { const p = parseColor(all, palette); if (p.ok) for (const k of COLOR_KEYS) colors![k] = p.hex; }
      else for (const k of COLOR_KEYS) { const raw = colorIn.get(k)?.value.trim(); if (!raw) continue; const p = parseColor(raw, palette); if (p.ok) colors![k] = p.hex; }
    }
    let scales = cur.scales ? { ...cur.scales } : null;
    if (scales && scaleIn.size) { const v = validateScales(Object.fromEntries([...scaleIn].map(([k, i]) => [k, i.value])), cur.scales!, st.rules); for (const k of EDITABLE_SCALES) scales![k] = v.scales[k]; }
    return { ...cur, type: pendingType ?? cur.type, colors, scales };
  };
  const refreshPreview = () => { if (pv && st.cur) pv.update(computePending(st.cur)); };

  const render = () => {
    const cur = st.cur;
    if (!cur) { el.replaceChildren(h("div", { class: "rx-hint" }, "Loading your avatar…")); return; }
    ensureRules();
    const rules = st.rules?.scales ?? FALLBACK_SCALE_RULES;
    const parts: Node[] = [];
    if (pv) parts.push(pv.el);

    // R6 / R15 toggle
    const curType = cur.type ?? "R15";
    const shown = pendingType ?? curType;
    parts.push(h("h4", null, "Avatar type"));
    const seg = h("div", { class: "rx-seg", role: "group", "aria-label": "Avatar type" });
    const terr = h("span", { class: "rx-hint", "data-rx": "type-note" });
    (["R6", "R15"] as const).forEach((t) => {
      const b = h("button", { type: "button", "data-rx": `type-${t}`, "aria-pressed": String(shown === t), onclick: () => {
        pendingType = t; refreshPreview(); render();
        if (t === curType) { terr.textContent = ""; return; }
        st.confirm({ title: `Switch your avatar to ${t}`, lines: [`Avatar type: ${curType} to ${t}.`], steps: [typeStep(t)], confirmLabel: `Switch to ${t}`,
          notes: ["R6 has two arms and two legs as single parts; R15 has 15 parts. Some worn items only fit one type.", "This sends only the type change; your items, colours and scales stay as they are."],
          after: async () => { pendingType = null; } });
      } }, t);
      seg.append(b);
    });
    parts.push(h("div", { class: "rx-row" }, seg, terr));

    parts.push(h("h4", null, "Body scales"));
    if (!cur.scales) parts.push(h("div", { class: "rx-hint" }, "Your scales could not be loaded."));
    else {
      const form = h("div", { class: "rx-form" });
      scaleIn.clear();
      for (const k of EDITABLE_SCALES) {
        const r = (st.rules?.scales?.[k] ?? rules[k]) as { min: number; max: number; increment?: number };
        const start = String(Math.round(cur.scales[k] * 100) / 100);
        const inp = h("input", { type: "text", value: start, "data-rx": `scale-${k}`, "aria-label": `${k} value`, inputmode: "decimal" }) as HTMLInputElement;
        const slider = h("input", { type: "range", min: String(r.min), max: String(r.max), step: String(r.increment ?? 0.01), value: start, "data-rx": `slider-${k}`, "aria-label": k }) as HTMLInputElement;
        slider.oninput = () => { inp.value = slider.value; refreshPreview(); };
        inp.oninput = () => { const v = Number(inp.value.replace(",", ".")); if (Number.isFinite(v)) slider.value = String(v); refreshPreview(); };
        scaleIn.set(k, inp);
        form.append(h("label", null, `${k} (${r.min}–${r.max})`), h("span", { class: "rx-slider" }, slider, inp));
      }
      form.append(h("label", null, "depth"), h("span", { class: "rx-hint" }, `${Math.round(cur.scales.depth * 100) / 100} (not editable here: Roblox publishes no range for it, so it is sent unchanged)`));
      const go = h("button", { class: "rx-btn", "data-rx": "scales-review" }, "Review scales…");
      const err = h("div", { class: "rx-err", "data-rx": "scales-error" });
      go.onclick = async () => {
        const v = validateScales(Object.fromEntries([...scaleIn].map(([k, i]) => [k, i.value])), cur.scales!, st.rules);
        err.replaceChildren(...v.errors.map((e) => h("div", null, e)));
        if (!v.ok) return;
        const fresh = await refreshAvatar();
        if (!fresh) return;
        const base = fresh.scales ?? cur.scales!;
        const next: Scales = { ...base, ...Object.fromEntries(EDITABLE_SCALES.map((k) => [k, v.scales[k]])) } as Scales;
        const d = diffLooks({ ...fresh, scales: base }, { ...fresh, scales: next });
        if (!d.scales.length) { err.replaceChildren(h("div", null, "No scale differs from your avatar now.")); return; }
        st.confirm({ title: "Change body scales", lines: d.scales.map((s) => `${s.key}: ${Math.round(s.from * 100) / 100} to ${Math.round(s.to * 100) / 100}`), steps: [scalesStep(next)], confirmLabel: "Apply these scales",
          notes: ["All six scale values are sent together (depth is sent unchanged). Roblox may refuse scales for R6 avatars or accounts without permission."] });
      };
      parts.push(form, go, err);
    }
    parts.push(h("h4", null, "Exact body colours"));
    if (!cur.colors) parts.push(h("div", { class: "rx-hint" }, "Your body colours could not be loaded."));
    else {
      const palette = st.rules?.bodyColorsPalette ?? [];
      const form = h("div", { class: "rx-form" });
      colorIn.clear();
      allIn = h("input", { type: "text", placeholder: "e.g. #FF8800, 194, BrickColor 194", "aria-label": "All parts", "data-rx": "color-all" }) as HTMLInputElement;
      allIn.oninput = refreshPreview;
      form.append(h("label", null, "All parts"), allIn);
      for (const k of COLOR_KEYS) {
        const inp = h("input", { type: "text", value: cur.colors[k], "aria-label": COLOR_LABEL[k], "data-rx": `color-${k}` }) as HTMLInputElement;
        inp.oninput = refreshPreview;
        colorIn.set(k, inp);
        form.append(h("label", null, COLOR_LABEL[k]), h("span", { class: "rx-row" }, swatch(cur.colors[k], cur.colors[k]), inp, h("span", { class: "rx-hint" }, nameOfHex(cur.colors[k], palette) ?? "")));
      }
      const go = h("button", { class: "rx-btn", "data-rx": "colors-review" }, "Review colours…");
      const err = h("div", { class: "rx-err", "data-rx": "colors-error" });
      go.onclick = async () => {
        const pal = st.rules?.bodyColorsPalette ?? [];
        const errors: string[] = [];
        const next = { ...cur.colors! } as Colors;
        const all = allIn!.value.trim();
        const notes: string[] = [];
        if (all) { const p = parseColor(all, pal); if (!p.ok) errors.push(`All parts: ${p.error}`); else for (const k of COLOR_KEYS) next[k] = p.hex; }
        else for (const k of COLOR_KEYS) {
          const raw = colorIn.get(k)!.value.trim();
          if (raw === cur.colors![k]) continue;
          const p = parseColor(raw, pal);
          if (!p.ok) errors.push(`${COLOR_LABEL[k]}: ${p.error}`); else { next[k] = p.hex; if (p.brickColorId) notes.push(`${COLOR_LABEL[k]}: BrickColor ${p.brickColorId} ${p.name ?? ""} is ${p.hex}`); }
        }
        err.replaceChildren(...errors.map((e) => h("div", null, e)));
        if (errors.length) return;
        const fresh = await refreshAvatar();
        if (!fresh) return;
        const base = fresh.colors ?? cur.colors!;
        const d = diffLooks({ ...fresh, colors: base }, { ...fresh, colors: next });
        if (!d.colors.length) { err.replaceChildren(h("div", null, "No colour differs from your avatar now.")); return; }
        st.confirm({ title: "Change body colours", lines: [...d.colors.map((c) => `${COLOR_LABEL[c.key]}: ${c.from} to ${c.to}`), ...notes], steps: [colorsStep(next)], confirmLabel: "Apply these colours", notes: ["All six colours are sent together; unchanged parts keep their current colour."] });
      };
      parts.push(form, go, err);
    }
    el.replaceChildren(...parts);
    refreshPreview();
  };
  return { el, render, destroy: () => pv?.destroy() };
}

// ── 4c. outfit roller (RoGold-derived): spin owned items per slot, lock the ones you like ──
function rollerPane(): { el: HTMLElement; render: () => void; destroy: () => void } {
  const el = h("div", { "data-pane": "roller" });
  const pv = st.cfg.studio3d ? preview3d() : null;
  const winners = new Map<number, WAsset>();
  const locks = new Set<number>();

  const slotsOf = (): RollSlot[] => {
    const by = new Map<number, RollSlot>();
    for (const i of loadedItems) {
      let s = by.get(i.typeId);
      if (!s) { s = { typeId: i.typeId, typeName: i.typeName, pool: [] }; by.set(i.typeId, s); }
      s.pool.push({ id: i.id, name: i.name, assetType: { id: i.typeId, name: i.typeName } });
    }
    return [...by.values()];
  };
  const lockedMap = (): Map<number, WAsset> => new Map([...winners].filter(([t]) => locks.has(t)));
  const rollAll = () => { const w = rollSlots(slotsOf(), lockedMap()); winners.clear(); for (const a of w) winners.set(a.assetType.id, a); render(); };
  const rerollOne = (s: RollSlot) => {
    const used = new Set([...winners].filter(([t]) => t !== s.typeId).map(([, w]) => w.id));
    const pool = s.pool.filter((a) => !used.has(a.id));
    const from = pool.length ? pool : s.pool;
    if (from.length) { winners.set(s.typeId, from[Math.floor(Math.random() * from.length)]); render(); }
  };

  const render = () => {
    const cur = st.cur;
    if (!cur) { el.replaceChildren(h("div", { class: "rx-hint" }, "Loading your avatar…")); return; }
    const slots = slotsOf();
    const list = () => slots.map((s) => winners.get(s.typeId)).filter((w): w is WAsset => !!w);
    const rolledSlots = () => slots.filter((s) => winners.has(s.typeId));
    const parts: Node[] = [];
    if (pv) parts.push(pv.el);
    parts.push(h("div", { class: "rx-sum" }, "Spin a random look from the items you've loaded, lock the slots you like, and roll again. Nothing changes your avatar until you Apply.",
      h("div", { class: "rx-hint" }, `${slots.length} slot${slots.length === 1 ? "" : "s"} from ${loadedItems.length} loaded item${loadedItems.length === 1 ? "" : "s"}. Load more in the Owned items tab for more variety.`)));
    if (!slots.length) { parts.push(h("div", { class: "rx-hint", "data-rx": "roller-empty" }, "No items loaded yet — open the Owned items tab and load a category or two first.")); el.replaceChildren(...parts); pv?.update(cur); return; }
    parts.push(h("div", { class: "rx-row" }, h("button", { class: "rx-btn", "data-rx": "roll-all", onclick: rollAll }, winners.size ? "Roll again" : "Roll a look")));
    for (const s of slots) {
      const w = winners.get(s.typeId);
      const locked = locks.has(s.typeId);
      const lockBtn = h("button", { class: "rx-btn rx-sec", "data-rx": "roll-lock", "data-slot": String(s.typeId), "aria-pressed": String(locked), onclick: () => { if (locked) locks.delete(s.typeId); else if (w) locks.add(s.typeId); render(); } }, locked ? [icon("lock", 14), " Locked"] : "Lock");
      parts.push(h("div", { class: "rx-item", "data-roll-slot": String(s.typeId) }, w ? pic("assets", w.id) : h("div", { class: "rx-ph" }),
        h("div", { class: "rx-meta" }, h("b", null, s.typeName), h("div", { class: "rx-hint", "data-rx": "roll-winner" }, w ? w.name : "— not rolled —"), h("div", { class: "rx-hint" }, `${s.pool.length} to choose from`)),
        h("button", { class: "rx-btn rx-sec", "data-rx": "roll-one", "data-slot": String(s.typeId), onclick: () => rerollOne(s) }, "Reroll"), w ? lockBtn : null));
    }
    const apply = h("button", { class: "rx-btn", "data-rx": "roll-apply", ...(list().length ? {} : { disabled: true }) }, "Apply this look…");
    apply.onclick = async () => {
      const fresh = await refreshAvatar();
      if (!fresh) return;
      const next = applyRoll(fresh.assets, rolledSlots(), list());
      const d = diffLooks(fresh, { ...fresh, assets: next });
      st.confirm({ title: "Wear this rolled look", lines: [...describeDiff(d), `After this you wear ${next.length} items.`],
        steps: [wearStep(next, `Set worn items (${next.length})`)], confirmLabel: `Wear these ${next.length} items`,
        notes: ["A random look from your loaded items. Roblox replaces the whole worn list; items it cannot wear are listed in the result."],
        nameOf: (id) => [...next, ...fresh.assets].find((a) => a.id === id)?.name ?? `#${id}` });
    };
    parts.push(h("div", { class: "rx-row" }, apply));
    el.replaceChildren(...parts);
    pv?.update(winners.size ? { ...cur, assets: applyRoll(cur.assets, rolledSlots(), list()) } : cur);
  };
  return { el, render, destroy: () => pv?.destroy() };
}

// ── your outfits, shared by the rotator and game-outfit tabs: first page when a tab opens, more on a click ──
const own = { rows: [] as { id: number; name: string }[], token: null as string | null, started: false, busy: false, error: "" };
async function loadOwnOutfits(): Promise<void> {
  if (own.busy) return;
  own.busy = true; own.started = true;
  try {
    const uid = st.uid || (st.uid = await requireViewerId());
    const r = await rbx<{ data?: { id: number; name: string }[]; paginationToken?: string }>(outfitsUrl(uid, own.token), { ttl: 0, retry429: false });
    for (const o of r.data ?? []) if (Number.isSafeInteger(o.id) && !own.rows.some((x) => x.id === o.id)) own.rows.push({ id: o.id, name: String(o.name ?? `Outfit ${o.id}`) });
    own.token = r.paginationToken || null; own.error = "";
  } catch (e) { own.error = `Could not load outfits: ${errMsg(e)}`; }
  finally { own.busy = false; }
}
const outfitName = (id: number) => own.rows.find((o) => o.id === id)?.name ?? `Outfit #${id}`;
const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

// ── 4d. emote slots (RoGold-derived: 8 slots, assign from your owned emotes, clear; one confirmed request) ──
function emotesPane(): { el: HTMLElement; render: () => void } {
  const el = h("div", { "data-pane": "emotes" });
  const owned: Emote[] = [];
  let draft: EmoteSlots | null = null, sel = 1, token: string | null = null, started = false, busy = false, note = "", resync = true;
  const slotEls = new Map<number, HTMLElement>();

  const load = async () => {
    if (busy) return;
    busy = true; started = true; render();
    try {
      const r = await rbx<{ avatarInventoryItems?: { itemId?: number; itemName?: string }[]; nextPageToken?: string }>(inventoryUrl(EMOTE_ASSET_TYPE, token), { private: true, ttl: 60_000, retry429: false });
      for (const x of r.avatarInventoryItems ?? []) { const id = x.itemId; if (Number.isSafeInteger(id) && (id as number) > 0 && !owned.some((o) => o.assetId === id)) owned.push({ assetId: id as number, name: x.itemName || `#${id}` }); }
      token = r.nextPageToken || null; note = "";
    } catch (e) { note = `Could not load your emotes: ${errMsg(e)}`; }
    busy = false; render();
  };
  const assign = (slot: number, e: Emote | null) => {
    if (!draft) return;
    draft = setEmoteSlot(draft, slot, e);
    if (e) { const empty = draft.findIndex((s) => !s); sel = empty >= 0 ? empty + 1 : slot; } else sel = slot;
    render();
  };
  function render() {
    const cur = st.emotes;
    if (!st.cur || !cur) { el.replaceChildren(h("div", { class: "rx-hint" }, "Loading your avatar…")); return; }
    if (resync || !draft) { draft = cur.map((s) => (s ? { ...s } : null)); resync = false; }
    if (!started) load();
    const d = draft!;
    const changes = diffEmotes(cur, d);
    const parts: Node[] = [h("div", { class: "rx-sum" }, "Your emote bar has 8 slots. Pick a slot, then press Put in slot on one of your emotes below (or drag the emote onto a slot). Changes stay a draft until you review and apply.")];
    slotEls.clear();
    const grid = h("div", { class: "rx-emotes", "data-rx": "emote-slots" });
    for (let n = 1; n <= EMOTE_SLOTS; n++) {
      const e = d[n - 1];
      const clear = h("button", { class: "rx-btn rx-sec", "data-rx": "emote-clear", ...(e ? {} : { disabled: true }), onclick: (ev: Event) => { ev.stopPropagation(); assign(n, null); } }, "Clear");
      const tile = h("div", { class: "rx-slot", role: "button", tabindex: "0", "data-slot": String(n), "aria-pressed": String(sel === n), "aria-label": `Emote slot ${n}${e ? `: ${e.name}` : ", empty"}`,
        onclick: () => { sel = n; render(); }, onkeydown: (ev: KeyboardEvent) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); sel = n; render(); } } },
      h("span", { class: "rx-sn" }, `Slot ${n}`), e ? pic("assets", e.assetId) : h("div", { class: "rx-ph" }), h("span", { class: "rx-en", "data-rx": "emote-name" }, e ? e.name : "Empty"), clear);
      slotEls.set(n, tile); grid.append(tile);
    }
    parts.push(grid);
    parts.push(h("div", { class: "rx-hint", "data-rx": "emote-changes" }, changes.length ? `Draft changes: ${describeEmoteChanges(changes).join(" · ")}` : "No changes yet."));
    const review = h("button", { class: "rx-btn", "data-rx": "emote-review", ...(changes.length ? {} : { disabled: true }) }, "Review and apply…");
    review.onclick = async () => {
      if (!await refreshAvatar()) return;
      const ch = diffEmotes(st.emotes!, draft!);
      if (!ch.length) { note = "Nothing differs from your avatar now."; render(); return; }
      const names = (id: number) => draft!.find((s) => s?.assetId === id)?.name ?? owned.find((o) => o.assetId === id)?.name ?? `#${id}`;
      st.confirm({ title: "Change emote slots", lines: describeEmoteChanges(ch), steps: [emoteStep(draft!)], confirmLabel: "Apply emote slots", nameOf: names,
        notes: ["Sends the whole emote bar in one request. Emotes you do not own are refused and listed in the result."], after: async () => { resync = true; } });
    };
    parts.push(h("div", { class: "rx-row" }, review, h("button", { class: "rx-btn rx-sec", "data-rx": "emote-reset", ...(changes.length ? {} : { disabled: true }), onclick: () => { resync = true; render(); } }, "Reset draft")));
    if (note) parts.push(h("div", { class: "rx-hint", "data-rx": "emote-note" }, note));
    parts.push(h("h4", null, `Your emotes${owned.length ? ` (${owned.length} loaded)` : ""}`));
    if (started && !busy && !owned.length && !note) parts.push(h("div", { class: "rx-hint" }, "No emotes found on your account."));
    for (const e of owned) {
      const inSlot = d.findIndex((s) => s?.assetId === e.assetId) + 1;
      const row = h("div", { class: "rx-item", "data-emote": String(e.assetId) }, h("span", { class: "rx-grip", "aria-hidden": "true", title: "Drag onto a slot" }, "\u22EE\u22EE"), pic("assets", e.assetId),
        h("div", { class: "rx-meta" }, h("a", { href: `https://www.roblox.com/catalog/${e.assetId}`, target: "_blank", rel: "noopener" }, e.name), h("div", { class: "rx-hint" }, inSlot ? `In slot ${inSlot}` : "Not on your bar")),
        h("button", { class: "rx-btn rx-sec", "data-rx": "emote-assign", ...(inSlot === sel ? { disabled: true } : {}), onclick: () => assign(sel, e) }, inSlot === sel ? `In slot ${sel}` : `Put in slot ${sel}`));
      dragSource(row, { label: e.name, img: () => row.querySelector("img")?.getAttribute("src") ?? null, onReject: (m) => { note = m; render(); },
        zones: () => [...slotEls].map(([n, zel]) => ({ el: zel, verdict: (): DropVerdict => (draft?.[n - 1]?.assetId === e.assetId ? { ok: false, reason: `Already in slot ${n}` } : { ok: true }), drop: () => assign(n, e) })) });
      parts.push(row);
    }
    if (token) parts.push(h("div", { class: "rx-more" }, h("button", { class: "rx-btn rx-sec", "data-rx": "emotes-more", ...(busy ? { disabled: true } : {}), onclick: load }, busy ? "Loading…" : "Load more emotes")));
    el.replaceChildren(...parts);
  }
  return { el, render };
}

// ── 4e. outfit rotator (RoGold-derived rules): STATE-CHANGING, off until Start + confirm; the runner is content/outfitrotator.ts ──
function rotatorPane(): { el: HTMLElement; render: () => void; destroy: () => void } {
  const el = h("div", { "data-pane": "rotator" });
  let state: RotatorState | null = null, confirming = false, picked: number[] = [], interval = 60, note = "";
  const adopt = (s: RotatorState) => { state = s; if (s.enabled || !confirming) { picked = [...s.outfitIds]; interval = s.intervalMinutes; } };
  const stopWatch = watchRotator((s) => { adopt(s); render(); });
  readRotator().then((s) => { adopt(s); render(); });
  const persist = () => { updateRotator({ outfitIds: picked, intervalMinutes: interval }).catch(() => undefined); }; // a selection only: enabled stays off, nothing is worn

  function render() {
    if (!state) { el.replaceChildren(h("div", { class: "rx-hint" }, "Loading…")); return; }
    if (!own.started) loadOwnOutfits().then(render);
    const running = isRotationActive(state);
    const parts: Node[] = [h("div", { class: "rx-sum" }, "Changes your avatar to the next of your chosen outfits on a timer. It is off until you press Start and confirm, it only runs while a Roblox tab is open, and you can stop it here or from the badge on any Roblox page.")];
    const next = nextRotationAt(state);
    const stopBtn = h("button", { class: "rx-btn rx-danger", "data-rx": "rot-stop", onclick: () => { updateRotator({ enabled: false, claim: null }).catch(() => undefined); } }, "Stop");
    parts.push(h("div", { class: "rx-rot-status", "data-rx": "rot-status", "data-running": String(running) },
      h("b", null, running ? "Running" : "Stopped"),
      h("span", null, running ? `${intervalLabel(state.intervalMinutes)} · next change ${next ? clock(next) : "soon"}${state.lastOutfitName ? ` · last: ${state.lastOutfitName}${state.lastResult === "failed" ? " (failed)" : ""}` : state.lastResult === "failed" ? " · the last outfit could not be worn and was skipped" : ""}` : "Nothing changes your avatar."),
      ...(running ? [stopBtn] : [])));
    const sel = h("select", { "data-rx": "rot-interval", "aria-label": "How often to change outfit", ...(running ? { disabled: true } : {}) }, ROTATION_INTERVALS.map((m) => h("option", { value: String(m), ...(m === interval ? { selected: true } : {}) }, intervalLabel(m)))) as HTMLSelectElement;
    sel.onchange = () => { interval = Number(sel.value); persist(); };
    parts.push(h("div", { class: "rx-row" }, h("label", null, "Change outfit "), sel, h("span", { class: "rx-hint", "data-rx": "rot-count" }, `${picked.length} chosen (pick ${MIN_ROTATION_OUTFITS} to ${MAX_ROTATION_OUTFITS})`)));
    if (own.error) parts.push(h("div", { class: "rx-err" }, own.error));
    const tiles = own.rows.map((o) => {
      const on = picked.includes(o.id);
      const b = h("button", { type: "button", class: "rx-rot-tile", "data-rot-outfit": String(o.id), "aria-pressed": String(on), title: o.name, ...(running ? { disabled: true } : {}), onclick: () => { picked = toggleRotationOutfit({ ...state!, outfitIds: picked, enabled: false }, o.id).outfitIds; persist(); render(); } },
        pic("users/outfits", o.id), h("span", { class: "rx-on-name" }, `${on ? "\u2713 " : ""}${o.name}`));
      return b;
    });
    parts.push(h("div", { class: "rx-rot-tiles", "data-rx": "rot-tiles" }, tiles));
    if (!own.rows.length && own.started && !own.busy && !own.error) parts.push(h("div", { class: "rx-hint" }, "Save two or more outfits to rotate between them."));
    if (own.token) parts.push(h("button", { class: "rx-btn rx-sec", "data-rx": "rot-more", ...(own.busy ? { disabled: true } : {}), onclick: () => loadOwnOutfits().then(render) }, "Load more outfits"));
    if (!running) {
      const start = h("button", { class: "rx-btn", "data-rx": "rot-start", ...(picked.length >= MIN_ROTATION_OUTFITS && !confirming ? {} : { disabled: true }), onclick: () => { confirming = true; render(); } }, "Start rotating…");
      parts.push(h("div", { class: "rx-row" }, start, picked.length < MIN_ROTATION_OUTFITS ? h("span", { class: "rx-hint" }, "Pick two or more outfits to start.") : null));
    }
    if (confirming && !running) {
      const yes = h("button", { class: "rx-btn rx-danger", "data-rx": "rot-confirm-yes" }, "Start rotating");
      const no = h("button", { class: "rx-btn rx-sec", "data-rx": "rot-confirm-no", onclick: () => { confirming = false; render(); } }, "Cancel");
      yes.onclick = async () => {
        yes.setAttribute("disabled", "");
        try {
          const uid = st.uid || (st.uid = await requireViewerId());
          adopt(await updateRotator({ enabled: true, userId: uid, outfitIds: picked, intervalMinutes: interval, lastRotatedAt: Date.now(), lastOutfitId: null, lastOutfitName: null, lastResult: null, claim: null }));
          confirming = false; note = "";
        } catch (e) { note = `Could not start: ${errMsg(e)}`; yes.removeAttribute("disabled"); }
        render();
      };
      parts.push(h("div", { class: "rx-confirm", "data-rx": "rot-confirm" }, h("b", null, "Start the outfit rotator?"),
        h("ul", null, rotatorConfirmLines(interval, picked.map(outfitName), Date.now()).map((l) => h("li", null, l))), yes, no));
    }
    if (note) parts.push(h("div", { class: "rx-err" }, note));
    el.replaceChildren(...parts);
  }
  return { el, render, destroy: stopWatch };
}

// ── 4f. outfit per game (RoGold-derived map placeId -> outfit): the prompt on the game page is content/outfitpergame.ts ──
const SLOT_LABEL: Record<GameSlot, string> = { default: "Default outfit", R6: "R6 games", R15: "R15 games" };
function gamesPane(): { el: HTMLElement; render: () => void } {
  const el = h("div", { "data-pane": "games" });
  let map: GameOutfits | null = null, pending = 0, note = "";
  const names = new Map<number, string>();
  const loadNames = async () => {
    const ids = [...Object.keys(map ?? {}).map(Number), ...(pending ? [pending] : [])].filter((id) => !names.has(id)).slice(0, 50);
    if (!ids.length) return;
    try {
      const r = await rbx<{ placeId?: number; name?: string }[]>(`https://games.roblox.com/v1/games/multiget-place-details?${ids.map((i) => `placeIds=${i}`).join("&")}`, { ttl: 600_000, retry429: false });
      for (const g of Array.isArray(r) ? r : []) if (typeof g.placeId === "number" && g.name) names.set(g.placeId, g.name);
      for (const id of ids) if (!names.has(id)) names.set(id, `Game ${id}`); // never ask twice
    } catch { for (const id of ids) names.set(id, `Game ${id}`); }
    render();
  };
  const reload = () => readGameOutfits().then((m) => { map = m; render(); loadNames(); });
  const save = (placeId: number, slot: GameSlot, outfit: number | undefined) =>
    writeGameOutfits((cur) => setGameOutfit(cur, placeId, slot, outfit)).then((m) => { map = m; if (pending === placeId && m[String(placeId)]) pending = 0; render(); }).catch((e) => { note = `Could not save: ${errMsg(e)}`; render(); });

  function render() {
    if (!map) { el.replaceChildren(h("div", { class: "rx-hint" }, "Loading…")); return; }
    if (!own.started) loadOwnOutfits().then(render);
    const parts: Node[] = [h("div", { class: "rx-sum" }, "Pick an outfit for a game. When you press Play on that game's page, Roxtra asks \"Wear <outfit> for this game?\" and only changes your avatar if you say yes. Assignments live in this browser. R6 and R15 only matter for games that force one type; other games use the default.")];
    const input = h("input", { type: "text", placeholder: "Game link or place id", "data-rx": "game-input" }) as HTMLInputElement;
    const add = h("button", { class: "rx-btn rx-sec", "data-rx": "game-add" }, "Add game");
    add.onclick = () => {
      const id = parsePlaceId(input.value);
      if (!id) { note = "That is not a Roblox game link or place id."; render(); return; }
      note = map![String(id)] ? "That game is already in the list." : ""; pending = map![String(id)] ? 0 : id; render(); loadNames();
    };
    parts.push(h("div", { class: "rx-row" }, input, add));
    if (note) parts.push(h("div", { class: "rx-err", "data-rx": "game-note" }, note));
    const ids = [...Object.keys(map).map(Number), ...(pending && !map[String(pending)] ? [pending] : [])];
    if (!ids.length) parts.push(h("div", { class: "rx-hint" }, "No game outfits assigned yet."));
    for (const placeId of ids) {
      const entry = map[String(placeId)] ?? {};
      const row = h("div", { class: "rx-gamerow", "data-game": String(placeId) },
        h("div", { class: "rx-gname", title: `Place ${placeId}` }, h("a", { href: `https://www.roblox.com/games/${placeId}`, target: "_blank", rel: "noopener" }, names.get(placeId) ?? `Game ${placeId}`), h("div", { class: "rx-hint" }, `place ${placeId}`)),
        ...GAME_SLOTS.map((slot) => {
          const cur = entry[slot];
          const opts = [h("option", { value: "" }, "— none —"), ...own.rows.map((o) => h("option", { value: String(o.id), ...(o.id === cur ? { selected: true } : {}) }, o.name)),
            ...(cur && !own.rows.some((o) => o.id === cur) ? [h("option", { value: String(cur), selected: true }, `Outfit #${cur}`)] : [])];
          const s = h("select", { "data-rx": `game-${slot}`, "aria-label": `${SLOT_LABEL[slot]} for place ${placeId}` }, opts) as HTMLSelectElement;
          s.onchange = () => { save(placeId, slot, s.value ? Number(s.value) : undefined); };
          return h("label", null, SLOT_LABEL[slot], s);
        }),
        h("button", { class: "rx-btn rx-sec", "data-rx": "game-remove", onclick: async () => { pending = pending === placeId ? 0 : pending; for (const slot of GAME_SLOTS) if (entry[slot]) await save(placeId, slot, undefined); render(); } }, "Remove"));
      parts.push(row);
    }
    if (own.error) parts.push(h("div", { class: "rx-err" }, own.error));
    if (own.token) parts.push(h("button", { class: "rx-btn rx-sec", "data-rx": "game-more-outfits", onclick: () => loadOwnOutfits().then(render) }, "Load more outfits"));
    el.replaceChildren(...parts);
  }
  reload();
  return { el, render };
}

// ── UGC Tester tab: the tester module (content/ugctester-ui.js) is imported on the first open of this tab; preview only ──
let ugcOn = true;
function ugcPane() {
  const el = h("div", { "data-rx": "ugc-pane" });
  let t: import("./ugcTester").Tester | null = null, p: Promise<void> | null = null, keep: import("./ugcTester").Ref[] = [];
  return {
    el,
    render: () => {
      p ??= (import(/* @vite-ignore */ chrome.runtime.getURL("content/ugctester-ui.js")) as Promise<typeof import("./ugcTester")>)
        .then((u) => { if (!t && el.isConnected) t = u.mountTester(el, { inline: true, refs: keep }); })
        .catch(() => { p = null; el.textContent = "Could not load the UGC Tester: reload the page."; });
    },
    destroy: () => { if (t) keep = t.refs(); t?.destroy(); t = null; p = null; }, // the tab keeps its item list while you look at other tabs
  };
}

// ── panel ────────────────────────────────────────────────────────────────────
function openPanel(panel: HTMLElement): () => void {
  const confirmHost = h("div", null);
  buildConfirm(confirmHost);
  const readErr = h("div", { class: "rx-err", role: "alert", "data-rx": "read-error" });
  st.readError = (text) => { readErr.textContent = text; if (text) readErr.scrollIntoView({ block: "nearest" }); };
  const body = h("div", null);
  type Pane = { el: HTMLElement; render: () => void; destroy?: () => void };
  const tabs: [string, string, () => Pane, boolean?][] = [
    ["summary", "My avatar", summaryPane], ["outfits", "Outfits", outfitsPane], ["items", "Owned items", itemsPane],
    ["thumb", "Thumbnail", () => thumbPane({ look: () => st.cur, emotes: () => st.emotes, canApply: st.cfg.thumb, studio3d: st.cfg.studio3d })],
    ["plan", "Wear plan", planPane, st.cfg.multi], ["roller", "Roller", rollerPane, st.cfg.multi],
    ["body", "Body", bodyPane, st.cfg.body], ["emotes", "Emotes", emotesPane, st.cfg.emotes],
    ["rotator", "Outfit rotator", rotatorPane, st.cfg.rotator], ["games", "Game outfits", gamesPane, st.cfg.gameOutfits],
    ["ugc", "UGC Tester", ugcPane, ugcOn],
  ];
  const bar = h("div", { class: "rx-tabs" });
  const panes = new Map<string, Pane>();
  let active: Pane | undefined;
  for (const [id, label, create, enabled = true] of tabs) {
    if (!enabled) continue;
    const button = h("button", { class: "rx-tab", "data-tab": id, "aria-pressed": "false" }, label);
    button.onclick = () => {
      if (active && active === panes.get(id)) return;
      if (!panes.has(id)) panes.set(id, create());
      if (active !== panes.get("rotator")) active?.destroy?.(); // the viewer releases its context when detached
      active = panes.get(id)!;
      for (const b of bar.children) {
        b.classList.toggle("rx-on", b === button);
        b.setAttribute("aria-pressed", String(b === button));
      }
      confirmHost.replaceChildren();
      body.replaceChildren(active.el);
      active.render();
    };
    bar.append(button);
  }
  st.onPlan = () => active?.render();
  st.refreshAll = async () => {
    const [look] = await Promise.all([refreshAvatar(), ensureRules()]);
    if (!look || !panel.isConnected) return;
    active?.render();
    const count = st.rap.size;
    await loadRap(look.assets);
    if (st.rap.size !== count && active === panes.get("summary")) active?.render();
  };
  panel.append(h("div", { class: "rx-banner", "data-rx": "previewonly" }, h("b", null, "Preview only"), " — nothing changes your real avatar until you press Apply/Wear and confirm."));
  panel.append(bar, readErr, confirmHost, body);
  bar.querySelector("button")!.click();
  void st.refreshAll();
  return () => { for (const pane of panes.values()) pane.destroy?.(); active = undefined; };
}

// ── entry points for the page bundle (content/pages/avatar.ts) ─────────────────
// This file is the lazily imported studio module (content/avatar-studio.js): nothing of it is downloaded or parsed until the user
// opens the ROXTRA tab in Roblox's avatar editor. The page bundle owns that tab and decides where the studio sits in the page
// (`place` puts it in the page flow, under the editor's tab row); the studio is never a floating layer, so it cannot cover the chat.
export type StudioHost = { place: (root: HTMLElement) => void; onClose: () => void };
let open: { root: HTMLElement; close: () => void } | null = null;

export const isStudioOpen = (): boolean => !!open?.root.isConnected;
export function closeStudio(): void { open?.close(); }
/** Open the studio once (a second call focuses it). Resolves when it is in the page. */
export async function openStudio(host: StudioHost): Promise<HTMLElement | null> {
  if (open?.root.isConnected) { open.root.querySelector<HTMLElement>(".rx-tab.rx-on")?.focus(); return open.root; }
  const s = await loadSettings();
  if (!s["avatar.tools"]) return null;
  st.cfg = { wear: !!s["avatar.wearOutfit"], multi: !!s["avatar.multiEquip"], save: !!s["avatar.saveOutfit"], body: !!s["avatar.bodyAdvanced"], studio3d: s["avatar.studio3d"] !== false,
    emotes: !!s["avatar.emotes"], rotator: !!s["avatar.rotator"], gameOutfits: !!s["avatar.outfitPerGame"], thumb: !!s["avatar.thumbnailCamera"] };
  st.caps = capsFrom(s["avatar.accessoryCap"] ?? 20);
  ugcOn = s["avatar.ugcTester"] !== false;
  injectStyle("roxtra-avatareditor", CSS);
  const title = st.cfg.studio3d ? "ROXTRA Avatar Studio" : "ROXTRA avatar tools";
  const close = h("button", { class: "rx-x", type: "button", title: "Close", "aria-label": `Close ${title}`, "data-rx": "close" }, icon("close", 18));
  const panel = h("div", { class: "rx-panel", "data-rx": "panel" }, h("h3", null, title, close));
  const root = h("section", { id: "rx-av", role: "region", "aria-label": title }, panel);
  host.place(root);
  const dispose = openPanel(panel);
  // Escape closes only while focus is inside the studio (it is part of the page now, not a dialog)
  root.addEventListener("keydown", (event) => { if (event.key === "Escape" && !event.defaultPrevented && !(event.target as HTMLElement).closest("input,select,textarea")) { event.preventDefault(); me.close(); } });
  const me = {
    root,
    close: () => {
      if (open === me) open = null;
      dispose();
      closeAnimated(root, { remove: true });
      host.onClose();
    },
  };
  close.onclick = me.close;
  open = me;
  return root;
}
