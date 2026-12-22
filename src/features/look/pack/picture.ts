// A small Roblox page in a pack's colours: the preview of a theme, and what the creator edits. Drawn once; a new colour only changes a variable,
// so it follows a colour picker without lag. The pack's own CSS and pictures never run here.
import { h } from "../../../core";
import { use } from "../../../ui";
import { colorOf, PARTS, type Shade } from "./model";
import { COLOR_TOKENS, wornPalette, type ThemePack } from "./pack.shared";

const CSS = `
.pk-pic{display:grid;grid-template:36px auto/92px minmax(0,1fr);overflow:hidden;border-radius:var(--rx-r2);box-shadow:0 0 0 1px var(--rx-line);font-size:12px;line-height:16px;user-select:none;background:var(--c-background);color:var(--c-textStrong);font-family:var(--c-font,inherit)}
.pk-pic :is(b,strong){color:inherit;font-weight:700}
.pk-top{grid-column:1/3;display:flex;align-items:center;gap:14px;padding:0 12px;font-weight:700;background:var(--c-topBar);color:var(--c-topBarText)}
.pk-top>:last-child{margin-left:auto;width:38%;padding:3px 10px;border:1px solid var(--c-inputBorder);border-radius:var(--c-r);background:var(--c-input);color:var(--c-inputText);font-weight:400}
.pk-side{display:grid;gap:10px;align-content:start;padding:12px 10px;background:var(--c-sidebar);color:var(--c-sidebarText)}
.pk-side>span{display:flex;align-items:center;gap:6px}.pk-side i{width:12px;height:12px;border-radius:3px;background:var(--c-iconColor,currentColor)}
.pk-main{display:grid;gap:10px;align-content:start;padding:12px;min-width:0}
.pk-panel{display:grid;gap:2px;padding:10px;border:1px solid var(--c-border);border-radius:var(--c-r);background:var(--c-surface);justify-items:start}
.pk-panel>b{font:700 15px/20px var(--c-head,inherit)}
.pk-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.pk-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.pk-card{display:grid;gap:2px;padding:4px;overflow:hidden;border-radius:var(--c-r);background:var(--c-card)}
.pk-card>i{aspect-ratio:16/10;border-radius:inherit;background:color-mix(in srgb,currentColor 14%,transparent)}
.pk-card>span{white-space:nowrap}
.pk-btn{padding:4px 14px;border-radius:var(--c-r);font-weight:600;background:var(--c-accent);color:var(--c-accentText)}.pk-btn.pk-b2{border-radius:var(--c-rs);background:var(--c-button);color:var(--c-buttonText)}
.pk-low{display:flex;gap:10px;align-items:start}
.pk-menu,.pk-modal{display:grid;gap:4px;padding:8px 10px;border-radius:var(--c-r);background:var(--c-surfaceRaised);box-shadow:0 0 0 1px var(--c-border),0 2px 8px rgba(0,0,0,.18)}.pk-modal{flex:1;background:var(--c-modal)}
.pk-t{color:var(--c-text)}.pk-m{color:var(--c-textMuted)}
@container (max-width:380px){.pk-pic{grid-template-columns:60px minmax(0,1fr)}.pk-side{padding:12px 6px}.pk-side i,.pk-top>:nth-child(n+2):nth-child(-n+3){display:none}.pk-cards{grid-template-columns:1fr 1fr}.pk-cards>:last-child{display:none}}`;

const at = (part: string, cls: string, ...kids: (Node | string)[]) => h("div", { class: cls, "data-part": part }, ...kids);
const text = (part: string, cls: string, words: string) => h("span", { class: cls, "data-part": part }, words);

export interface Picture { readonly el: HTMLElement; set(pack: ThemePack, shade: Shade): void }
/** `[data-part]` names the parts of model.ts. */
export function picture(pack: ThemePack, shade: Shade): Picture {
  use(CSS);
  const el = h("div", { class: "pk-pic", "data-part": "page" },
    at("topBar", "pk-top", h("span", null, "Charts"), h("span", null, "Marketplace"), h("span", null, "Create"), text("input", "", "Search")),
    at("sidebar", "pk-side", ...["Home", "Profile", "Friends", "Avatar"].map((x) => h("span", null, h("i", { "data-part": "icon" }), x))),
    h("div", { class: "pk-main" },
      at("panel", "pk-panel", h("b", { "data-part": "heading" }, "Continue"), text("body", "pk-t", "Text on a panel."),
        h("div", { class: "pk-row" }, text("muted", "pk-m", "2 days ago"), h("span", { "data-part": "link", style: { color: "var(--c-link)" } }, "See all"))),
      h("div", { class: "pk-cards" }, ...["Obby", "Tycoon", "Racing"].map((g) => at("card", "pk-card", h("i"), h("b", null, g), h("span", { class: "pk-m" }, "92% liked")))),
      h("div", { class: "pk-row" }, text("primary", "pk-btn", "Play"), text("button", "pk-btn pk-b2", "Follow"),
        at("status", "pk-row", ...(["success", "warning", "danger"] as const).map((k, i) => h("b", { style: { color: `var(--c-${k})` } }, ["Online", "Pending", "Error"][i]!)))),
      h("div", { class: "pk-low" }, at("menu", "pk-menu", h("span", null, "Settings"), h("span", { class: "pk-m" }, "Log out")),
        at("modal", "pk-modal", h("b", null, "Leave?"), h("span", { class: "pk-t" }, "Your progress is saved.")))));
  const set = (p: ThemePack, s: Shade) => {
    const mine = p.mode === "both" && s === "dark" ? p.darkColors ?? {} : p.colors, worn = wornPalette(mine, s), css = el.style;
    for (const k of Object.keys(COLOR_TOKENS)) { const v = worn[k] ?? colorOf(p, s, k); if (v) css.setProperty(`--c-${k}`, v); else css.removeProperty(`--c-${k}`); }
    css.setProperty("--c-r", `${p.sizes.radius ?? 8}px`);
    css.setProperty("--c-rs", `${p.sizes.radiusSmall ?? 4}px`);
    for (const [name, font] of [["--c-font", p.fonts.body], ["--c-head", p.fonts.heading]] as const) if (font) css.setProperty(name, font); else css.removeProperty(name);
  };
  set(pack, shade);
  return { el, set };
}
export const partName = (part: string | null | undefined): string => (part && PARTS[part]?.label) || "";
