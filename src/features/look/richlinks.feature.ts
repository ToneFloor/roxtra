// A pasted Roblox link shows the picture and name of what it leads to. The link stays Roblox's: its own text stays inside, only not visible.
import { h, type Feature, type Start } from "../../core";
import { thumb } from "../../core/lookups";
import { enter, mask, pageCss } from "../../ui";
import { nameOf, pasted } from "./richlink";

/** Roblox gives a link it makes of a pasted address this class alone. Its links in the header and to creators have more. */
const LINK = 'a[class="text-link"]';
/** Of those, the ones with "roblox.com/" in their address, but no private server invite: only they load this and are watched. Which of them get a name is up to pasted() and nameOf(); the rest (the forum, a badge) stay as they are. Short: the feature lists of six kinds of pages carry it. */
const NAMED = `${LINK}[href*="roblox.com/" i]:not([href*="privateServer" i])`;
export const feature: Feature = { on: "ui.richLinks", pages: ["profile", "communities", "game", "item", "bundle", "pass"], when: { near: NAMED } };

// As high as its line (that comes from the page), at 14 px text with a 16 px picture. The link itself has no height, or its empty line would push the text around it apart. The tint is the link's own colour, so it is right in both themes.
// :has(), not a mark on the link: when Roblox writes its text anew, our label is gone and the text shows by itself.
const CSS = `${LINK}:has(>.rx-rich){font-size:0!important;line-height:0!important;text-decoration:none!important}
.rx-rich{display:inline-flex;align-items:baseline;gap:.3em;box-sizing:border-box;max-width:100%;padding:0 .4em 0 .25em;border-radius:.4em;background:color-mix(in srgb,currentColor 12%,transparent);vertical-align:baseline;text-decoration:none}
${LINK}:is(:hover,:focus-visible)>.rx-rich{background:color-mix(in srgb,currentColor 22%,transparent)}
.rx-rich>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rx-rich>img{flex:none;align-self:center;width:1.14em;height:1.14em;border-radius:.25em;object-fit:cover}.rx-rich>img.rx-round{border-radius:50%}`;

export const start: Start = (ctx) => {
  pageCss(CSS);
  ctx.each<HTMLAnchorElement>(LINK, (a) => {
    if (!a.matches(NAMED)) return; // Roblox may give it another address: then we are called again
    let label: HTMLElement | null = null, seen: string | null = null, wait = () => {}, turn = 0; // turn: a newer text ends the lookup before it, also when the same words come back
    const words = () => [...a.childNodes].map((n) => (n === label ? "" : n.textContent)).join("");
    const look = () => {
      const now = words();
      if (now === seen && (!label || label.parentNode === a)) return; // our own change
      seen = now; wait(); label?.remove(); label = null;
      const target = pasted(now, a.href), mine = ++turn;
      // a lookup takes a moment, and over a minute when answers get lost: still this link, to the same place?
      const still = () => mine === turn && a.isConnected && words() === now;
      if (target) wait = ctx.near(a, () => ctx.again(async () => {
        if (!still()) return;
        const named = await nameOf(ctx, target);
        if (!named) return;
        ctx.frame(() => { const s = getComputedStyle(a); return { "font-size": s.fontSize, "line-height": s.lineHeight }; }, (style) => {
          if (!still()) return;
          const el = label = h("span", { class: "rx-rich", title: a.href, style }, h("span", null, named.name));
          if (named.part) mask(el, named.part);
          a.append(el);
          void enter(el, { from: "fade" });
          void thumb(ctx, named.picture, named.pictureId).then((src) => { if (src && el.isConnected) el.prepend(h("img", { src, alt: "", class: named.picture === "users/avatar-headshot" ? "rx-round" : null })); }, () => {});
        });
      }));
    };
    const texts = new MutationObserver(look);
    texts.observe(a, { childList: true, characterData: true, subtree: true });
    look();
    return () => { turn++; texts.disconnect(); wait(); label?.remove(); };
  }, { attrs: ["href"] });
};
