// Your own picture on the browser tab. Roblox's icon links stay where they are and only step aside, so switching off gives them back.
// Derived from RoValra (GPL-3.0) @4c2206d, https://github.com/NotValra/RoValra: customFavicon.js. Modified for ROXTRA.
import { h, type Feature, type Start } from "../../core";
import { cleanImageUrl } from "./pack/css";

export const feature: Feature = { on: "theme.favicon", pages: "*", when: "now" };

export const start: Start = (ctx) => {
  const link = h("link", { "data-rx-icon": true }), theirs = new Map<HTMLLinkElement, string>();
  let url: string | null = null;
  const put = () => {
    if (url) { link.rel = "icon"; link.href = url; if (!link.isConnected) document.head?.append(link); } else link.remove();
    for (const [l, rel] of theirs) l.rel = url ? "x-icon" : rel;
  };
  const draw = () => { url = cleanImageUrl(ctx.get("theme.favicon")); put(); };
  draw();
  ctx.each("head", put);
  ctx.each('link[rel~="icon" i]:not([data-rx-icon])', (el) => { const l = el as HTMLLinkElement; theirs.set(l, l.rel); put(); return () => { theirs.delete(l); }; });
  ctx.watch(["theme.favicon"], draw);
  ctx.undo(() => { url = null; put(); }); // the last one in is the first to run: before `each` forgets the links
};
