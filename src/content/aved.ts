// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-118.js (avatar editor redesign: Currently Wearing panel + Facial Animation ~18276-18850, accessory editor card with mode buttons / Snap / Position-Rotation-Scale sections / Modified / Reset Scale ~19960-20450, Undo-Redo-Discard-Save ~22243-22310, 2D / Thumbnail / Scene / Fullscreen views ~27257-28129, 37287-37770), src/main-1.js (accessory gizmo attach / snap ~269500-269740, refinement apply ~253780, pickAccessory ~254802). Only the behaviour and layout: the UI is written on Roxtra's dom/theme helpers and its own WebGL viewer (no three.js); no RoGold backend, licence, telemetry or branding.
// content/avatar-aved.js: the ROXTRA avatar editor on roblox.com/my/avatar (setting avatar.aved). Imported by pages/avatar.ts on idle.
// STAGED EDITING: every change (item cards in Roblox's grid or ours, take off, layer order, facial animation, accessory position / rotation /
// scale) only changes the local draft. The 3D preview shows it (Roblox builds a model for the worn list; slider / gizmo moves transform the
// accessory's part on the client). Undo / Redo / Discard never send anything. Save is the ONE write: an explicit trusted click, one
// POST v2/avatar/set-wearing-assets with the whole list (wearApi.wearList -> runSteps: whitelist + fresh account check), every adjusted
// accessory re-clamped to avatar-rules' bounds first. "Save as new outfit" (Save's menu) is one whitelisted POST v3/outfits/create.
// Roblox's own picture is hidden while the editor is up (the preview takes its place, same size); Roblox's sliders, Redraw line, tabs and item
// grid stay. Every rule is scoped to ROXTRA's own elements; see hosts() for where each part goes. Nothing mounts (Roblox's editor is
// left as it was) when the avatar cannot be read; a failed 3D build falls back to the 2D picture.
import { h, injectStyle } from "../shared/dom";
import { getCatalogDetails, rbx, thumb } from "../shared/api";
import { runSteps, errMsg } from "../shared/avatarwear";
import { AVATAR_URL, checkOutfitName, createOutfitStep, layerSequence, lookFromAvatar, type WAsset } from "../shared/avatareditor";
import { renderBody, definitionKey, type V2Avatar } from "../shared/avatar3d";
import { addMany, canRefine, gridCaps, moveLayer, refineBounds, refineOf, REFINE_DEFAULT, withRefine, type GridRules, type Refine } from "../shared/gridwear";
import {
  History, QUICK_FILTERS, RECENT_URL, addedUrl, applyGizmo, apply, axisDelta, axisDir, basisFrom, deltaMatrix, facialOn, filterQuick, groupWorn, isDefault,
  mapParts, parseAdded, parseRecent, renderAssets, ringPlane, ringSign, sameLook, savePlan, scaleRatio, stageToggle, sweep, tabIcon, withFacial, withScale, rebase,
  IDENT, SNAP, type Axis, type Basis, type M4, type Mode, type QuickItem, type V3,
} from "../shared/aved";
import { parseRefs } from "../shared/ugcTester";
import { previewCamera, defaultCam } from "../shared/thumbcam";
import { viewerId } from "../shared/session";
import { loadViewer, asAvatar3dError, type ViewerHandle } from "../shared/view3dLoader";
import type { PartInfo } from "./view3d";
import type { Settings } from "../shared/settingsCore";
import * as W from "../shared/wearApi";

