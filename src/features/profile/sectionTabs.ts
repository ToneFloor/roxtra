// The row of sections.feature.ts: the kit's tabs, and at the right Roblox's own "see all" link of the chosen section.
import type { Ctx } from "../../core";
import { button, enter, h, mount } from "../../ui";
import { tabs } from "../../ui/flow.shared";
import { CONTENT } from "./page.shared";

export interface Section { value: string; label: string; href?: string }
// No height of its own: it lies where the heading was, so nothing below moves when it comes. A press goes through it to what stands in the heading's line
// (Game completion beside Badges): there the tabs end before it, and scroll in a narrow window. The kit's panel stays empty, the panels are Roblox's sections.
const CSS = `:host{display:block;position:relative;z-index:1;height:0}.rx{pointer-events:none}[role=tab],.end>*{pointer-events:auto}.r{display:flex;align-items:center;gap:16px;height:36px;margin-top:-4px;box-shadow:inset 0 -1px var(--rx-line)}.t{flex:1;min-width:0}.k-tb{margin:0;box-shadow:none}.k-tb>button{height:36px}.k-tp{display:none}.end{margin-inline-end:-10px}.t.badges{margin-inline-end:126px}`;

export function sectionTabs(ctx: Ctx, host: HTMLElement, choose: (value: string) => void): (all: Section[], now: string) => void {
  const root = mount(host, { signal: ctx.signal, css: CSS }), left = h("div", { class: "t" }), end = h("div", { class: "end" }); // its text ends where the tiles do
  root.box.append(h("div", { class: "r" }, left, end));
  let was = "", at = "";
  return (all, now) => {
    const names = JSON.stringify(all.map((t) => [t.value, t.label]));
    at = now;
    if (names !== was) {
      was = names;
      const focused = left.contains((left.getRootNode() as ShadowRoot).activeElement);
      const bar = tabs({ label: all.map((t) => t.label).join(", "), value: now, tabs: all, panel: (v) => {
        if (v !== at) { choose(v); void enter(document.querySelector<HTMLElement>(`${CONTENT}>.${v}`)!); }
        return null;
      } });
      left.replaceChildren(bar.el);
      for (const t of bar.el.querySelectorAll<HTMLElement>("[role=tab]")) { t.removeAttribute("aria-controls"); if (focused && t.ariaSelected === "true") t.focus({ preventScroll: true }); }
    }
    if (left.classList.toggle("badges", now === "profile-carousel")) { const strip = left.querySelector(".k-tb")!; strip.scrollLeft = strip.scrollWidth; } // the last tab stays in view
    const t = all.find((x) => x.value === now), link = t?.href ? button({ label: "See all", kind: "quiet", size: "s", href: t.href }).el : null;
    link?.setAttribute("aria-label", `See all: ${t!.label}`);
    end.replaceChildren(...(link ? [link] : []));
  };
}
