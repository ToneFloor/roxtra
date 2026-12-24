// "Find hidden badges" under the badge list: badges you earned in this game that its list no longer shows. Your badges are private and many, so nothing is asked before the press.
import { h, type Feature, type Start } from "../../core";
import { date, many, number } from "../../core/format";
import { thumb } from "../../core/lookups";
import { viewer } from "../../core/net";
import { button, mount } from "../../ui";
import { enterAll, swap } from "../../ui/flow.shared";
import { awarded, badgeList, BOX } from "./badgedata.shared";
import { pages } from "./cursor";
import { gameOf } from "./game.shared";
import { late } from "./late";
import { hiddenBadges, type HiddenBadge } from "./logic/badges";
import { normalizePlaces } from "./logic/places";
import { PIC, pic } from "./pic";

export const feature: Feature = { on: { all: ["games.badges", "games.hiddenBadges"] }, pages: ["game"], when: { near: `${BOX} .badge-row` } };

const PAGE = 100;
const MINE = 15; // pages: the setting's description says 1,500 badges
const PLACES = 20; // pages, as in the Subplaces tab
const GAP = 200; // ms between two pages of your badges: 15 of them take three seconds more, and Roblox's limit stays far
// what a button and a row have inside hangs over the edge, so that words and pictures stand under those of the list
const CSS = `:host{display:block;padding:12px 0}.bar{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;min-height:32px}.bar>.k-btn{margin-inline-start:-12px}.found ul{margin-top:8px}
.row{display:flex;align-items:center;gap:12px;margin:0 -8px;padding:8px;border-radius:var(--rx-r2);color:inherit;text-decoration:none}.row:hover{background:var(--rx-hover)}.row>.t{min-width:0}.row :is(b,small){display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}${PIC}`;

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx), uid = viewer();
  if (!game || uid === null) return;
  const { universeId, placeId, rootPlaceId } = game;
  const host = h("section", { id: "rx-hb", "aria-label": "Hidden badges" }), { box } = mount(host, { signal: ctx.signal, css: CSS });
  const line = h("span", { class: "muted", role: "status" }), found = h("div", { class: "found" });
  const say = (text: string) => { line.textContent = text; };
  const go = button({ label: "Find hidden badges", kind: "quiet", size: "s", onPress: () => void press() });
  box.append(h("div", { class: "bar" }, go.el, line), found);
  ctx.place(host, { at: BOX, where: "after" }); // beside the list, not in a slot: the Badges tab shows both

  async function press(): Promise<void> {
    go.set({ busy: true });
    say("Checking your badges…");
    try { await look(); } catch { if (!ctx.signal.aborted) say("Couldn't check your badges. Try again."); }
    if (!ctx.signal.aborted) go.set({ busy: false });
  }
  async function look(): Promise<void> {
    const [listed, places] = await Promise.all([badgeList(ctx, universeId), pages(ctx, `https://develop.roblox.com/v2/universes/${universeId}/places?limit=100`, { max: PLACES })]);
    if (ctx.signal.aborted) return;
    if (!listed.whole) { // another press can't help
      if (go.el.matches(":focus")) { line.tabIndex = -1; line.focus(); }
      go.el.remove();
      say("Can't compare your badges: this game has too many (over 1,000).");
      return;
    }
    const mine = await pages(ctx, `https://badges.roblox.com/v1/users/${uid}/badges?limit=${PAGE}&sortOrder=Desc`, { max: MINE, private: true, gap: GAP, onPage: (n) => { if (!ctx.signal.aborted) say(`Checking your badges… ${number(n)} read`); } });
    if (ctx.signal.aborted) return;
    const hidden = hiddenBadges(mine.rows, listed.raw, new Set([placeId, rootPlaceId, ...normalizePlaces(places.rows).map((p) => p.id)]));
    const n = mine.rows.length, looked = mine.whole ? `All your badges were checked (${number(n)}).` : `Only your ${number(n)} most recent badges were checked, the most one search reads.`;
    // a full search needs no more words when it found something
    say([hidden.length ? `${many(hidden.length, "hidden badge")} found.` : "No hidden badges found.", (!hidden.length || !mine.whole) && looked, !places.whole && "This game has more than 2,000 places, so not everything could be checked."].filter(Boolean).join(" "));
    show(hidden);
  }
  function show(hidden: HiddenBadge[]): void {
    const items = hidden.map((b) => {
      const what = h("small", { class: "muted" }, b.enabled ? "Not listed any more" : "Disabled by its creator");
      return { id: b.id, what, row: h("li", null, h("a", { class: "row", href: `https://www.roblox.com/badges/${b.id}` }, pic(late(ctx, what, () => thumb(ctx, "badges/icons", b.id)), 48), h("span", { class: "t" }, h("b", null, b.name), what))) };
    });
    void swap(found, items.length ? h("ul", null, items.map((x) => x.row)) : null);
    void enterAll(items.map((x) => x.row));
    for (let i = 0; i < items.length; i += PAGE) { // the dates come later, into a line that is there already
      const some = items.slice(i, i + PAGE);
      void late(ctx, some[0]!.what, () => awarded(ctx, uid!, some.map((x) => x.id))).then((dates) => {
        for (const { id, what } of some) { const when = dates?.get(id); if (when && !ctx.signal.aborted) what.append(`, earned ${date(when)}`); }
      });
    }
  }
};