const TAB_ROW = "#horizontal-tabs ul, .rbx-tabs-horizontal ul, .rbx-tabs-horizontal [role=tablist]";
const THUMB = ".item-card-thumb[data-thumbnail-target-id]";
const CHECK = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Ccircle cx='12' cy='12' r='12' fill='%23000' fill-opacity='.55'/%3E%3Cpath d='M6.5 12.5l3.5 3.5 7.5-8' fill='none' stroke='%23fff' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")`;
const AXC: Record<Axis, string> = { X: "#e5484d", Y: "#30a46c", Z: "#3e7bfa" }; // gizmo axis colours (owner: X red, Y green, Z blue)
const TAB_SVG: Record<string, string> = {
  recent: "<circle cx='12' cy='12' r='9'/><path d='M12 7v5l3 2'/>",
  outfits: "<path d='M12 7a2 2 0 1 1 2-2M12 7v2L3 16h18l-9-7'/>",
  body: "<circle cx='12' cy='5' r='2.5'/><path d='M6 10h12M12 10v5m0 0l-3 6m3-6l3 6'/>",
  makeup: "<path d='M10 3h4l1 6H9zM8 9h8v12H8z'/>",
  clothing: "<path d='M9 3L4 6l2 4 2-1v12h8V9l2 1 2-4-5-3c-.5 1.5-1.5 2-3 2s-2.5-.5-3-2z'/>",
  special: "<path d='M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z'/>",
  accessories: "<path d='M3 17h18M6 17c0-6 2.5-9 6-9s6 3 6 9'/>",
  animations: "<circle cx='14' cy='4.5' r='2'/><path d='M7 21l3-6 3 2v4M10 15l1-5 4 3h4M11 10L7 11l-2 3'/>",
  emotes: "<circle cx='12' cy='12' r='9'/><path d='M8.5 14.5c2 2 5 2 7 0M9 9.5h.01M15 9.5h.01'/>",
  backgrounds: "<rect x='3' y='5' width='18' height='14' rx='2'/><path d='M3 16l5-5 4 4 3-3 6 6'/>",
};
const tabCss = () => Object.entries(TAB_SVG).map(([k, p]) => `li[data-rx-ico="${k}"]{--rx-ico:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='#000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'>${p}</svg>`)}")}`).join("");
const CSS = `
[data-rx-aved-hide]{display:none!important}
#rx-aved-left,#rx-aved-right,#rx-aved-view{font:13px/1.45 var(--rx-font);color:var(--rx-text);text-align:left;box-sizing:border-box}
#rx-aved-left *,#rx-aved-right *,#rx-aved-view *{box-sizing:border-box}
#rx-aved-left [hidden],#rx-aved-right [hidden],#rx-aved-view [hidden]{display:none!important}
#rx-aved-view{display:block;width:100%;max-width:100%;min-width:0}
#rx-aved-left{display:flex;flex-direction:column;gap:8px;width:auto;max-width:100%;min-width:0;margin:10px 0 12px}
#rx-aved-right{display:flex;flex-direction:column;gap:10px;width:auto;max-width:100%;min-width:0;margin:0 0 12px}
#rx-aved-right:not(:has(>:not([hidden]))){display:none}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-stage{position:relative;width:100%;max-width:100%;aspect-ratio:1/1.08;min-height:240px;max-height:560px;border-radius:var(--rx-r3);overflow:hidden;background:var(--rx-surface-3);border:1px solid var(--rx-line)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-stage:fullscreen{aspect-ratio:auto;max-height:none;border-radius:0}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-stage.rx-ae-scene{background:color-mix(in srgb,var(--rx-surface-3) 72%,#d8c7a8)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-stage.rx-ae-scene::before{content:"";position:absolute;left:0;right:0;bottom:0;height:34%;background:color-mix(in srgb,var(--rx-surface-3) 84%,#000);border-top:1px solid var(--rx-line-strong)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-stage>.rx-ae-v3d{position:absolute;inset:0;background:transparent}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-stage>.rx-ae-v3d[data-pending]{visibility:hidden}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-stage>img.rx-ae-2d{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-stage>svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-stage>svg [data-axis]{pointer-events:stroke;cursor:grab}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-stage>svg rect[data-axis]{pointer-events:all}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-note{position:absolute;left:8px;right:8px;bottom:8px;pointer-events:none;font-size:12px;color:var(--rx-text-muted);text-align:center;text-shadow:0 0 4px var(--rx-surface-3)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-row .rx-ae-grow{flex:1}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-btn{cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:5px;min-height:32px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:5px 10px;background:var(--rx-surface-1);color:var(--rx-text-strong);font:600 13px var(--rx-font);white-space:nowrap}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-btn:hover:not(:disabled){background:var(--rx-hover)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-btn:disabled{opacity:.45;cursor:default}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-btn[aria-pressed=true]{border-color:var(--rx-emph);box-shadow:inset 0 0 0 1px var(--rx-emph)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-btn.rx-ae-primary{background:var(--rx-primary);color:var(--rx-on-primary);border-color:transparent}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-btn.rx-ae-primary:hover:not(:disabled){filter:brightness(1.08);background:var(--rx-primary)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-btn.rx-ae-sm{min-height:26px;padding:2px 8px;font-size:12px}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-split{display:inline-flex}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-split>.rx-ae-btn:first-child{border-top-right-radius:0;border-bottom-right-radius:0}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-split>.rx-ae-btn+.rx-ae-btn{border-top-left-radius:0;border-bottom-left-radius:0;border-left:1px solid color-mix(in srgb,var(--rx-on-primary) 35%,transparent);padding:5px 7px}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-menu{position:relative}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-pop{position:absolute;right:0;top:calc(100% + 4px);z-index:5;min-width:220px;padding:6px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);background:var(--rx-surface-0);box-shadow:var(--rx-shadow-2)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-pop[hidden]{display:none}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-pop input{width:100%;margin:4px 0;padding:5px 8px;border:1px solid var(--rx-line);border-radius:var(--rx-r1);background:var(--rx-surface-1);color:var(--rx-text);font:13px var(--rx-font)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-status{min-height:18px;font-size:12px;color:var(--rx-text-muted)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-status[data-kind=err]{color:var(--rx-neg);font-weight:600}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-status[data-kind=ok]{color:var(--rx-pos);font-weight:600}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-status[data-kind=dirty]{color:var(--rx-text-strong);font-weight:600}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-panel{border:1px solid var(--rx-line);border-radius:var(--rx-r3);background:var(--rx-surface-1)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-head{display:flex;width:100%;align-items:center;gap:8px;padding:9px 12px;border:0;background:none;color:var(--rx-text-strong);font:700 14px var(--rx-font);cursor:pointer;text-align:left}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-head .rx-ae-count{min-width:22px;padding:0 6px;border-radius:999px;background:var(--rx-surface-3);font:700 12px/20px var(--rx-font);text-align:center}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-head .rx-ae-chev{margin-left:auto;transition:transform var(--rx-dur-1,.12s)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-head[aria-expanded=false] .rx-ae-chev{transform:rotate(-90deg)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-body{padding:0 12px 12px}
#rx-aved-left [data-rx=aved-wearing]{max-height:min(420px,55vh);overflow:auto;overscroll-behavior:contain}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-body[hidden]{display:none}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-sub{margin:10px 0 6px;font:700 11px var(--rx-font);letter-spacing:.06em;text-transform:uppercase;color:var(--rx-text-muted)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(66px,1fr));gap:6px}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-tile{position:relative;display:block;aspect-ratio:1;padding:0;border:1px solid var(--rx-line);border-radius:var(--rx-r2);background:var(--rx-surface-2);cursor:pointer;overflow:hidden;color:inherit}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-tile:hover{border-color:var(--rx-line-strong)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-tile img{width:100%;height:100%;object-fit:contain;display:block}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-tile .rx-ae-name{position:absolute;left:0;right:0;bottom:0;padding:1px 4px;font:600 10px/1.3 var(--rx-font);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:color-mix(in srgb,var(--rx-surface-0) 78%,transparent);color:var(--rx-text-strong)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-tile[aria-current=true]{outline:2px solid var(--rx-emph);outline-offset:1px}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-tile[data-worn]::after{content:"";position:absolute;top:4px;right:4px;width:20px;height:20px;background:${CHECK} center/contain no-repeat}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-badge{position:absolute;left:3px;bottom:18px;padding:1px 4px;border-radius:4px;font:700 9px/1.3 var(--rx-font);text-transform:uppercase;background:var(--rx-warn-soft);color:var(--rx-warn)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-tile .rx-ae-x,:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-tile .rx-ae-gear{position:absolute;top:3px;width:20px;height:20px;display:grid;place-items:center;border-radius:50%;border:0;padding:0;background:color-mix(in srgb,var(--rx-surface-0) 85%,transparent);color:var(--rx-text-strong);font:700 12px/1 var(--rx-font);cursor:pointer;opacity:0}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-tile .rx-ae-x{right:3px}.rx-ae-tile .rx-ae-gear{left:3px;opacity:.9}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-tile:hover .rx-ae-x,:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-tile:focus-within .rx-ae-x{opacity:1}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-switch{display:flex;align-items:center;gap:8px;padding:6px 0;font-weight:600;color:var(--rx-text-strong)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-switch input{accent-color:var(--rx-emph);width:16px;height:16px}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-card{border:1px solid var(--rx-line-strong);border-radius:var(--rx-r3);background:var(--rx-surface-1);padding:10px 12px}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-card[hidden]{display:none}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-card-top{display:flex;align-items:center;gap:10px}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-card-top img{width:44px;height:44px;border-radius:var(--rx-r2);background:var(--rx-surface-2);object-fit:contain}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-card-title{flex:1;min-width:0}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-card-title b{display:block;color:var(--rx-text-strong);font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-card-title span{font-size:12px;color:var(--rx-text-muted)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-card details{border-top:1px solid var(--rx-line);margin-top:8px;padding-top:6px}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-card summary{display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:700;color:var(--rx-text-strong);list-style:none}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-card summary::-webkit-details-marker{display:none}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-mod{padding:1px 7px;border-radius:999px;font:700 10px/1.5 var(--rx-font);letter-spacing:.04em;background:var(--rx-surface-3);color:var(--rx-text-strong)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-mod[hidden]{display:none}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-sl{display:grid;grid-template-columns:minmax(96px,auto) 1fr 76px;gap:8px;align-items:center;padding:4px 0}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-sl label{display:flex;align-items:center;gap:6px;font-size:12px}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-sl input[type=range]{width:100%;accent-color:var(--rx-emph)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-sl input[type=number],:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-search,:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-filter,:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-adv textarea{width:100%;padding:4px 6px;border:1px solid var(--rx-line);border-radius:var(--rx-r1);background:var(--rx-surface-0);color:var(--rx-text);font:12px var(--rx-font)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-ax{display:inline-block;width:16px;height:16px;border-radius:4px;color:#fff;font:700 10px/16px var(--rx-font);text-align:center}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-tabs{display:flex;gap:4px;border-bottom:1px solid var(--rx-line);margin-bottom:8px}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-tabs button{cursor:pointer;border:0;background:none;padding:7px 10px;color:var(--rx-text-muted);font:600 13px var(--rx-font);box-shadow:inset 0 -2px 0 transparent}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-tabs button[aria-selected=true]{color:var(--rx-text-strong);box-shadow:inset 0 -2px 0 var(--rx-emph)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-quick .rx-ae-tiles{max-height:236px;overflow:auto;padding:2px}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-quick .rx-ae-row{margin-bottom:8px}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-hint{font-size:12px;color:var(--rx-text-muted)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-adv{margin-top:10px;border-top:1px solid var(--rx-line);padding-top:8px}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-adv[hidden]{display:none}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-layer{display:flex;align-items:center;gap:6px;padding:3px 0;border-top:1px solid var(--rx-line)}
:is(#rx-aved-left,#rx-aved-right,#rx-aved-view) .rx-ae-layer span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#rx-aved-left :focus-visible,#rx-aved-right :focus-visible,#rx-aved-view :focus-visible{outline:2px solid var(--rx-emph);outline-offset:2px}
li.item-card[data-rx-worn] :is(.item-card-equipped,.icon-check-selection,[class*=checkmark],[class*=check-selection],[class*=selected-icon]){display:none!important}
li.item-card[data-rx-worn="1"] .item-card-thumb{position:relative}
li.item-card[data-rx-worn="1"] .item-card-thumb::after{content:"";position:absolute;top:6px;right:6px;width:24px;height:24px;background:${CHECK} center/contain no-repeat;pointer-events:none}
.rx-ae-toast{position:fixed;left:50%;bottom:24px;translate:-50% 0;z-index:10001;max-width:min(520px,calc(100vw - 32px));padding:9px 14px;border-radius:var(--rx-r2);background:var(--rx-surface-0);color:var(--rx-text-strong);border:1px solid var(--rx-line-strong);box-shadow:var(--rx-shadow-2);font:600 13px/1.4 var(--rx-font)}
`;
const TAB_CSS = `ul li[data-rx-ico]>:first-child::before{content:"";display:inline-block;flex:none;width:16px;height:16px;margin-right:6px;vertical-align:-3px;background:currentColor;-webkit-mask:var(--rx-ico) center/contain no-repeat;mask:var(--rx-ico) center/contain no-repeat}`;

// ── state ────────────────────────────────────────────────────────────────────
let S: Settings | null = null, mounted = false, busy = false;
let rules: GridRules | null = null, raw: V2Avatar | null = null, base: WAsset[] = [], draft: WAsset[] = [];
const hist = new History<WAsset[]>();
let editBefore: WAsset[] | null = null;
let sel = 0, mode: Mode = "move", snap = false, view2d = false, thumbView = false;
const thumbs = new Map<number, string | null>(), offSale = new Set<number>();
let left: HTMLElement, right: HTMLElement, view: HTMLElement, stage: HTMLElement, svg: SVGSVGElement, note: HTMLElement, statusEl: HTMLElement;
const hidden: HTMLElement[] = [];

