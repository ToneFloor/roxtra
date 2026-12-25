// A clean pack becomes one CSS text. Pages only ever insert that text, so nothing of this is loaded with them.
import { checkCss, cleanImageUrl, scopePackCss } from "./css";
import { BODY } from "../shapes";
import { lightness } from "../../../ui/color";
import { cleanColor, parseColor } from "./colors";
import { wornPalette, type Fit, type Palette, type ThemePack } from "./format";
import { STAMP, type StoredCss } from "./stored";
import { COLOR_TOKENS, has, ICON_SLOTS, IMAGE_SLOTS } from "./tokens";

const FIT: Readonly<Record<Fit, string>> = { cover: "background-size:cover;background-repeat:no-repeat", contain: "background-size:contain;background-repeat:no-repeat", tile: "background-size:auto;background-repeat:repeat", stretch: "background-size:100% 100%;background-repeat:no-repeat" };
const ICON = /^data:image\/svg\+xml;base64,[A-Za-z0-9+/]+={0,2}$/;
/** Looked at again on the way into the page: what is stored may be older than a rule, or not from us at all. */
const safeUrl = (url: unknown, icon = false): string | null => icon && typeof url === "string" && ICON.test(url) ? url : cleanImageUrl(url);

function colours(given: Palette, mode: "light" | "dark", at: string): string {
  const pal = wornPalette(Object.fromEntries(Object.entries(given ?? {}).filter(([k, v]) => has(COLOR_TOKENS, k) && cleanColor(v))), mode), vars: string[] = [], rules: string[] = [];
  for (const [k, v] of Object.entries(pal)) {
    const t = COLOR_TOKENS[k]!;
    vars.push(...t.vars.map((n) => `${n}:${v}`));
    rules.push(...(t.rules ?? []).map(([sel, css]) => `${sel.replaceAll("&", at)}{${css.replaceAll("$", v)}}`));
  }
  // Roblox's logo is a picture: light in dark mode, dark in light mode. A bar the other way round gets the other one
  if (pal.topBarText && lightness(parseColor(pal.topBarText)!) > 0.3 === (mode === "light")) rules.push(`${IMAGE_SLOTS["logo"]!.sel.replaceAll("&", at)}{filter:brightness(0)${mode === "light" ? " invert(1)" : ""}}`);
  if (pal.scrollbar || pal.scrollbarTrack) rules.push(`html:has(>${at}){scrollbar-color:${pal.scrollbar ?? "auto"} ${pal.scrollbarTrack ?? "transparent"}}`);
  return (vars.length ? `${at},${at} :is(.light-theme,.dark-theme){${vars.join(";")}}\n` : "") + rules.join("\n");
}

/** `allowCss`: with the pack's own CSS, because the user said so. */
export function compilePack(pack: ThemePack, allowCss = false): string {
  const out = [`/* ROXTRA theme pack: ${pack.name.replace(/[^\w .,'-]/g, "")}${STAMP}`], { sizes: s, fonts, mode } = pack;
  if (mode === "both") out.push(colours(pack.colors, "light", `${BODY}.light-theme`), colours(pack.darkColors ?? {}, "dark", `${BODY}.dark-theme`));
  else out.push(`${BODY}{color-scheme:${mode}}`, colours(pack.colors, mode, BODY));
  if (s.radius != null) out.push(`${BODY}{--rxt-radius:${s.radius}px;--rx-radius:${s.radius}px;--rx-r2:${s.radius}px;--radius-medium:${s.radius}px;--radius-large:${s.radius}px}
${BODY} :is([class*="btn-primary-"],[class*="btn-secondary-"],[class*="btn-control-"],[class*="btn-cta-"],[class*="btn-growth-"],.game-card-thumb-container,.featured-game-icon-container,.card,.rbx-tab,.input-field,.form-control,textarea,.modal-content,.dropdown-menu,.popover){border-radius:${s.radius}px!important}`);
  if (s.radiusSmall != null) out.push(`${BODY}{--radius-small:${s.radiusSmall}px;--radius-xsmall:${s.radiusSmall}px;--rx-r1:${s.radiusSmall}px}`);
  if (s.pageWidth != null) out.push(`${BODY} .content,${BODY} .container-main>.content{max-width:${s.pageWidth}px!important}`);
  if (fonts.body) out.push(`${BODY}{--rx-font:${fonts.body}}\n${BODY},${BODY} *:not(i):not([class*="icon"]){font-family:${fonts.body}!important}`);
  if (fonts.heading) out.push(`${BODY} :is(h1,h2,h3,h4,h5,[class*="font-header"],[class*="text-title"],[class*="text-heading"],[class*="text-display"]){font-family:${fonts.heading}!important}`);
  for (const [k, v] of Object.entries(pack.images)) {
    const url = has(IMAGE_SLOTS, k) ? safeUrl(v.url) : null;
    if (!url) continue;
    const { sel, kind } = IMAGE_SLOTS[k]!, at = sel.replaceAll("&", BODY), look = `${FIT[v.fit ?? "cover"]};background-position:${v.position ?? "center"}`;
    if (kind === "banner") out.push(`${at}{content:"";display:block;height:${v.height ?? 180}px;margin:0 0 16px;border-radius:var(--rxt-radius,12px);background-image:url("${url}");${look}}`);
    else if (kind === "replace") out.push(`${at}{background-image:url("${url}")!important;background-size:${k === "logo" ? "contain" : "auto 100%"}!important;background-position:center!important;background-repeat:no-repeat!important;-webkit-mask:none!important;mask:none!important;filter:none!important}`);
    else {
      const veil = `color-mix(in srgb,var(--color-surface-0) ${Math.round((v.dim ?? 0) * 100)}%,transparent)`;
      out.push(`${at}{background-image:${v.dim ? `linear-gradient(${veil},${veil}),` : ""}url("${url}")!important;${look}${k === "pageBackground" ? ";background-attachment:fixed" : ""}}`);
    }
  }
  for (const [k, v] of Object.entries(pack.icons)) {
    const url = has(ICON_SLOTS, k) ? safeUrl(v.url, true) : null;
    if (!url) continue;
    const at = ICON_SLOTS[k]!.sel.split(",").map((x) => `${BODY} ${x}`).join(","), pic = `url("${url}") center/contain no-repeat`;
    out.push(v.mono ? `${at}{background:var(--rxt-icon,currentColor)!important;-webkit-mask:${pic}!important;mask:${pic}!important}` : `${at}{background:${pic}!important;-webkit-mask:none!important;mask:none!important}`);
  }
  if (allowCss && pack.css && !checkCss(pack.css).length) out.push(scopePackCss(pack.css));
  return out.filter(Boolean).join("\n");
}

export const storedCss = (pack: ThemePack, allowCss: boolean): StoredCss => ({ css: compilePack(pack, allowCss), mode: pack.mode === "both" ? "" : pack.mode, name: pack.name });
