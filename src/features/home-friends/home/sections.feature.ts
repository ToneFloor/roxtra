// Home before you see it: the order of its sections, the event banner, the heading, the width and the shape of the friends row.
// All of it is CSS on tags we put on Roblox's sections in the frame it adds them. No element is moved, and no :has(): that froze a tab once.
import type { Feature, Start } from "../../../core";
import { afterLoad } from "../../../core/loaded";
import { whoIs } from "../../../core/net";
import { homeCss, homeFrom, homePlan, sectionWrap, tagSections, watchLayout } from "../../look/public";
import { FRIENDS, LABELS, LIST, metaHeight, ROW, TILE } from "./dom";
import { homeWidth } from "./row-model";
import { move } from "./row-motion.shared";

// always: a layout the user saved counts even with both switches off
export const feature: Feature = { on: "always", pages: ["home"], when: "now" };

const BOX = "[data-rx-ho]", TALL = "rx.home.row";
const ROWS: Readonly<Record<string, string>> = {
  2: "display:grid!important;grid-auto-flow:column!important;grid-template-rows:repeat(2,auto)!important;grid-auto-columns:max-content!important;overflow-x:auto!important;row-gap:14px!important",
  wrap: "display:flex!important;flex-wrap:wrap!important;overflow:visible!important;transform:none!important;gap:14px 6px!important",
};
/** Roblox measures its row and draws one friend for every 110 px of it, never the others. So it gets a row for 200, cut off by the page, and the list in it stays as wide as the page. */
const ALL = `${ROW}{container-type:inline-size;overflow-x:clip}${ROW} .friends-carousel-container{width:22000px!important}${ROW} ${LIST}{flex:none!important;justify-content:flex-start!important;width:calc(100cqw - 24px)!important}`;
/** Your own order in one row: whole tiles, and the others a swipe away. */
const LINE = `${ROW} ${LIST}{width:round(down,100cqw - 24px,108px)!important;overflow-x:auto!important;overscroll-behavior-x:contain;scrollbar-width:none}${ROW} ${LIST}>*{flex:none!important}`;