const say = (text: string, kind: "" | "ok" | "err" | "dirty" = "") => { if (!statusEl) return; statusEl.textContent = text; if (kind) statusEl.dataset.kind = kind; else delete statusEl.dataset.kind; };
const dirty = () => !sameLook(draft, base);
const trusted = <E extends Event>(fn: (e: E) => void) => (e: E) => { if (e.isTrusted) fn(e); };
const svgEl = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>) => {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
};
let toastEl: HTMLElement | null = null, toastT = 0;
function toast(text: string) {
  toastEl ??= h("div", { class: "rx-ae-toast", role: "status", "data-rx": "aved-toast" });
  toastEl.textContent = text;
  if (!toastEl.isConnected) document.body.append(toastEl);
  clearTimeout(toastT); toastT = window.setTimeout(() => toastEl?.remove(), 4000);
}
const img = (id: number, cls = "") => {
  const el = h("img", { alt: "", loading: "lazy", class: cls || null });
  const hit = thumbs.get(id);
  if (hit) el.src = hit;
  else if (hit === undefined) void thumb("assets", id, "150x150").then((u) => { thumbs.set(id, u); if (u) for (const i of document.querySelectorAll<HTMLImageElement>(`[data-rx-thumb="${id}"]`)) i.src = u; }).catch(() => thumbs.set(id, null));
  el.dataset.rxThumb = String(id);
  return el;
};

// ── draft changes ────────────────────────────────────────────────────────────
/** One finished change (a click): remember the old draft for Undo, take the new one, redraw everything. */
function commit(next: WAsset[]) {
  if (sameLook(next, draft) && JSON.stringify(next) === JSON.stringify(draft)) return;
  hist.record(draft); draft = next;
  if (sel && !draft.some((a) => a.id === sel)) sel = 0;
  renderAll();
}
/** Continuous edits (slider, gizmo drag): one Undo step from the first move to the release. */
const beginEdit = () => { editBefore ??= draft; };
const endEdit = () => { if (editBefore && JSON.stringify(editBefore) !== JSON.stringify(draft)) hist.record(editBefore); editBefore = null; renderBar(); renderWearing(); };
function setRefine(id: number, r: Refine) {
  const w = withRefine(draft, id, r, rules);
  if ("error" in w) return;
  draft = w.assets;
  fillCard(); applyPreview(); renderBar();
}
const undo = () => { const p = hist.undo(draft); if (p) { draft = p; if (sel && !draft.some((a) => a.id === sel)) sel = 0; renderAll(); } };
const redo = () => { const n = hist.redo(draft); if (n) { draft = n; renderAll(); } };
function discard() { if (!dirty()) return; draft = base; hist.clear(); if (sel && !draft.some((a) => a.id === sel)) sel = 0; renderAll(); say("Changes discarded."); }

async function save() {
  if (busy || !dirty()) return;
  busy = true; renderBar(); say("Saving…");
  const list = savePlan(draft, rules);
  try {
    const r = await W.wearList(list, `Save avatar (${list.length} items)`);
    if (r.ok) {
      base = draft = list; say("Saved to your avatar.", "ok");
      // Roblox's own (hidden) picture and its server thumbnail: ask for a redraw so the profile picture follows
      const rd = document.querySelector<HTMLElement>(".redraw-avatar button, .redraw-avatar a") ?? [...document.querySelectorAll<HTMLElement>("button, a, [role=button]")].find((e) => e.textContent?.trim() === "Redraw" && !e.closest("#rx-aved-left,#rx-aved-right,#rx-aved-view,#rx-adv"));
      rd?.click();
    } else say(r.error, "err");
  } catch (e) { say(`Could not save: ${errMsg(e)}`, "err"); }
  finally { busy = false; renderAll(); }
}
async function saveOutfit(name: string) {
  const bad = checkOutfitName(name);
  if (bad) { say(bad, "err"); return; }
  if (busy || !raw) return;
  busy = true; renderBar(); say("Creating the outfit…");
  try {
    const look = { ...lookFromAvatar(raw), assets: savePlan(draft, rules) };
    const r = await runSteps([createOutfitStep(name, look)], (id) => draft.find((a) => a.id === id)?.name ?? `#${id}`);
    say(r.ok ? `Saved as the outfit "${name.trim()}" (your avatar itself is ${dirty() ? "not saved yet" : "unchanged"}).` : r.report.find((x) => !x.ok)?.text ?? "Roblox refused the outfit.", r.ok ? "ok" : "err");
  } catch (e) { say(`Could not create the outfit: ${errMsg(e)}`, "err"); }
  finally { busy = false; renderBar(); }
}

/** Stage one item (Roblox's grid, our lists, wear by ID). */
function stage1(item: WAsset): boolean {
  const t = stageToggle(draft, item, rules);
  if ("error" in t) { say(`Not added. ${t.error}. Take one off first.`, "err"); toast(`Not added: ${t.error}`); return false; }
  commit(t.assets);
  const verb = t.action === "add" ? "Added" : "Took off";
  say(`${verb} ${item.name}${t.replaced.length ? ` (replaces ${t.replaced.map((r) => r.name).join(", ")})` : ""}. Preview only: Save to keep it.`, "dirty");
  return true;
}

// ── Roblox's item grid (hook in pages/avatar.ts) ─────────────────────────────
const cardId = (li: Element) => Number(li.querySelector(THUMB)?.getAttribute("data-thumbnail-target-id")) || 0;
const isAssetCard = (li: Element) => /^asset$/i.test(li.querySelector(THUMB)?.getAttribute("data-thumbnail-type") ?? "");
/** Synchronous: the editor stages every asset card while it is up. */
export const claims = (li: Element): boolean => mounted && isAssetCard(li) && cardId(li) > 0;
/** A real click on an asset card picture, stopped by the hook. Items that cannot be worn this way go back to Roblox (untrusted click). */
export async function card(li: HTMLElement, target: HTMLElement): Promise<void> {
  const id = cardId(li);
  const giveBack = () => { if (target.isConnected) target.click(); later(); };
  if (!id) return giveBack();
  try {
    await Promise.all([W.rules(), W.assetTypes([id]).catch(() => undefined)]);
    const t = W.types.get(id);
    if (t == null || !W.wearableType(t)) return giveBack();
    const name = li.querySelector("[data-item-name]")?.getAttribute("data-item-name") || li.querySelector(".item-card-name")?.textContent?.trim() || W.names.get(id) || `#${id}`;
    stage1(draft.find((a) => a.id === id) ?? { id, name, assetType: { id: t, name: W.typeName(t) } });
  } catch (e) { say(`Could not read that item: ${errMsg(e)}`, "err"); }
}
function markCards() {
  const worn = new Set(draft.map((a) => a.id));
  for (const li of document.querySelectorAll<HTMLElement>("li.item-card")) {
    if (!isAssetCard(li)) continue;
    const v = worn.has(cardId(li)) ? "1" : "0";
    if (li.dataset.rxWorn !== v) li.dataset.rxWorn = v;
  }
}
let markT = 0;
const remark = () => { if (!mounted) return; clearTimeout(markT); markT = window.setTimeout(markCards, 350); };

// Roblox wrote something itself (an outfit, a bundle, the Body tab): read the avatar again and keep the draft on top of it.
let refreshT = 0;
function later(ms = 2500) { clearTimeout(refreshT); refreshT = window.setTimeout(() => void refresh(), ms); }
async function refresh() {
  if (busy || !mounted) return;
  try {
    const fresh = await rbx<V2Avatar>(AVATAR_URL, { fresh: true, retry429: false });
    const look = lookFromAvatar(fresh);
    const sameBody = JSON.stringify([fresh.bodyColor3s, fresh.scales, fresh.playerAvatarType]) === JSON.stringify([raw?.bodyColor3s, raw?.scales, raw?.playerAvatarType]);
    if (sameLook(look.assets, base) && sameBody) return;
    const wasDirty = dirty();
    raw = fresh;
    if (wasDirty) { draft = rebase(base, draft, look.assets, rules); base = look.assets; hist.clear(); say("Roblox changed your avatar; your unsaved changes are kept on top.", "dirty"); }
    else { base = draft = look.assets; hist.clear(); }
    renderAll();
  } catch { /* offline or logged out: keep what we have */ }
}

