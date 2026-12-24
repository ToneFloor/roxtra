// Home before you see it: the order of its sections, the event banner, the heading, the width and the shape of the friends row.
// All of it is CSS on tags we put on Roblox's sections in the frame it adds them. No element is moved, and no :has(): that froze a tab once.
import type { Feature, Start } from "../../../core";
import { afterLoad } from "../../../core/loaded";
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

export const start: Start = (ctx) => {
  let wrap: HTMLElement | null = null, saved: ReturnType<typeof homeFrom> | null = null, tagged = false;
  const order = ctx.style(""), page = ctx.style(""), row = ctx.style("");

  const orderText = () => homeCss(homePlan(saved, !!saved && ctx.get("home.order"), ctx.get("home.hideEvent")), BOX);
  const pageText = () => {
    const width = homeWidth(ctx.get("home.width"));
    return (ctx.get("home.hideTitle") ? "#HomeContainer>.section>h1,#HomeContainer>div>h1{display:none!important}" : "") + (width ? `body.rbx-body .content{max-width:${width}!important}` : "");
  };
  // Roblox gives the row a fixed height: our lines or a second row would lie over the next section
  const rowText = () => {
    const shape = ROWS[ctx.get("home.rows")], names = ctx.get("home.usernames"), status = ctx.get("home.status"), tall = metaHeight(names, status);
    // 4: Roblox's gap above our lines. Its own line of status (12 px and a gap of 2) stands where ours will, and pushes nothing
    return (shape ? `${ROW} ${LIST}{${shape};height:auto!important;max-height:none!important}` : "") + (shape || tall ? `${ROW}{height:auto}` : "") + (tall ? `${ROW} #friend-tile-button>div:not([data-rx-in]){padding-bottom:${tall + 4}px}` : "")
      + (status ? `${ROW} ${TILE}:not([data-rx-status]) ${LABELS}>div.content-muted{position:relative;top:${names ? 18 : 2}px;margin-bottom:-14px}` : "");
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
  // a section's name can come later than the section itself
  ctx.each(`${BOX}>*,${BOX} [data-testid="section-header-title-subtitle-container"],${BOX} [data-testid="hero-unit"],${BOX} h2,${BOX} h3`, tag);

  const reorder = () => { if (wrap?.isConnected) move(wrap, () => order(orderText())); else order(orderText()); };
  ctx.watch(["home.order", "home.hideEvent"], reorder);
  ctx.watch(["home.hideTitle", "home.width"], () => page(pageText()));
  ctx.watch(["home.rows", "home.usernames", "home.status"], () => {
    const list = document.querySelector<HTMLElement>(`${ROW} ${LIST}`);
    if (list) move(list, () => row(rowText())); else row(rowText());
  });
  ctx.undo(() => { for (const el of document.querySelectorAll("[data-rx-hs],[data-rx-ho]")) { el.removeAttribute("data-rx-hs"); el.removeAttribute("data-rx-ho"); } });
  // Can't read the saved layout: Roblox's own order stays, a guess would hide what the user chose. The editor itself animates its changes.
  watchLayout(ctx, (raw) => { saved = homeFrom(raw); order(orderText()); }).catch(() => {});
};