export const start: Start = (ctx) => {
  let wrap: HTMLElement | null = null, saved: ReturnType<typeof homeFrom> | null = null, tagged = false;
  let titled: boolean | undefined; // somebody has a title of yours
  let pinned = false; // somebody is pinned: Roblox must draw them too, wherever they stand
  const order = ctx.style(""), page = ctx.style(""), row = ctx.style("");

  const orderText = () => homeCss(homePlan(saved, !!saved && ctx.get("home.order"), ctx.get("home.hideEvent")), BOX);
  const pageText = () => {
    const width = homeWidth(ctx.get("home.width"));
    return (ctx.get("home.hideTitle") ? "#HomeContainer>div>h1,#HomeContainer>div>.container-header:not([data-rx-hh]),#HomeContainer>div>.container-header>h1{display:none!important}" : "")
      + (width ? `body.rbx-body .content{max-width:${width}!important}` : "") + (width === "none" ? "#HomeContainer.expand-max-width{max-width:none}" : "");
  };
  // Roblox gives the row a fixed height: our lines or a second row would lie over the next section
  const rowText = () => {
    const shape = ROWS[ctx.get("home.rows")], names = ctx.get("home.usernames"), status = ctx.get("home.status"), tall = metaHeight(names, status);
    const title = titled && ctx.get("friends.categorize") && ctx.get("friends.titles") ? 20 : 0, keep = (tall && tall + 4) + title;
    // 4: Roblox's gap above our lines. 20: a title and its gap, kept free on a tile without one too. Roblox's own line of status (12 px and a gap of 2) stands where ours will, and pushes nothing
    const line = ctx.get("home.friendsOrder") || (pinned && ctx.get("home.pins"));
    return (shape || line || ctx.get("home.friendsArrows") ? ALL : "") + (line && !shape && !ctx.get("home.friendsArrows") ? LINE : "") + (shape ? `${ROW} ${LIST}{${shape};height:auto!important;max-height:none!important}` : "") + (shape || keep ? `${ROW}{height:auto}` : "") + (keep ? `${ROW} #friend-tile-button>div:not([data-rx-in]){padding-bottom:${keep}px}` : "")
      + (title ? `${ROW} .rx-home-meta{margin-bottom:${title}px}${ROW} .rx-hm-title~.rx-home-meta{margin-bottom:0}${ROW} #friend-tile-button>:not([data-rx-in])>.rx-hm-title{margin-bottom:-${title}px}` : "")
      + (status ? `${ROW} ${TILE}:not([data-rx-status]) ${LABELS}>div.content-muted{position:relative;top:${names ? 18 : 2}px;margin-bottom:-14px}${ROW} ${TILE}[data-rx-titled]:not([data-rx-status]) ${LABELS}>div.content-muted{top:${names ? 38 : 22}px}` : "");
  };
  const tag = () => {
    if (!wrap?.isConnected) wrap = sectionWrap(document.querySelector(FRIENDS));
    if (!wrap || tagged) return;
    tagged = true; queueMicrotask(() => { tagged = false; }); // once for everything Roblox added in this frame
    wrap.setAttribute("data-rx-ho", "");
    tagSections(wrap);
  };

  page(pageText()); row(rowText()); order(orderText());
  // our own box waits in its place before its code is here: name it, so it stands where the user put it
  ctx.each('[data-rx-slot="home-friends/greeting"]', (el) => { el.id = "rx-motd"; tag(); });
  // Roblox draws an empty friends row first and fills it a second later: everything below jumps down. So the empty one is as high as the full one was last time
  const room = ctx.style(""), keep = (el: HTMLElement) => { try { localStorage.setItem(TALL, String(el.querySelector(ROW) ? el.offsetHeight : 0)); } catch { /* blocked or full */ } };
  try { const tall = Number(localStorage.getItem(TALL)); if (tall > 0 && tall < 2000) room(`${FRIENDS}>.friends-carousel-0-friends{min-height:${tall}px}`); } catch { /* blocked: it jumps */ }
  ctx.each<HTMLElement>(FRIENDS, (el) => {
    tag();
    let rest = () => {};
    const size = new ResizeObserver(() => { rest(); if (el.querySelector(ROW)) rest = ctx.after(1000, () => keep(el)); }); // once it stands still: many leave Home within seconds
    size.observe(el);
    const end = afterLoad(ctx, 10_000, () => { room(""); keep(el); });
    return () => { size.disconnect(); rest(); end(); };
  });
  // a title moves our status 20 px down, and Roblox's line above it can't know that by CSS alone
  ctx.each(`${ROW} .rx-hm-title`, (el) => { const tile = el.closest(TILE); tile?.setAttribute("data-rx-titled", ""); return () => tile?.removeAttribute("data-rx-titled"); });
  // a section's name can come later than the section itself
  ctx.each(`${BOX}>*,${BOX} [data-testid="section-header-title-subtitle-container"],${BOX} [data-testid="hero-unit"],${BOX} h2,${BOX} h3`, tag);

  const reorder = () => { if (wrap?.isConnected) move(wrap, () => order(orderText())); else order(orderText()); };
  ctx.watch(["home.order", "home.hideEvent"], reorder);
  ctx.watch(["home.hideTitle", "home.width"], () => page(pageText()));
  const reshape = () => {
    const list = document.querySelector<HTMLElement>(`${ROW} ${LIST}`);
    if (list) move(list, () => row(rowText())); else row(rowText());
  };
  ctx.watch(["home.rows", "home.usernames", "home.status", "home.friendsArrows", "home.friendsOrder", "home.pins", "friends.categorize", "friends.titles"], reshape);
  void (async () => {
    await ctx.find('meta[name="user-data"]'); // says who you are, long before Roblox draws the row
    const me = await whoIs(ctx), { onSaved, readCats, readPins } = await import("../data/saved.shared");
    if (!me || ctx.signal.aborted) return;
    const any = (cats: { titles?: object }) => !!cats.titles; // never an empty list
    let heard = false;
    onSaved(ctx, me, { cats(cats) { if (titled !== any(cats)) { titled = any(cats); reshape(); } }, pins(pins) { heard = true; if (pinned !== !!pins.length) { pinned = !!pins.length; reshape(); } } });
    const [now, pins] = await Promise.all([readCats(me).then(any), readPins(me)]);
    if (ctx.signal.aborted) return;
    titled ??= now; if (!heard) pinned = !!pins.length; // heard meanwhile: that is newer
    row(rowText());
  })().catch(() => {}); // can't be read: no title is drawn either
  ctx.undo(() => { for (const el of document.querySelectorAll("[data-rx-hs],[data-rx-ho]")) { el.removeAttribute("data-rx-hs"); el.removeAttribute("data-rx-ho"); } });
  // Can't read the saved layout: Roblox's own order stays, a guess would hide what the user chose. The editor itself animates its changes.
  watchLayout(ctx, (raw) => { saved = homeFrom(raw); order(orderText()); }).catch(() => {});
};