// ── 3D preview ───────────────────────────────────────────────────────────────
let viewer: ViewerHandle | null = null, vbox: HTMLElement | null = null, shownKey = "", wantKey = "", renderT = 0;
let partOf = new Map<number, string>(), partBy = new Map<string, PartInfo>(), shown = new Map<number, Refine>();
let basis: Basis = basisFrom([0, 0, 0]);
const deltaOf = (id: number): M4 => {
  const a = draft.find((x) => x.id === id), g = partOf.get(id), p = g ? partBy.get(g) : undefined;
  if (!a || !p) return IDENT;
  return deltaMatrix(p.center, basis, shown.get(id) ?? REFINE_DEFAULT, refineOf(a));
};
function applyPreview() {
  if (!viewer) return;
  for (const [id, g] of partOf) {
    const a = draft.find((x) => x.id === id);
    const same = !a || JSON.stringify(refineOf(a)) === JSON.stringify(shown.get(id) ?? REFINE_DEFAULT);
    viewer.setPartMatrix(g, same ? null : deltaOf(id));
  }
  viewer.setHighlight(sel ? partOf.get(sel) ?? null : null);
  if (!partOf.size) drawGizmo();
}
function renderAvatarBody() {
  const assets = renderAssets(draft, base);
  const av: V2Avatar = { playerAvatarType: raw?.playerAvatarType ?? "R15", scales: raw?.scales, bodyColor3s: raw?.bodyColor3s, assets: assets.map((a) => ({ id: a.id, assetType: a.assetType, currentVersionId: a.currentVersionId, meta: a.meta })) };
  return { body: renderBody(av), assets };
}
function schedule3d(now = false) {
  const { body } = renderAvatarBody();
  wantKey = definitionKey(body);
  if (wantKey === shownKey) { applyPreview(); return; }
  clearTimeout(renderT);
  renderT = window.setTimeout(() => void build3d(), now ? 0 : 700);
}
async function build3d() {
  const { body, assets } = renderAvatarBody(), key = definitionKey(body);
  if (key === shownKey) return;
  shownKey = key;
  let api;
  try { api = await loadViewer(); } catch { show2d(true, "3D preview unavailable (the viewer did not load). Showing your saved 2D picture."); return; }
  const box = h("div", { class: "rx-ae-v3d", "data-rx": "aved-v3d" });
  const first = !viewer;
  if (!first) { box.dataset.pending = ""; note.textContent = "Updating the 3D preview…"; }
  stage.insertBefore(box, svg);
  const v = api.mountViewer(box, body, { parts: true, bare: true, autoRotate: false, rateLimitUi: first, orbit: viewer?.orbit() ?? null, camera: thumbView ? previewCamera("fullBody", defaultCam()) : null });
  try { await v.ready; }
  catch (e) {
    box.remove(); v.destroy();
    if (key !== shownKey) return;
    shownKey = "";
    const err = asAvatar3dError(e);
    if (err.kind === "rate") { note.textContent = `Roblox limits how often 3D models are built; the preview updates in ${Math.round(err.retryAfter || 30)} s.`; renderT = window.setTimeout(() => void build3d(), (err.retryAfter || 30) * 1000); return; }
    if (first) show2d(true, err.kind === "login" ? "Log in to see the 3D preview. Showing your saved 2D picture." : "Couldn't build the 3D preview. Showing your saved 2D picture.");
    else note.textContent = "Couldn't update the 3D preview (the last one stays).";
    return;
  }
  if (key !== shownKey) { v.destroy(); box.remove(); return; }
  viewer?.destroy(); vbox?.remove();
  viewer = v; vbox = box; delete box.dataset.pending; note.textContent = "";
  if (thumbView) v.setCamera(previewCamera("fullBody", defaultCam())); // toggled while this model was being built
  if (view2d) box.style.visibility = "hidden";
  const parts = v.parts();
  partBy = new Map(parts.map((p) => [p.name, p]));
  partOf = mapParts(parts.map((p) => p.name), assets);
  shown = new Map(assets.map((a) => [a.id, refineOf(a)]));
  let lo: V3 = [Infinity, Infinity, Infinity], hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p.min[k]); hi[k] = Math.max(hi[k], p.max[k]); }
  if (!parts.length) { lo = [0, 0, 0]; hi = [0, 0, 0]; }
  basis = basisFrom([(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2], v.cameraPos());
  stage.dataset.parts = String(partOf.size);
  v.onDraw = drawGizmo;
  v.onTap = pick;
  applyPreview();
  if (key !== wantKey) schedule3d();
}
function show2d(on: boolean, why = "") {
  view2d = on;
  stage.querySelector("img.rx-ae-2d")?.remove();
  if (on) {
    const im = h("img", { class: "rx-ae-2d", alt: "Your saved avatar (2D)", "data-rx": "aved-2d" });
    void viewerId().then((uid) => (uid ? thumb("users/avatar", uid, "420x420") : null)).then((u) => { if (u) im.src = u; }).catch(() => undefined);
    stage.insertBefore(im, svg);
  }
  if (vbox) vbox.style.visibility = on ? "hidden" : "";
  note.textContent = on ? why || "Saved look (2D). Unsaved changes show in 3D." : "";
  left.querySelector("[data-rx=aved-view-2d]")?.setAttribute("aria-pressed", String(on));
  drawGizmo();
}

/** Tap on the model: select the accessory under the pointer (smallest screen box that holds the point). */
function pick(x: number, y: number) {
  if (!viewer) return;
  let best = 0, area = Infinity;
  for (const [id, g] of partOf) {
    const p = partBy.get(g), a = draft.find((q) => q.id === id);
    if (!p || !a || !canRefine(rules, a.assetType.id)) continue;
    const m = deltaOf(id);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      const c: V3 = [i & 1 ? p.max[0] : p.min[0], i & 2 ? p.max[1] : p.min[1], i & 4 ? p.max[2] : p.min[2]];
      const s = viewer.project(...apply(m, c));
      if (!s) continue;
      x0 = Math.min(x0, s[0]); y0 = Math.min(y0, s[1]); x1 = Math.max(x1, s[0]); y1 = Math.max(y1, s[1]);
    }
    if (x >= x0 && x <= x1 && y >= y0 && y <= y1 && (x1 - x0) * (y1 - y0) < area) { area = (x1 - x0) * (y1 - y0); best = id; }
  }
  select(best);
}

