// List / Grid switch on a game's badge list (lazy module content/badgegrid-ui.js, pages/game.ts, games.badgeGrid). CSS only: works on
// Roblox's own rows and on the sorted list (gameextras.ts); no request. The choice is remembered in this browser; List is the default.
// Adapted from RoValra (GPL-3.0) src/content/features/games/badgeLayoutToggle.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor, watchList } from "../shared/dom";

const KEY = "rx.badgeLayout";
const G = ".game-badges-list.rx-bgrid";
const LISTS = `${G} ul.stack-list:not(.rx-sorted-list),${G}.rx-sorted ul.rx-sorted-list`;
const CSS = `
.rx-blayout{display:inline-flex;gap:4px;margin-left:8px;vertical-align:middle}
.rx-blayout button{font:600 12px var(--rx-font);color:inherit;background:var(--rx-surface-2);border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:4px 10px;cursor:pointer}
.rx-blayout button[aria-pressed=true]{background:var(--rx-primary);color:var(--rx-on-primary);border-color:var(--rx-brand)}
${LISTS}{display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:8px}
${G} .stack-row.badge-row{display:flex;flex-direction:column;align-items:center;text-align:center;margin:0;min-width:0}
${G} .badge-row .badge-image{margin:0 0 6px;float:none}
${G} .badge-row .badge-content{display:flex;flex-direction:column;align-items:center;width:100%;min-width:0;padding:0}
${G} .badge-row .badge-data-container{width:100%;padding:0;float:none}
${G} .badge-row .badge-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
${G} .badge-row .para-overflow{display:none}
${G} .badge-row .badge-stats-container{width:100%;float:none;margin:6px 0 0;padding:0;list-style:none}
${G} .badge-row .badge-stats-container li{display:flex;justify-content:space-between;width:100%;gap:6px;font-size:12px}
`;

async function main() {
  const s = await loadSettings();
  if (!s["games.badgeGrid"]) return;
  const box = await waitFor<HTMLElement>(".game-badges-list", 20000);
  if (!box) return;
  injectStyle("roxtra-badgegrid", CSS);
  let grid = false;
  try { grid = localStorage.getItem(KEY) === "grid"; } catch { /* storage blocked */ }
  const btns = ([["List", false], ["Grid", true]] as const).map(([label, v]) => h("button", { type: "button", "aria-pressed": "false", onclick: () => {
    grid = v;
    try { localStorage.setItem(KEY, v ? "grid" : "list"); } catch { /* storage blocked */ }
    apply();
  } }, label));
  const bar = h("span", { class: "rx-blayout", role: "group", "aria-label": "Badge layout" }, ...btns);
  const apply = () => {
    box.classList.toggle("rx-bgrid", grid);
    btns.forEach((b, i) => b.setAttribute("aria-pressed", String((i === 1) === grid)));
    const header = box.querySelector(".container-header");
    if (header && bar.parentElement !== header) header.append(bar);
  };
  apply();
  watchList(box, apply, 150); // Roblox draws the header and rows after the box
}
void main();
