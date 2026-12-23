// Roblox in its Kids or Select look, and your own words beside the logo. Only you see it: the account does not change.
import { h, type Feature, type Start } from "../../../core";
import { AGE_CLASSES, ageBadge, ageClass } from "./facts";

export const feature: Feature = { on: { any: ["bar.ageTheme", "bar.ageBadge"] }, pages: "*", when: "now" };

const PLACE = "#age-badge-container";
// Roblox's own label stays in the page, also when it is a bare text. 12 px in a pill of 20: one quiet line in the 40 px bar
const CSS = `${PLACE}{font-size:0!important}${PLACE}>:not(.rx-agebadge){display:none!important}
.rx-agebadge{display:inline-block;max-width:220px;margin-left:6px;padding:0 8px;overflow:hidden;border-radius:var(--rx-pill);background:var(--rx-surface-3);color:var(--rx-text-strong);font:600 12px/20px var(--rx-font);text-overflow:ellipsis;white-space:nowrap;vertical-align:middle}`;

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
    css(mode === "hide" ? `${PLACE}{display:none!important}` : words ? CSS : "");
    if (!words) { void label?.out(); label = null; return; }
    if (!label) { const el = h("span", { class: "rx-agebadge" }); label = { el, out: ctx.place(el, { at: PLACE, where: "last" }) }; }
    label.el.textContent = words;
  };
  say();
  ctx.watch(["bar.ageTheme", "bar.ageBadge", "bar.ageBadgeText"], () => { wear(); say(); });
};