// ── gizmo ────────────────────────────────────────────────────────────────────
type Drag = { axis: Axis; mode: Mode; start: Refine; p0: [number, number]; o: [number, number]; s: [number, number]; sign: number; id: number };
let drag: Drag | null = null;
const geom = new Map<Axis, { s: [number, number]; sign: number }>();
let gO: [number, number] = [0, 0];
function drawGizmo() {
  if (!svg) return;
  const a = draft.find((x) => x.id === sel), g = partOf.get(sel), p = g ? partBy.get(g) : undefined;
  if (S?.["aved.gizmo"] === false || !viewer || view2d || !a || !p || !canRefine(rules, a.assetType.id)) { if (svg.firstChild) svg.replaceChildren(); return; }
  const piv = apply(deltaOf(sel), p.center), O = viewer.project(...piv);
  if (!O) { svg.replaceChildren(); return; }
  gO = [O[0], O[1]];
  const scr = (v: V3, k: number) => viewer!.project(piv[0] + v[0] * k, piv[1] + v[1] * k, piv[2] + v[2] * k);
  let pxs = 0;
  for (const ax of ["X", "Y", "Z"] as const) { const e = scr(axisDir(basis, ax), 1); if (e) pxs = Math.max(pxs, Math.hypot(e[0] - O[0], e[1] - O[1])); }
  if (pxs < 1e-3) { svg.replaceChildren(); return; }
  const L = 70 / pxs; // studs that make the longest axis ~70 px
  const kids: SVGElement[] = [];
  for (const ax of ["X", "Y", "Z"] as const) {
    const c = AXC[ax], dir = axisDir(basis, ax), e = scr(dir, L);
    if (!e) continue;
    const s1 = scr(dir, 1)!;
    const s: [number, number] = [s1[0] - O[0], s1[1] - O[1]];
    if (mode === "rotate") {
      const [a1, a2] = ringPlane(basis, ax), pts: [number, number][] = [];
      for (let i = 0; i < 48; i++) {
        const t = (i / 48) * Math.PI * 2, k = L * 0.85;
        const w: V3 = [a1[0] * Math.cos(t) + a2[0] * Math.sin(t), a1[1] * Math.cos(t) + a2[1] * Math.sin(t), a1[2] * Math.cos(t) + a2[2] * Math.sin(t)];
        const q = scr(w, k); if (q) pts.push([q[0], q[1]]);
      }
      const d = pts.map((q) => q.join(",")).join(" ");
      geom.set(ax, { s, sign: ringSign(pts) });
      kids.push(svgEl("polygon", { points: d, fill: "none", stroke: c, "stroke-width": 2.5, opacity: 0.95 }),
        svgEl("polygon", { points: d, fill: "none", stroke: "transparent", "stroke-width": 14, "data-axis": ax, "data-rx": `aved-gizmo-${ax}` }));
    } else {
      geom.set(ax, { s, sign: 1 });
      const dx = e[0] - O[0], dy = e[1] - O[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l;
      kids.push(svgEl("line", { x1: O[0], y1: O[1], x2: e[0], y2: e[1], stroke: c, "stroke-width": 3, "stroke-linecap": "round" }));
      if (mode === "move") kids.push(svgEl("polygon", { points: `${e[0] + ux * 12},${e[1] + uy * 12} ${e[0] - uy * 6},${e[1] + ux * 6} ${e[0] + uy * 6},${e[1] - ux * 6}`, fill: c }));
      else kids.push(svgEl("rect", { x: e[0] - 5, y: e[1] - 5, width: 10, height: 10, rx: 2, fill: c, "data-axis": ax, "data-rx": `aved-gizmo-${ax}-box` }));
      kids.push(svgEl("line", { x1: O[0], y1: O[1], x2: e[0] + ux * 12, y2: e[1] + uy * 12, stroke: "transparent", "stroke-width": 16, "data-axis": ax, "data-rx": `aved-gizmo-${ax}` }));
    }
  }
  if (mode === "scale") kids.push(svgEl("rect", { x: O[0] - 6, y: O[1] - 6, width: 12, height: 12, rx: 2, fill: "var(--rx-text-strong)", "data-axis": "X", "data-rx": "aved-gizmo-center" }));
  svg.dataset.mode = mode;
  svg.replaceChildren(...kids);
}
function gizmoDown(e: PointerEvent) {
  const t = (e.target as Element).closest?.("[data-axis]");
  if (!t || !e.isTrusted || e.button) return;
  const a = draft.find((x) => x.id === sel);
  if (!a) return;
  e.preventDefault(); e.stopPropagation();
  const ax = t.getAttribute("data-axis") as Axis, r = svg.getBoundingClientRect(), gm = geom.get(ax) ?? { s: [0, 0] as [number, number], sign: 1 };
  drag = { axis: ax, mode, start: refineOf(a), p0: [e.clientX - r.left, e.clientY - r.top], o: gO, s: gm.s, sign: gm.sign, id: sel };
  beginEdit();
  addEventListener("pointermove", gizmoMove);
  addEventListener("pointerup", gizmoUp);
  addEventListener("pointercancel", gizmoUp);
}
function gizmoMove(e: PointerEvent) {
  if (!drag) return;
  const r = svg.getBoundingClientRect(), p: [number, number] = [e.clientX - r.left, e.clientY - r.top];
  const a = draft.find((x) => x.id === drag!.id);
  if (!a) return;
  const amount = drag.mode === "move" ? axisDelta(drag.s, [p[0] - drag.p0[0], p[1] - drag.p0[1]])
    : drag.mode === "rotate" ? sweep(drag.o, drag.p0, p) * drag.sign : scaleRatio(drag.o, drag.p0, p);
  setRefine(drag.id, applyGizmo(drag.start, drag.mode, drag.axis, amount, snap !== e.shiftKey, refineBounds(rules, a.assetType.name)));
}
function gizmoUp() {
  drag = null;
  removeEventListener("pointermove", gizmoMove); removeEventListener("pointerup", gizmoUp); removeEventListener("pointercancel", gizmoUp);
  endEdit();
}

// ── left column ──────────────────────────────────────────────────────────────
let bar: Record<string, HTMLButtonElement> = {};
let wearBody: HTMLElement, wearHead: HTMLElement, wearOpen = true, advOpen = false;
function buildLeft(): HTMLElement {
  svg = svgEl("svg", { "data-rx": "aved-gizmo", "aria-hidden": "true" }) as SVGSVGElement;
  svg.addEventListener("pointerdown", gizmoDown);
  note = h("div", { class: "rx-ae-note", role: "status", "aria-live": "polite", "data-rx": "aved-note" });
  stage = h("div", { class: "rx-ae-stage", "data-rx": "aved-stage" }, svg, note);
  const B = (key: string, label: string, onclick: (e: MouseEvent) => void, extra: Record<string, unknown> = {}) =>
    (bar[key] = h("button", { type: "button", class: "rx-ae-btn", "data-rx": `aved-${key}`, onclick, ...extra }, label) as HTMLButtonElement);
  const pop = h("div", { class: "rx-ae-pop", hidden: true, role: "menu", "data-rx": "aved-save-pop" });
  const nameIn = h("input", { type: "text", maxlength: 100, placeholder: "Outfit name", "aria-label": "Outfit name", "data-rx": "aved-outfit-name" });
  pop.append(h("div", { class: "rx-ae-hint" }, "Save the look in the preview as a new outfit:"), nameIn,
    h("div", { class: "rx-ae-row" }, h("button", { type: "button", class: "rx-ae-btn rx-ae-sm", "data-rx": "aved-outfit-create", onclick: trusted(() => { pop.hidden = true; void saveOutfit(nameIn.value); }) }, "Create outfit"),
      h("button", { type: "button", class: "rx-ae-btn rx-ae-sm", onclick: () => { pop.hidden = true; } }, "Cancel")));
  const saveBtn = B("save", "Save", trusted(() => void save()), { class: "rx-ae-btn rx-ae-primary", title: "Save the preview to your avatar (one request)" });
  const more = B("save-menu", "▾", () => { pop.hidden = !pop.hidden; if (!pop.hidden) nameIn.focus(); }, { class: "rx-ae-btn rx-ae-primary", "aria-label": "More save options", "aria-haspopup": "menu" });
  const row1 = h("div", { class: "rx-ae-row" },
    B("undo", "Undo", () => undo(), { title: "Undo (Ctrl+Z)" }), B("redo", "Redo", () => redo(), { title: "Redo (Ctrl+Y)" }),
    h("span", { class: "rx-ae-grow" }), B("discard", "Discard", () => discard(), { title: "Throw away the unsaved changes" }),
    h("span", { class: "rx-ae-menu" }, h("span", { class: "rx-ae-split" }, saveBtn, more), pop));
  const row2 = h("div", { class: "rx-ae-row" },
    B("view-2d", "2D", () => show2d(!view2d), { "aria-pressed": "false", title: "Your saved 2D picture", class: "rx-ae-btn rx-ae-sm" }),
    B("view-thumb", "Thumbnail", () => { thumbView = !thumbView; bar["view-thumb"].setAttribute("aria-pressed", String(thumbView)); viewer?.setCamera(thumbView ? previewCamera("fullBody", defaultCam()) : null); }, { "aria-pressed": "false", title: "Frame it like your avatar thumbnail", class: "rx-ae-btn rx-ae-sm" }),
    B("view-scene", "Scene", () => { const on = stage.classList.toggle("rx-ae-scene"); bar["view-scene"].setAttribute("aria-pressed", String(on)); }, { "aria-pressed": "false", title: "Backdrop and floor", class: "rx-ae-btn rx-ae-sm" }),
    B("view-full", "Fullscreen", () => { if (document.fullscreenElement) void document.exitFullscreen(); else void stage.requestFullscreen?.().catch(() => undefined); }, { class: "rx-ae-btn rx-ae-sm" }),
    h("span", { class: "rx-ae-grow" }),
    B("view-reset", "↺", () => viewer?.resetView(), { "aria-label": "Reset the camera", title: "Reset the camera", class: "rx-ae-btn rx-ae-sm" }));
  statusEl = h("div", { class: "rx-ae-status", role: "status", "aria-live": "polite", "data-rx": "aved-status" });
  // the 3D preview goes INTO Roblox's picture box (.avatar-thumbnail), the toolbar + Currently Wearing under Roblox's Redraw line (mount)
  view = h("div", { id: "rx-aved-view", "data-rx": "aved-view" }, stage);
  view.addEventListener("keydown", keys);
  const root = h("div", { id: "rx-aved-left", "data-rx": "aved-left" }, row1, statusEl, row2);
  if (S?.["aved.wear"] !== false) {
    wearOpen = localStorage.getItem("rx.aved.wear") !== "0";
    wearHead = h("button", { type: "button", class: "rx-ae-head", "aria-expanded": String(wearOpen), "data-rx": "aved-wear-head", onclick: () => {
      wearOpen = !wearOpen; wearHead.setAttribute("aria-expanded", String(wearOpen)); wearBody.hidden = !wearOpen;
      try { localStorage.setItem("rx.aved.wear", wearOpen ? "1" : "0"); } catch { /* storage blocked */ }
    } });
    wearBody = h("div", { class: "rx-ae-body", hidden: !wearOpen, "data-rx": "aved-wearing" });
    root.append(h("section", { class: "rx-ae-panel", "aria-label": "Currently Wearing" }, wearHead, wearBody));
  }
  root.addEventListener("keydown", keys);
  return root;
}
function keys(e: KeyboardEvent) {
  if (!(e.ctrlKey || e.metaKey) || (e.target as Element).matches?.("input[type=text],input:not([type]),textarea")) return;
  const k = e.key.toLowerCase();
  if (k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
  else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); redo(); }
}
function renderBar() {
  if (!bar.save) return;
  const d = dirty();
  bar.undo.disabled = busy || !hist.canUndo; bar.redo.disabled = busy || !hist.canRedo;
  bar.discard.disabled = busy || !d; bar.save.disabled = busy || !d; bar["save-menu"].disabled = busy;
  left.dataset.dirty = String(d);
  if (d && !busy && (!statusEl.textContent || statusEl.dataset.kind === "ok")) say("Unsaved changes: Save to keep them, Discard to drop them.", "dirty");
  if (!d && statusEl.dataset.kind === "dirty") say("");
}

