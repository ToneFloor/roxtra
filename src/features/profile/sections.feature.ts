// Collections, Favorites, Store, Games and Badges as one block with tabs. Roblox's sections stay where React put them: CSS shows one of them, and our row lies over its heading.
import { h, type Feature, type Start } from "../../core";
import { CONTENT } from "./page.shared";

export const feature: Feature = { on: "profile.sectionTabs", pages: ["profile"], when: "now" };
const PARTS = ["profile-collections", "profile-favorite-experiences", "profile-store", "profile-experiences", "profile-carousel"], at = (part: string) => `${CONTENT}>.${part}`;
// The others keep their width while hidden: Roblox's carousels measure themselves right, so nothing is off when their tab is chosen.
const HIDE = "{flex:none;height:0;min-height:0;margin:0;padding:0;overflow:hidden;visibility:hidden}";
// Roblox gives a heading with a link 28 px and one without 24: made equal, so nothing moves by 4 px from tab to tab or when a late one comes.
const EVEN = `${PARTS.map((p) => `${at(p)} h2:not(a>h2)`).join()}{min-height:28px}`;
// order.feature.ts sorts the page. Without it (:where gives way to it) what stands behind our row stays behind the block.
const ORDER = `${CONTENT}{display:flex;flex-direction:column}:where(${CONTENT}>#rx-ptabs~*){order:6}${CONTENT}>#rx-ptabs{order:4}${PARTS.map((p) => `${at(p)}.${p}`).join()}{order:5;min-width:0}`;

export const start: Start = (ctx) => {
  const heads = new Map<string, HTMLElement>(), css = ctx.style(""), row = h("div", { id: "rx-ptabs" });
  ctx.style(EVEN);
  let on = "", due = false, broken = false, loading: Promise<void> | undefined, take: (() => void) | undefined, show: ((tabs: { value: string; label: string; href?: string }[], now: string) => void) | undefined;
  const plain = () => { for (const p of PARTS) for (const a of ["role", "aria-label"]) document.querySelector(at(p))?.removeAttribute(a); };
  const stacked = () => { css(""); plain(); take?.(); take = undefined; };
  const draw = (): void => {
    due = false;
    if (ctx.signal.aborted) return;
    // Roblox adds them in any order: the first tab wins until someone picks one
    const all = PARTS.filter((p) => heads.has(p)), now = all.includes(on) ? on : all[0]; // `on` stays when it is gone: Roblox may only be redrawing it
    if (!now || all.length < 2 || broken) return stacked();
    take ??= ctx.place(row, { at: () => document.querySelector(PARTS.map(at).join()), where: "before" });
    css(`${ORDER}${all.filter((p) => p !== now).map(at).join()}${HIDE}${show ? `${at(now)} :is(h2,a:has(>h2)){visibility:hidden}` : ""}`);
    loading ??= import("./sectionTabs").then((m) => { if (ctx.signal.aborted) return; show = m.sectionTabs(ctx, row, (p) => { on = p; draw(); }); draw(); }).catch(() => { broken = true; stacked(); ctx.after(20_000, () => { broken = false; loading = undefined; draw(); }); }); // without the row every section shows
    if (!show) return;
    const tabs = all.map((p) => ({ value: p, label: heads.get(p)!.textContent!.trim(), href: heads.get(p)!.closest("a")?.href }));
    for (const t of tabs) { const s = document.querySelector(at(t.value))!; s.setAttribute("role", "tabpanel"); s.setAttribute("aria-label", t.label); }
    show(tabs, now);
  };
  ctx.undo(plain);
  // first all that Roblox added in this frame, then draw, still before it is painted
  const later = () => { if (!due) { due = true; queueMicrotask(draw); } };
  for (const p of PARTS) ctx.each(`${at(p)} h2`, (head) => {
    if (heads.has(p)) return;
    heads.set(p, head); later();
    return () => { heads.delete(p); later(); };
  });
};
