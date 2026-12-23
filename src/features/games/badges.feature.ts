// The date you earned each badge, dimming for the ones you miss, and "You have 12 of 40 badges".
// Adapted from RoValra (GPL-3.0) content/features/games/badgeEarnedDate.js and badgeOwnership.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type Start } from "../../core";
import { enter, mount } from "../../ui";
import { progress } from "../../ui/flow.shared";
import { viewer } from "../../core/net";
import { awarded, BOX, onSorted, ownershipOf, sortedList } from "./badgedata.shared";
import { badgeIdFromHref, badgeProgress, isComplete } from "./logic/badges";
import { date, dateTime } from "../../core/format";

export const feature: Feature = { on: { all: ["games.badges", { any: ["games.badgeDate", "games.badgeOwnership"] }] }, pages: ["game"], when: { near: `${BOX} .badge-row` } };
const ROW = `${BOX} .badge-row`;

export const start: Start = async (ctx) => {
  const uid = viewer();
  if (uid === null) return;
  const { known, want, onChange } = ownershipOf(uid), rows = new Map<HTMLElement, number>();
  ctx.style(`${BOX} .rx-badge-unowned :is(.badge-image,.badge-data-container){opacity:.45}${BOX} .rx-badge-unowned :is(.badge-image,.badge-data-container):hover{opacity:.9}
.rx-badge-earned{margin-top:4px;font-size:12px;line-height:16px;color:var(--rx-text-muted)}.rx-badge-earned b{font-weight:600;color:var(--rx-text)}.rx-badge-progress{display:block;max-width:320px;margin:0 0 12px}`);

  const host = h("div", { class: "rx-badge-progress", role: "status" }), words = h("span");
  let bar: ReturnType<typeof progress> | null = null, out: (() => Promise<void>) | null = null;
  const line = () => {
    const sorted = sortedList(), box = document.querySelector(BOX), ids = sorted?.ids ?? [...rows].filter(([el]) => el.isConnected).map(([, id]) => id);
    // any button of Roblox's in the list may be "show more", in whatever language: then these are not all
    const whole = sorted ? sorted.whole : !!box && ![...box.querySelectorAll<HTMLElement>("button")].some((b) => b.offsetParent !== null);
    const text = badgeProgress(known, ids, isComplete(known, ids, whole)), all = ids.filter((id) => known.has(id));
    if (!text) { void out?.(); out = null; return; }
    words.textContent = text;
    const value = all.filter((id) => known.get(id) !== null).length / all.length;
    if (!bar) {
      bar = progress({ label: "Badges you have", value });
      mount(host, { signal: ctx.signal, css: "p{margin:0 0 4px}" }).box.append(h("p", { class: "muted" }, h("slot")), bar.el);
      host.append(words);
    } else bar.set({ value });
    out ??= ctx.place(host, { at: () => box?.querySelector(":scope > .container-header") ?? null, where: "after" });
  };
  const mark = (row: HTMLElement, id: number) => {
    const got = known.get(id);
    row.classList.toggle("rx-badge-unowned", got === null && ctx.get("games.badgeOwnership"));
    const old = row.querySelector(".rx-badge-earned");
    if (!got || !ctx.get("games.badgeDate")) { old?.remove(); return; }
    if (old) return;
    const el = h("div", { class: "rx-badge-earned", title: dateTime(got) }, "You earned this: ", h("b", null, date(got)));
    row.querySelector(".badge-data-container")?.append(el);
    void enter(el, { from: "fade" });
  };
  const draw = () => { for (const [row, id] of rows) mark(row, id); line(); };

  const look = () => want([...rows.values(), ...(sortedList()?.ids ?? [])], (ids) => awarded(ctx, uid, ids));
  let due = false;
  const ask = () => {
    if (due) return;
    due = true;
    ctx.after(0, () => { due = false; look().catch(() => {}); draw(); }); // one request for all rows of this moment
  };
  ctx.each<HTMLElement>(ROW, (row) => {
    const id = badgeIdFromHref(row.querySelector<HTMLAnchorElement>('a[href*="/badges/"]')?.href ?? "");
    if (!id) return;
    rows.set(row, id); ask();
    return () => { rows.delete(row); row.classList.remove("rx-badge-unowned"); row.querySelector(".rx-badge-earned")?.remove(); };
  });
  ctx.undo(onChange(draw));
  ctx.watch(["games.badgeDate", "games.badgeOwnership"], draw);
  onSorted(ctx, ask);
  await look(); // fails: the core starts this feature again
};