function renderWearing() {
  if (!wearBody) return;
  wearHead.replaceChildren("Currently Wearing", h("span", { class: "rx-ae-count", "data-rx": "aved-count" }, String(draft.length)), h("span", { class: "rx-ae-chev", "aria-hidden": "true" }, "▾"));
  const kids: Node[] = [];
  const f = facialOn(draft);
  const fx = h("input", { type: "checkbox", role: "switch", "data-rx": "aved-facial", checked: f === true, disabled: f === null || busy,
    onchange: (e: Event) => commit(withFacial(draft, (e.target as HTMLInputElement).checked)) });
  kids.push(h("label", { class: "rx-ae-switch", title: f === null ? "Wear a dynamic head to use facial animation" : "Animate the face (dynamic heads)" }, fx, "Facial Animation"));
  for (const g of groupWorn(draft)) {
    kids.push(h("div", { class: "rx-ae-sub" }, g.label));
    kids.push(h("div", { class: "rx-ae-tiles" }, g.items.map((a) => {
      const adj = canRefine(rules, a.assetType.id);
      const tile = h("div", { class: "rx-ae-tile", role: "button", tabindex: "0", title: `${a.name} (${a.assetType.name})${adj ? ": click to adjust" : ""}`, "data-rx": "aved-worn", "data-id": a.id, "aria-current": String(sel === a.id),
        onclick: () => { if (adj) select(sel === a.id ? 0 : a.id); },
        onkeydown: (e: KeyboardEvent) => { if ((e.key === "Enter" || e.key === " ") && e.target === tile) { e.preventDefault(); if (adj) select(sel === a.id ? 0 : a.id); } } },
        img(a.id), h("span", { class: "rx-ae-name" }, a.name),
        offSale.has(a.id) ? h("span", { class: "rx-ae-badge", "data-rx": "aved-offsale" }, "Off Sale") : null,
        adj ? h("button", { type: "button", class: "rx-ae-gear", title: "Adjust position, rotation and scale", "aria-label": `Adjust ${a.name}`, "data-rx": "aved-adjust", onclick: (e: Event) => { e.stopPropagation(); select(a.id); } }, "⚙") : null,
        h("button", { type: "button", class: "rx-ae-x", title: "Take off (preview)", "aria-label": `Take off ${a.name}`, "data-rx": "aved-takeoff", onclick: (e: Event) => { e.stopPropagation(); stage1(a); } }, "×"));
      return tile;
    })));
  }
  if (!draft.length) kids.push(h("div", { class: "rx-ae-hint" }, "Nothing worn."));
  const advBtn = h("button", { type: "button", class: "rx-ae-btn rx-ae-sm", "aria-expanded": String(advOpen), "data-rx": "aved-advanced", onclick: () => { advOpen = !advOpen; renderWearing(); } }, "Advanced");
  kids.push(h("div", { class: "rx-ae-row", style: { marginTop: "10px" } }, advBtn));
  if (advOpen) kids.push(buildAdvanced());
  wearBody.replaceChildren(...kids);
}
function buildAdvanced(): HTMLElement {
  const ta = h("textarea", { rows: 2, placeholder: "Asset ids or item links", "aria-label": "Asset ids or item links", "data-rx": "aved-ids" });
  const msg = h("div", { class: "rx-ae-hint", role: "status" });
  const add = h("button", { type: "button", class: "rx-ae-btn rx-ae-sm", "data-rx": "aved-ids-add", onclick: async () => {
    const refs = parseRefs(ta.value).filter((r) => r.kind === "asset").map((r) => r.id).slice(0, 50);
    if (!refs.length) { msg.textContent = "Paste one or more asset ids or item links."; return; }
    msg.textContent = "Looking up…";
    await Promise.all([W.rules(), W.assetTypes(refs).catch(() => undefined)]);
    const errs: string[] = [], items: WAsset[] = [];
    for (const id of refs) {
      const t = W.types.get(id);
      if (t == null) errs.push(`#${id}: not found`); else if (!W.wearableType(t)) errs.push(`${W.names.get(id) ?? "#" + id}: ${W.typeName(t)} cannot be worn this way`);
      else items.push({ id, name: W.names.get(id) ?? `#${id}`, assetType: { id: t, name: W.typeName(t) } });
    }
    const p = addMany(draft, items, rules, gridCaps(rules));
    if (p.added.length) commit(p.assets);
    msg.textContent = [p.added.length ? `Added to the preview: ${p.added.map((a) => a.name).join(", ")}` : "", ...errs, ...p.errors].filter(Boolean).join(" · ") || "Nothing to add.";
  } }, "Add to preview");
  const seq = layerSequence(draft);
  const layers = seq.length ? seq.map((a, i) => h("div", { class: "rx-ae-layer", "data-rx": "aved-layer", "data-id": a.id }, h("span", { title: a.name }, a.name),
    h("button", { type: "button", class: "rx-ae-btn rx-ae-sm", disabled: i === 0, title: "Move inward", "data-rx": "aved-layer-in", onclick: () => { const m = moveLayer(draft, a.id, "in"); if (m) commit(m); } }, "▲"),
    h("button", { type: "button", class: "rx-ae-btn rx-ae-sm", disabled: i === seq.length - 1, title: "Move outward", "data-rx": "aved-layer-out", onclick: () => { const m = moveLayer(draft, a.id, "out"); if (m) commit(m); } }, "▼")))
    : [h("div", { class: "rx-ae-hint" }, "No layered clothing worn.")];
  return h("div", { class: "rx-ae-adv", "data-rx": "aved-adv" }, h("div", { class: "rx-ae-sub" }, "Wear by ID"), ta, h("div", { class: "rx-ae-row", style: { marginTop: "6px" } }, add), msg,
    h("div", { class: "rx-ae-sub" }, "Layer order (innermost first)"), ...layers);
}

