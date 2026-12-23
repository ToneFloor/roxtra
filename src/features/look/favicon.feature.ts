// Your own picture on Roblox's browser tabs. Roblox's icon links stay in the page and only step aside.
import { h, type Feature, type Start } from "../../core";
import { cleanImageUrl } from "./pack/css";

export const feature: Feature = { on: "theme.favicon", pages: "*", when: "now" };

const ASIDE = "rx-icon-aside";

export const start: Start = (ctx) => {
  const theirs = new Map<Element, string>(); // Roblox's links, with the exact `rel` each one had
  let ours: { el: HTMLLinkElement; out: () => unknown } | null = null;
  const show = () => { for (const [link, rel] of theirs) link.setAttribute("rel", ours ? ASIDE : rel); };
  const draw = () => {
    const url = cleanImageUrl(ctx.get("theme.favicon"));
    if (url && ours) ours.el.href = url;
    else if (url) { const el = h("link", { rel: "icon", "data-rx-icon": "", href: url }); ours = { el, out: ctx.place(el as HTMLElement, { at: () => document.head, where: "last" }) }; }
    else if (ours) { ours.el.removeAttribute("rel"); void ours.out(); ours = null; }
    show();
  };
  ctx.each<HTMLLinkElement>(`link[rel~="icon" i]:not([data-rx-icon])`, (link) => { theirs.set(link, link.getAttribute("rel")!); if (ours) link.setAttribute("rel", ASIDE); return () => { theirs.delete(link); }; });
  // after `each`, so it runs before `each` forgets the links
  ctx.undo(() => { ours?.el.remove(); ours = null; show(); });
  draw();
  ctx.watch(["theme.favicon"], draw);
};
