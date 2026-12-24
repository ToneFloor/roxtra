// Roblox in its Kids or Select look, and your own words beside the logo. Only you see it: the account does not change.
import { h, type Feature, type Start } from "../../../core";
import { AGE_CLASSES, ageBadge, ageClass } from "./facts";

export const feature: Feature = { on: { any: ["bar.ageTheme", "bar.ageBadge"] }, pages: "*", when: "now" };

const PLACE = "#age-badge-container", BAR = `#header .container-fluid:has(${PLACE}>.rx-agebadge)`;
// Roblox's own label stays in the page, also when it is a bare text. 12 px in a pill of 20: one quiet line in the 40 px bar. It can be the first of ours on the page: the kit's
// colours may come later. Roblox's columns float, and in a narrow window the right part stands at a fixed place: ours would lie on both. So with ours they are one row that makes
// room, first the label, then the search field (up to 600 px the right part has only icons, which can't). In a narrow window the links are a second line, 40 px down
const CSS = `${PLACE}{font-size:0!important}${PLACE}>:not(.rx-agebadge){display:none!important}
.rx-agebadge{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:1;max-width:220px;margin-left:6px;padding:0 8px;overflow:hidden;border-radius:var(--rx-pill,99px);background:var(--rx-surface-3,#8883);color:var(--rx-text-strong);font-size:12px;font-weight:600;line-height:20px;word-break:break-all}
${BAR}{display:flex}${BAR} .rbx-navbar-header{flex-shrink:3;width:auto;max-width:none}${BAR} #right-navigation-header{position:static;flex:1 0 auto}
@media (min-width:601px){${BAR} #right-navigation-header{flex-shrink:1;min-width:0}}@media (max-width:991px){${BAR}{padding-bottom:44px}${BAR} .rbx-navbar{position:absolute;top:40px}}`;
// Up to 8 characters stay whole where a bar full of our buttons still has room for them: just above 768, 992 and 1200 px, where more comes into Roblox's bar, it has none
const WHOLE = "@media (800px<=width<992px),(1080px<=width<1200px),(width>=1250px){.rx-agebadge{white-space:nowrap}}";

export const start: Start = (ctx) => {
  // ── the look: a class on the body ──
  let body: Element | null = null, ours = "", theirs: string[] = [];
  const wear = () => {
    if (!body) return;
    const now = AGE_CLASSES.filter((c) => body!.classList.contains(c)), want = ageClass(ctx.get("bar.ageTheme"));
    if (want ? want === ours && now.length === 1 && now[0] === want : !ours) return;
    const roblox = now.filter((c) => c !== ours);
    if (!ours || roblox.length) theirs = roblox; // Roblox may set another one later
    body.classList.remove(...AGE_CLASSES);
    body.classList.add(...(want ? [want] : theirs));
    ours = want;
  };
  ctx.each("body", (el) => {
    body = el; wear();
    const o = new MutationObserver(wear);
    o.observe(el, { attributes: true, attributeFilter: ["class"] });
    return () => o.disconnect();
  });
  ctx.undo(() => { if (body && ours) { body.classList.remove(ours); body.classList.add(...theirs); } });

  // ── the words beside the logo ──
  const css = ctx.style("");
  let label: { el: HTMLElement; out: () => unknown } | null = null;
  const say = () => {
    const mode = ctx.get("bar.ageBadge"), words = mode === "hide" ? "" : ageBadge(mode, ctx.get("bar.ageBadgeText"), ctx.get("bar.ageTheme"));
    css(mode === "hide" ? `${PLACE}{display:none!important}` : words ? CSS + (words.length < 9 ? WHOLE : "") : "");
    if (!words) { void label?.out(); label = null; return; }
    if (!label) { const el = h("span", { class: "rx-agebadge" }); label = { el, out: ctx.place(el, { at: PLACE, where: "last" }) }; }
    label.el.textContent = words;
  };
  say();
  ctx.watch(["bar.ageTheme", "bar.ageBadge", "bar.ageBadgeText"], () => { wear(); say(); });
};