// ── right column: accessory card + Recently Equipped / Added ─────────────────
let cardEl: HTMLElement, cardInputs: Record<string, HTMLInputElement> = {}, cardFor = 0;
function select(id: number) {
  sel = id;
  if (sel && !draft.some((a) => a.id === sel)) sel = 0;
  renderCard(); renderWearing(); applyPreview(); drawGizmo();
  if (sel) cardEl?.scrollIntoView?.({ block: "nearest" });
}
function renderCard() {
  if (!cardEl) return;
  const a = draft.find((x) => x.id === sel);
  if (!a || !canRefine(rules, a.assetType.id)) { cardEl.hidden = true; cardFor = 0; return; }
  cardEl.hidden = false;
  if (cardFor === a.id) { fillCard(); return; }
  cardFor = a.id; cardInputs = {};
  const b = refineBounds(rules, a.assetType.name);
  const modeBtn = (m: Mode, label: string) => h("button", { type: "button", class: "rx-ae-btn rx-ae-sm", "aria-pressed": String(mode === m), "data-rx": `aved-mode-${m}`, onclick: () => { mode = m; renderCard(); cardEl.querySelectorAll("[data-rx^=aved-mode-]").forEach((x) => x.setAttribute("aria-pressed", String(x.getAttribute("data-rx") === `aved-mode-${m}`))); drawGizmo(); } }, label);
  const slider = (k: "position" | "rotation", ax: Axis, label: string) => {
    const [lo, hi] = b[k][ax], step = k === "position" ? 0.005 : 0.5;
    const rng = h("input", { type: "range", min: lo, max: hi, step, "aria-label": `${label} ${ax}`, "data-rx": `aved-${k === "position" ? "pos" : "rot"}-${ax}` }) as HTMLInputElement;
    const num = h("input", { type: "number", min: lo, max: hi, step: k === "position" ? 0.01 : 1, "aria-label": `${label} ${ax} value`, "data-rx": `aved-${k === "position" ? "pos" : "rot"}-${ax}-num` }) as HTMLInputElement;
    const set = (v: number) => { const cur = refineOf(draft.find((x) => x.id === cardFor)!); const step2 = snap ? (k === "position" ? SNAP.position : SNAP.rotation) : 0; setRefine(cardFor, { ...cur, [k]: { ...cur[k], [ax]: step2 ? Math.round(v / step2) * step2 : v } }); };
    rng.addEventListener("input", () => { beginEdit(); set(Number(rng.value)); });
    rng.addEventListener("change", endEdit);
    num.addEventListener("change", () => { beginEdit(); set(Number(num.value)); endEdit(); });
    cardInputs[`${k}${ax}`] = rng; cardInputs[`${k}${ax}n`] = num;
    return h("div", { class: "rx-ae-sl" }, h("label", null, h("span", { class: "rx-ae-ax", style: { background: AXC[ax] } }, ax), label), rng, num);
  };
  const sb = withScale(REFINE_DEFAULT, 0, b).scale.X, sbHi = withScale(REFINE_DEFAULT, 99, b).scale.X;
  const srng = h("input", { type: "range", min: sb, max: sbHi, step: 0.005, "aria-label": "Scale", "data-rx": "aved-scale" }) as HTMLInputElement;
  const snum = h("input", { type: "number", min: Math.round(sb * 100), max: Math.round(sbHi * 100), step: 1, "aria-label": "Scale percent", "data-rx": "aved-scale-num" }) as HTMLInputElement;
  const setS = (v: number) => { const cur = refineOf(draft.find((x) => x.id === cardFor)!); setRefine(cardFor, withScale(cur, snap ? Math.round(v / SNAP.scale) * SNAP.scale : v, b)); };
  srng.addEventListener("input", () => { beginEdit(); setS(Number(srng.value)); });
  srng.addEventListener("change", endEdit);
  snum.addEventListener("change", () => { beginEdit(); setS(Number(snum.value) / 100); endEdit(); });
  cardInputs.scale = srng; cardInputs.scalen = snum;
  const mod = (k: string) => h("span", { class: "rx-ae-mod", "data-rx": `aved-modified-${k}`, hidden: true }, "MODIFIED");
  const resetPart = (k: keyof Refine) => () => { const cur = refineOf(draft.find((x) => x.id === cardFor)!); beginEdit(); setRefine(cardFor, { ...cur, [k]: { ...REFINE_DEFAULT[k] } }); endEdit(); };
  const snapBtn = h("button", { type: "button", class: "rx-ae-btn rx-ae-sm", "aria-pressed": String(snap), "data-rx": "aved-snap", title: "Snap to steps (0.05 stud, 5°, 5%). Hold Shift while dragging to switch.", onclick: () => { snap = !snap; snapBtn.setAttribute("aria-pressed", String(snap)); } }, "Snap");
  cardEl.replaceChildren(
    h("div", { class: "rx-ae-card-top" }, img(a.id), h("div", { class: "rx-ae-card-title" }, h("b", { "data-rx": "aved-card-name" }, a.name), h("span", null, a.assetType.name)),
      h("button", { type: "button", class: "rx-ae-btn rx-ae-sm", "data-rx": "aved-reset", title: "Back to Roblox's default placement", onclick: () => { beginEdit(); setRefine(cardFor, REFINE_DEFAULT); endEdit(); } }, "Reset"),
      h("button", { type: "button", class: "rx-ae-btn rx-ae-sm", "aria-label": "Close", "data-rx": "aved-close", onclick: () => select(0) }, "×")),
    h("div", { class: "rx-ae-row", style: { marginTop: "8px" } }, modeBtn("move", "Move"), modeBtn("rotate", "Rotate"), modeBtn("scale", "Scale"), h("span", { class: "rx-ae-grow" }), snapBtn),
    h("details", { open: true }, h("summary", null, "Position", mod("position")), slider("position", "X", "Left/Right"), slider("position", "Y", "Up/Down"), slider("position", "Z", "Forward/Back"),
      h("div", { class: "rx-ae-row" }, h("button", { type: "button", class: "rx-ae-btn rx-ae-sm", "data-rx": "aved-reset-position", onclick: resetPart("position") }, "Reset Position"))),
    h("details", { open: true }, h("summary", null, "Rotation", mod("rotation")), slider("rotation", "X", "Tilt"), slider("rotation", "Y", "Turn"), slider("rotation", "Z", "Roll"),
      h("div", { class: "rx-ae-row" }, h("button", { type: "button", class: "rx-ae-btn rx-ae-sm", "data-rx": "aved-reset-rotation", onclick: resetPart("rotation") }, "Reset Rotation"))),
    h("details", { open: true }, h("summary", null, "Scale", mod("scale")), h("div", { class: "rx-ae-sl" }, h("label", null, "Size %"), srng, snum),
      h("div", { class: "rx-ae-row" }, h("button", { type: "button", class: "rx-ae-btn rx-ae-sm", "data-rx": "aved-reset-scale", onclick: resetPart("scale") }, "Reset Scale"))),
    h("div", { class: "rx-ae-hint", style: { marginTop: "6px" } }, partOf.has(a.id) ? "Drag the arrows, rings or handles on the model, or use the sliders. Changes are a preview until you Save."
      : "Use the sliders; this item's preview cannot be moved in 3D here, Save shows the result."));
  fillCard();
}
function fillCard() {
  const a = draft.find((x) => x.id === cardFor);
  if (!a || !cardEl || cardEl.hidden) return;
  const r = refineOf(a);
  for (const k of ["position", "rotation"] as const) for (const ax of ["X", "Y", "Z"] as const) {
    const rng = cardInputs[`${k}${ax}`], num = cardInputs[`${k}${ax}n`];
    if (rng && document.activeElement !== rng) rng.value = String(r[k][ax]);
    if (num && document.activeElement !== num) num.value = String(Math.round(r[k][ax] * 1000) / 1000);
  }
  if (cardInputs.scale && document.activeElement !== cardInputs.scale) cardInputs.scale.value = String(r.scale.X);
  if (cardInputs.scalen && document.activeElement !== cardInputs.scalen) cardInputs.scalen.value = String(Math.round(r.scale.X * 100));
  for (const k of ["position", "rotation", "scale"] as const) { const m = cardEl.querySelector<HTMLElement>(`[data-rx=aved-modified-${k}]`); if (m) m.hidden = isDefault(r, k); }
}

