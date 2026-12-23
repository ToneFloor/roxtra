// On a game's badge list: when you earned each badge, the ones you don't have dimmed, and "You have 12 of 40 badges". Unknown is never shown as "no".
import { h, type Feature, type Start } from "../../core";
import { date, dateTime } from "../../core/format";
import { viewer } from "../../core/net";
import { enter, mount } from "../../ui";
import { progress } from "../../ui/flow.shared";
import { awarded, BOX, onSorted, ownershipOf, sortedList } from "./badgedata.shared";
import { badgeIdFromHref, badgeProgress, isComplete } from "./logic/badges";
import { MUTED } from "./words";

const ROW = `${BOX} .badge-row`;
export const feature: Feature = { on: { all: ["games.badges", { any: ["games.badgeDate", "games.badgeOwnership"] }] }, pages: ["game"], when: { near: ROW } };

type Row = { id: number; /** Takes the date line away. */ undate?: () => void };

export const start: Start = async (ctx) => {
  const uid = viewer();
  if (uid === null) return;
  const mine = ownershipOf(uid), rows = new Map<HTMLElement, Row>();
  // half faded: clearly not yours, and still readable
  ctx.style(`.rx-badge-unowned{opacity:.5;transition:opacity .15s}.rx-badge-unowned:is(:hover,:focus-within){opacity:1}
.rx-badge-earned{margin:4px 0 0;font-size:12px;line-height:16px;color:${MUTED}}
.rx-badge-progress{display:flex;align-items:center;gap:12px;margin:0 0 12px;font-size:14px;line-height:20px;color:${MUTED}}.rx-badge-progress>div{flex:0 1 200px}`);

  function paint(el: HTMLElement, row: Row): void {
    const got = mine.known.get(row.id); // undefined: not known
    el.classList.toggle("rx-badge-unowned", got === null && ctx.get("games.badgeOwnership"));
    if (!got || !ctx.get("games.badgeDate")) { row.undate?.(); delete row.undate; return; }
    if (row.undate) return;
    const line = h("div", { class: "rx-badge-earned", title: dateTime(got) }, `You earned this: ${date(got)}`);
    row.undate = ctx.place(line, { at: () => el.querySelector(".badge-data-container"), where: "last" });
    void enter(line, { from: "fade" });
  }

  const say = h("p", { style: { margin: "0" } }), host = h("div"), line = h("div", { class: "rx-badge-progress" }, say, host), bar = progress({ label: "Badges you have", value: null });
  mount(host, { signal: ctx.signal }).box.append(bar.el);
  let out: (() => void) | undefined;
  function tell(): void {
    const sorted = sortedList(), ids = [...new Set(sorted?.ids ?? [...rows.values()].map((r) => r.id))];
    // any button of Roblox's in there may be "see more", in some language
    const whole = sorted?.whole ?? ![...document.querySelectorAll(`${BOX} button`)].some((b) => b.checkVisibility());
    const text = badgeProgress(mine.known, ids, isComplete(mine.known, ids, whole));
    if (!text) { out?.(); out = undefined; return; }
    const known = ids.filter((id) => mine.known.has(id));
    say.textContent = text;
    bar.set({ value: known.filter((id) => mine.known.get(id)).length / known.length });
    if (!out) { out = ctx.place(line, { at: `${BOX} > .container-header`, where: "after" }); void enter(line, { from: "fade" }); }
  }

  let due: Promise<void> | undefined, asks = false;
  /** Once for everything that changed in this moment: one request for all new rows. Only a new row or list asks, so a refused badge is not asked for again
   *  by an answer or a setting. */
  const update = (ask: boolean): Promise<void> => { asks ||= ask; return due ??= Promise.resolve().then(() => {
    const want = asks;
    due = undefined; asks = false;
    if (ctx.signal.aborted) return;
    for (const [el, row] of rows) paint(el, row);
    tell();
    if (want) return mine.want([...[...rows.values()].map((r) => r.id), ...(sortedList()?.ids ?? [])], (ids) => awarded(ctx, uid, ids));
  }); };
  /** A later request that fails leaves its badges unmarked. */
  const later = () => void update(true).catch(() => {}), redraw = () => void update(false);

  ctx.each<HTMLElement>(ROW, (el) => {
    const id = [...el.querySelectorAll<HTMLAnchorElement>('a[href*="/badges/"]')].map((a) => badgeIdFromHref(a.href)).find(Boolean);
    if (!id) return;
    const row: Row = { id };
    rows.set(el, row); later();
    return () => { rows.delete(el); row.undate?.(); el.classList.remove("rx-badge-unowned"); redraw(); };
  }, { attrs: ["href"] });
  ctx.each(`${BOX} button`, () => { redraw(); return redraw; }); // "see more" came or went
  ctx.undo(mine.onChange(redraw));
  onSorted(ctx, later);
  ctx.watch(["games.badgeDate", "games.badgeOwnership"], redraw);
  await update(true); // no answer to the first one: the core starts all of this again later
};
