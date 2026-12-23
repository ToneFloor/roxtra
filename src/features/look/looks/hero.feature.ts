// One big banner on Home: the first game of the Continue row (or of the first game row there is), with Play. Hidden when that row is hidden, and a
// section of Home like the others, so Customize Home moves or hides it.
// The idea: the "Looks" draft (PR #35).
import { h, type Feature, type Start } from "../../../core";
import { linkTarget } from "../../../core/links";
import { rows } from "../../../core/lookups";
import { read } from "../../../core/net";
import { button, enter, mount } from "../../../ui";
import { reorder, skeleton } from "../../../ui/flow.shared";
import { iPlay } from "../../../ui/icons";
import { join } from "../../servers/public";
import { nameOf } from "../richlink";

const WRAP = "[data-rx-ho]", LINK = 'a:is(.sdui-game-tile-primary,.game-card-link)[href*="/games/"]'; // WRAP: the tag home-friends puts on the box of Home's sections
export const feature: Feature = { on: { all: [{ id: "look.style", not: "off" }, "look.hero"] }, pages: ["home"], when: { appears: `${WRAP} ${LINK}` } };

// Words beside the picture, not on it: they read on every picture without a veil. The height is fixed, so nothing below moves twice
const CSS = `.hero{display:grid;grid-template-columns:minmax(260px,2fr) 3fr;height:clamp(240px,32vh,340px);border:1px solid var(--rx-line);border-radius:var(--rx-r3);overflow:hidden;background:var(--rx-surface-1)}
.say{display:flex;flex-direction:column;justify-content:center;gap:var(--rx-s3);padding:var(--rx-s6);min-width:0}.say h2{font:800 clamp(26px,2.8vw,42px)/1.1 var(--rx-font);letter-spacing:-.02em;text-wrap:balance;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.acts{display:flex;gap:var(--rx-s2);margin-top:var(--rx-s2)}.pic{background:var(--rx-surface-3);min-width:0}.pic img{display:block;width:100%;height:100%;object-fit:cover}
@media (max-width:900px){.hero{grid-template-columns:1fr;grid-template-rows:auto 1fr;height:420px}.say{padding:var(--rx-s4)}}`;
const picture = (v: unknown): string | null => {
  const url = (rows(v)[0]?.["thumbnails"] as { state?: unknown; imageUrl?: unknown }[] | undefined)?.find((t) => t.state === "Completed")?.imageUrl;
  return typeof url === "string" && /^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//.test(url) ? url : null;
};
/** The place in the row that `order` gives it (Continue sorts its tiles that way). */
const rank = (a: Element, row: Element): number => { for (let e: HTMLElement | null = a as HTMLElement; e && e !== row; e = e.parentElement) if (e.style.order) return Number(e.style.order); return 0; };

export const start: Start = (ctx) => {
  const host = h("div", { id: "rx-hero", style: "margin:4px 0 24px" }), { box } = mount(host, { signal: ctx.signal, css: CSS });
  let place = 0, row: Element | null = null, waiting = false;
  const seen = new ResizeObserver(() => soon()), sorted = new MutationObserver(() => soon()); // the row is hidden or shown; its tiles change places
  ctx.undo(() => { seen.disconnect(); sorted.disconnect(); });

  const draw = async (link: HTMLAnchorElement, title: string, mine: number): Promise<void> => {
    if (mine !== place) return;
    const target = linkTarget(link.href);
    if (!box.childElementCount) box.replaceChildren(h("section", { class: "hero" }, h("div", { class: "say" }, skeleton("text", { count: 3 })), h("div", { class: "pic" }))); // its full height at once: the name comes later
    const got = target?.kind === "game" ? await nameOf(ctx, target).catch((e: Error) => e) : null;
    if (mine !== place || ctx.signal.aborted) return;
    if (!got || got instanceof Error) { box.replaceChildren(); show(false); if (got) throw got; return; } // no name: no banner
    const say = h("div", { class: "say" }, h("h2", null, got.name), h("p", { class: "muted" }, title), h("div", { class: "acts" },
      button({ label: "Play", icon: iPlay, kind: "primary", onPress: (press) => void join({ kind: "public", placeId: mine }, { press, notice: { kind: "auto", title: got.name } }) }).el,
      button({ label: "Details", kind: "quiet", href: `/games/${mine}/` }).el)), pic = h("div", { class: "pic" });
    box.replaceChildren(h("section", { class: "hero", "aria-label": title }, say, pic));
    if (host.hidden) soon(); // the first answer was lost, so it stood aside
    void enter(say, { from: "fade" });
    void ctx.again(async () => {
      const src = await read(ctx, `https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=${got.pictureId}&countPerUniverse=1&defaults=true&size=768x432&format=Webp`, { parse: picture, maxAge: 600_000 });
      if (!src || !pic.isConnected) return;
      const img = h("img", { alt: "", src });
      await img.decode().then(() => { pic.append(img); return enter(img, { from: "fade" }); }, () => {});
    });
  };
  const show = (on: boolean) => { const wrap = host.parentElement; if (host.hidden === on && wrap) void reorder(wrap, () => { host.hidden = !on; }); };
  const update = () => {
    const wrap = document.querySelector(WRAP), next = wrap && (wrap.querySelector(':scope>[data-rx-hs="sort:continue"]') ?? [...wrap.children].find((c) => c.querySelector(LINK)));
    if (!next) return show(false);
    if (next !== row) { row = next; seen.disconnect(); sorted.disconnect(); seen.observe(next); sorted.observe(next, { subtree: true, attributes: true, attributeFilter: ["style"] }); }
    const link = [...next.querySelectorAll<HTMLAnchorElement>(LINK)].filter((a) => !a.closest("[data-rx-cont-off]")).sort((a, b) => rank(a, next) - rank(b, next))[0], id = linkTarget(link?.href ?? "")?.id ?? 0;
    if (!link || !id || getComputedStyle(next).display === "none") return show(false);
    if (id !== place) {
      place = id;
      const title = next.matches('[data-rx-hs="sort:continue"]') ? "Jump back in" : next.querySelector("h2,h3")?.textContent?.trim().slice(0, 60) || "For you";
      void ctx.again(() => draw(link, title, id));
    }
    if (!host.isConnected) void reorder(wrap as HTMLElement, () => { ctx.place(host, { at: WRAP, where: "first" }); });
    show(box.childElementCount > 0); // empty: this game has no name
  };
  const soon = () => { if (!waiting) { waiting = true; requestAnimationFrame(() => { waiting = false; if (!ctx.signal.aborted) update(); }); } };
  update();
  ctx.each(`${WRAP} ${LINK}`, () => { soon(); return soon; }, { attrs: ["href"] });
};
