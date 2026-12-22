// Stand-ins for what Roblox and theme packs put on <body>. "hostile" is page CSS that must not reach the kit.
const RBX = {
  light: "--color-surface-0:#fff;--color-surface-100:#f7f7f8;--color-surface-200:#fff;--color-content-default:#494d5a;--color-content-emphasis:#202227;--color-content-muted:#6a6f81;--color-stroke-default:rgba(27,37,75,.12);--color-stroke-emphasis:rgba(27,37,75,.16);--color-state-hover:rgba(27,37,75,.08);--color-state-press:rgba(27,37,75,.12);--color-action-standard-background:rgba(27,37,75,.12);--color-action-sub-emphasis-background:#202227;--color-action-sub-emphasis-foreground:#f7f7f8",
  dark: "--color-surface-0:#121215;--color-surface-100:#191a1f;--color-surface-200:#202227;--color-content-default:#d5d7dd;--color-content-emphasis:#f7f7f8;--color-content-muted:#bcbec8;--color-stroke-default:rgba(208,217,251,.12);--color-stroke-emphasis:rgba(208,217,251,.16);--color-state-hover:rgba(208,217,251,.08);--color-state-press:rgba(208,217,251,.12);--color-action-standard-background:rgba(208,217,251,.12);--color-action-sub-emphasis-background:#f7f7f8;--color-action-sub-emphasis-foreground:#202227",
};
// a theme pack, as themePack.ts writes it: Roblox's names and ours, on body.rbx-body
const PACK = { "surface-0": "#121510", "surface-1": "#191d16", "surface-2": "#20251c", "surface-3": "#252b21", text: "#d3d8cc", "text-strong": "#f0f3ea", "text-muted": "#a9b19f", accent: "#9fd18b", "accent-on": "#10140d", line: "rgba(220,240,200,.12)", "line-strong": "rgba(220,240,200,.22)", hover: "rgba(220,240,200,.06)", press: "rgba(220,240,200,.10)", pos: "#7fd08a", warn: "#e5a823", neg: "#ff8a80", font: '"Trebuchet MS",Verdana,sans-serif', radius: "10px" };
export type Theme = "dark" | "light" | "forest";
export const THEMES: readonly Theme[] = ["dark", "light", "forest"];

export function wear(theme: Theme): void {
  document.body.className = `rbx-body ${theme === "light" ? "light-theme" : "dark-theme"}`;
  const pack = theme === "forest" ? `body.rbx-body{${Object.entries(PACK).map(([k, v]) => `--rx-${k}:${v}`).join(";")};--color-action-standard-background:rgba(220,240,200,.10);--color-surface-0:#121510}` : "";
  const css = `body.light-theme{${RBX.light}}body.dark-theme{${RBX.dark}}${pack}
@font-face{font-family:"Builder Sans";src:url("Inter.woff2") format("woff2");font-weight:100 900}
html{font-size:10px}body{margin:0;background:var(--color-surface-0);color:var(--color-content-default);font:400 16px/1.4 "Builder Sans",sans-serif}`;
  const old = document.getElementById("page-css"), st = old ?? document.createElement("style");
  st.id = "page-css"; st.textContent = css;
  if (!old) document.head.append(st);
}
export const HOSTILE = `*{letter-spacing:3px!important;text-transform:uppercase!important;font-family:cursive!important}button,input,a,h2,h3,p,span,div{border:3px dashed red!important;border-radius:0!important;margin:9px!important;opacity:.9}dialog{display:none!important}`;
