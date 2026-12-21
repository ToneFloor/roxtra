// "Show all avatar editor tabs": Roblox's tab row (nine tabs behind a sideways scroller) becomes one evenly spaced row that wraps only when it must.
// CSS before the first paint, and an open sub-menu is kept inside the tab block.
import type { Feature, Start } from "../../../core";

export const feature: Feature = { on: "avatar.wrap", pages: ["avatar"], when: "now" };

const S = ".avatar-tabs-scroller", UL = "ul#horizontal-tabs", HEAD = `${UL}>li>:is(a,button,.rbx-tab-heading)`, MENU = `:is(${UL},${S}) .dropdown-menu`;
const CSS = `
${S},${S} :is(.tab-wrapper,.right-wrapper){overflow:visible!important;height:auto!important;max-height:none!important}
${S} .right-wrapper{width:100%!important;max-width:100%!important;margin:0!important;transform:none!important}
${S} :is([class*=arrow],[class*=scroll-btn],[class*=scroller-btn],[class*=paddle],[class*=chevron]):not(${UL},${UL} *){display:none!important}
${UL}{display:flex!important;flex-wrap:wrap!important;gap:0!important;overflow:visible!important;width:100%!important;height:auto!important;transform:none!important;left:auto!important;margin-left:0!important;white-space:normal!important}
${UL}>li{flex:1 1 auto!important;width:auto!important;min-width:0!important;max-width:none!important;float:none!important;margin:0!important;white-space:nowrap}
${HEAD}{display:flex!important;align-items:center;justify-content:center;gap:4px;box-sizing:border-box;width:100%!important;padding-left:8px!important;padding-right:8px!important;text-align:center;border-radius:var(--rx-r2) var(--rx-r2) 0 0}
${HEAD}>*{flex:none;float:none!important;margin-left:0!important;margin-right:0!important}
${HEAD}>[class*=icon]:not([class*=notification],[class*=badge]){position:static!important;transform:none!important}
${HEAD}:hover{background-color:var(--rx-hover)}
${MENU}{box-sizing:border-box;width:max-content;max-width:calc(100vw - 24px);overflow-x:hidden!important;white-space:normal!important;flex-wrap:wrap!important;grid-auto-flow:row!important;grid-template-columns:repeat(auto-fill,minmax(150px,1fr))!important}
${MENU}>*{min-width:0;flex:1 1 150px}`;

export const start: Start = (ctx) => {
  ctx.style(CSS);
  const fit = () => {
    const box = document.querySelector(S) ?? document.querySelector(UL), open = [...document.querySelectorAll<HTMLElement>(MENU)];
    if (!box) return;
    for (const m of open) m.style.translate = "";
    ctx.frame(() => { const b = box.getBoundingClientRect(); return open.filter((m) => m.getClientRects().length).map((m) => {
      const r = m.getBoundingClientRect(), width = Math.min(r.width, b.width), left = Math.max(b.left, Math.min(r.left, b.right - width));
      return [m, b.width, left - r.left] as const;
    }); }, (list) => { for (const [m, max, dx] of list) { m.style.maxWidth = `${max}px`; if (dx) m.style.translate = `${dx}px 0`; } });
  };
  // Roblox draws the menu after the press
  ctx.on(document, "click", (e) => { if ((e.target as Element).closest?.(UL)) { requestAnimationFrame(fit); ctx.after(120, fit); } }, { capture: true, passive: true });
};