let quickTab: "equipped" | "added" = "equipped", quickQ = "", quickF = "all";
const quick: Record<"equipped" | "added", { items: QuickItem[]; state: "" | "loading" | "done" | "error"; next: string | null }> = { equipped: { items: [], state: "", next: null }, added: { items: [], state: "", next: null } };
let quickGrid: HTMLElement | null = null, quickMore: HTMLButtonElement | null = null;
async function loadQuick(tab: "equipped" | "added", more = false) {
  const q = quick[tab];
  if (q.state === "loading" || (q.state === "done" && !more)) return;
  q.state = "loading"; renderQuick();
  try {
    if (tab === "equipped") { q.items = parseRecent(await rbx<unknown>(RECENT_URL, { ttl: 60_000, retry429: false })); q.next = null; }
    else { await W.rules(); const p = parseAdded(await rbx<unknown>(addedUrl(more ? q.next : null), { ttl: 60_000, retry429: false }), W.typeName); q.items = more ? [...q.items, ...p.items] : p.items; q.next = p.next; }
    q.state = "done";
  } catch { q.state = "error"; }
  renderQuick();
}
function buildRight(): HTMLElement {
  cardEl = h("section", { class: "rx-ae-card", hidden: true, "aria-label": "Adjust accessory", "data-rx": "aved-card" });
  const root = h("div", { id: "rx-aved-right", "data-rx": "aved-right" }, cardEl);
  if (S?.["aved.recent"] !== false) {
    const tabBtn = (k: "equipped" | "added", label: string) => h("button", { type: "button", role: "tab", "aria-selected": String(quickTab === k), "data-rx": `aved-tab-${k}`, onclick: () => {
      quickTab = k; root.querySelectorAll(".rx-ae-tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.getAttribute("data-rx") === `aved-tab-${k}`))); void loadQuick(k); renderQuick();
    } }, label);
    const search = h("input", { type: "search", class: "rx-ae-search", placeholder: "Search your items", "aria-label": "Search your items", "data-rx": "aved-search", oninput: (e: Event) => { quickQ = (e.target as HTMLInputElement).value; renderQuick(); } });
    const filter = h("select", { class: "rx-ae-filter", "aria-label": "Filter by type", "data-rx": "aved-filter", style: { width: "auto" }, onchange: (e: Event) => { quickF = (e.target as HTMLSelectElement).value; renderQuick(); } },
      QUICK_FILTERS.map(([v, l]) => h("option", { value: v }, l)));
    quickGrid = h("div", { class: "rx-ae-tiles", role: "list", "data-rx": "aved-quick" });
    quickMore = h("button", { type: "button", class: "rx-ae-btn rx-ae-sm", hidden: true, "data-rx": "aved-more", onclick: () => void loadQuick("added", true) }, "Load more") as HTMLButtonElement;
    root.append(h("section", { class: "rx-ae-panel rx-ae-quick", "aria-label": "Recent items", style: { padding: "8px 12px 12px" } },
      h("div", { class: "rx-ae-tabs", role: "tablist" }, tabBtn("equipped", "Recently Equipped"), tabBtn("added", "Recently Added")),
      h("div", { class: "rx-ae-row" }, h("div", { class: "rx-ae-grow" }, search), filter), quickGrid, h("div", { class: "rx-ae-row", style: { marginTop: "6px" } }, quickMore)));
  }
  root.addEventListener("keydown", keys);
  return root;
}
function renderQuick() {
  if (!quickGrid) return;
  const q = quick[quickTab], worn = new Set(draft.map((a) => a.id));
  const list = filterQuick(q.items, quickQ, quickF);
  quickGrid.replaceChildren(...(q.state === "loading" && !q.items.length ? [h("div", { class: "rx-ae-hint" }, "Loading…")]
    : q.state === "error" ? [h("div", { class: "rx-ae-hint" }, "Could not load this list. Are you logged in?")]
    : !list.length ? [h("div", { class: "rx-ae-hint" }, q.items.length ? "No items match." : "Nothing here yet.")]
    : list.map((i) => h("button", { type: "button", role: "listitem", class: "rx-ae-tile", title: `${i.name} (${i.typeName})`, "data-rx": "aved-quick-item", "data-id": i.id, "data-worn": worn.has(i.id) ? "" : null,
      onclick: trusted(() => { const w = draft.find((a) => a.id === i.id); stage1(w ?? { id: i.id, name: i.name, assetType: { id: i.typeId, name: i.typeName } }); }) },
      img(i.id), h("span", { class: "rx-ae-name" }, i.name)))));
  if (quickMore) quickMore.hidden = !(quickTab === "added" && q.next);
}

// ── tab icons on Roblox's row ────────────────────────────────────────────────
function tabIcons() {
  const ul = document.querySelector("ul#horizontal-tabs") ?? document.querySelector(TAB_ROW);
  if (!ul) return;
  injectStyle("rx-aved-tabs-css", TAB_CSS + tabCss());
  const put = () => { for (const li of ul.querySelectorAll<HTMLElement>(":scope > li")) { if (li.classList.contains("rx-studio-tab")) continue; const k = tabIcon(li.textContent ?? ""); if (k && li.dataset.rxIco !== k) li.dataset.rxIco = k; } };
  put();
  new MutationObserver(put).observe(ul, { childList: true }); // the row only (direct children), never the page
}

// ── render all ───────────────────────────────────────────────────────────────
function renderAll() {
  if (!mounted) return;
  renderBar(); renderWearing(); renderCard(); renderQuick(); markCards(); schedule3d();
}

// ── mount / fallback ─────────────────────────────────────────────────────────
// Roblox's /my/avatar (live 2026-12-19): #avatar-react-container > div > .left-wrapper-placeholder > .left-wrapper > .section-content >
// .avatar-back > .avatar-thumbnail > #UserAvatar.thumbnail-holder, .section-sliders, .redraw-avatar; and .right-panel > ... > .right-wrapper >
// .tab-wrapper (ul#horizontal-tabs) + .tab-content (the item grid). The editor goes INSIDE those boxes and never replaces or restyles one:
// the 3D preview into .avatar-thumbnail (Roblox's picture hidden, same size), the toolbar + Currently Wearing right under .redraw-avatar,
// the accessory card + Recently Equipped / Added right above .tab-content. Any of them missing: no mount, Roblox's editor stays as it was.
type Hosts = { thumbBox: HTMLElement; holder: HTMLElement; redraw: HTMLElement; tabContent: HTMLElement; hide: HTMLElement[] };
function hosts(): Hosts | null {
  const lw = document.querySelector<HTMLElement>(".left-wrapper"), rw = document.querySelector<HTMLElement>(".right-wrapper");
  if (!lw || !rw || lw.contains(rw) || rw.contains(lw)) return null;
  const thumbBox = lw.querySelector<HTMLElement>(".avatar-thumbnail"), holder = thumbBox?.querySelector<HTMLElement>(".thumbnail-holder");
  const redraw = lw.querySelector<HTMLElement>(".redraw-avatar");
  const tabContent = [...rw.children].find((c): c is HTMLElement => c.classList.contains("tab-content")) ?? null;
  if (!thumbBox || !holder || !redraw || !tabContent || !rw.querySelector("ul#horizontal-tabs") || thumbBox.contains(redraw)) return null;
  // hide: Roblox's picture (everything in .avatar-thumbnail) and its 2D/3D toggle next to it in .avatar-back; nothing else
  const hide = [...thumbBox.children].filter((c): c is HTMLElement => c instanceof HTMLElement);
  const back = thumbBox.parentElement;
  if (back && back !== lw && !back.contains(redraw)) for (const c of back.children) if (c !== thumbBox && c instanceof HTMLElement && c.matches("button, .foundation-web-button")) hide.push(c);
  return { thumbBox, holder, redraw, tabContent, hide };
}
function unmount() {
  mounted = false;
  view?.remove(); left?.remove(); right?.remove(); viewer?.destroy(); viewer = null;
  for (const el of hidden) el.removeAttribute("data-rx-aved-hide");
  hidden.length = 0;
  document.querySelectorAll("li.item-card[data-rx-worn]").forEach((li) => li.removeAttribute("data-rx-worn"));
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Build the editor into Roblox's page. false (and Roblox's editor untouched) when the page or the avatar cannot be read. */
export async function mount(s: Settings): Promise<boolean> {
  if (mounted) return true;
  S = s;
  let H = hosts();
  for (let i = 0; !H && i < 30; i++) { await sleep(700); H = hosts(); }
  if (!H) return false;
  try {
    const [r, av] = await Promise.all([W.rules(), rbx<V2Avatar>(AVATAR_URL, { fresh: true, retry429: false })]);
    rules = r; raw = av;
    base = draft = lookFromAvatar(av).assets;
  } catch { return false; }
  try {
    injectStyle("rx-aved-css", CSS);
    left = buildLeft(); right = buildRight();
    // same box as Roblox's picture: its measured height (the width follows .avatar-thumbnail); no height yet -> the stage's own aspect ratio
    const ph = H.holder.getBoundingClientRect().height;
    if (ph >= 160) stage.style.height = `${Math.round(Math.min(ph, 560))}px`;
    H.thumbBox.append(view);
    H.redraw.after(left);
    H.tabContent.before(right);
    for (const el of H.hide) { el.setAttribute("data-rx-aved-hide", ""); hidden.push(el); }
    mounted = true;
    tabIcons();
    renderAll();
    schedule3d(true);
    if (S["aved.recent"] !== false) void loadQuick("equipped");
    // Off Sale badges: one catalog details read for what you wear (cached 5 min by api.ts)
    void getCatalogDetails(draft.map((a) => a.id)).then((d) => { for (const [id, it] of d) if (/off ?sale/i.test(it.priceStatus ?? "")) offSale.add(id); renderWearing(); }).catch(() => undefined);
    const content = document.getElementById("content") ?? document.body;
    content.addEventListener("click", (e) => {
      remark();
      const t = e.target as Element;
      if (!e.isTrusted || t.closest?.("#rx-aved-left,#rx-aved-right,#rx-aved-view,#rx-av,#rx-adv") || t.closest?.(TAB_ROW)) return;
      if (t.closest?.("li.item-card, button, input, select, [role=slider], [role=button], [role=menuitem]")) later();
    }, { passive: true });
    addEventListener("scroll", remark, { passive: true });
    addEventListener("beforeunload", (e) => { if (mounted && dirty()) { e.preventDefault(); e.returnValue = ""; } });
    document.addEventListener("fullscreenchange", () => bar["view-full"]?.setAttribute("aria-pressed", String(document.fullscreenElement === stage)));
    return true;
  } catch { unmount(); return false; }
}
export const isMounted = () => mounted;
