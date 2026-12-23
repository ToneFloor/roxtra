// Badges you earned here that the game's list no longer shows. Your own badges are read only after the click, 1,500 at most.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { viewer } from "../../core/net";
import { thumb } from "../../core/lookups";
import { button, mount } from "../../ui";
import { enterAll, swap } from "../../ui/flow.shared";
import { awarded, badgeList, BOX } from "./badgedata.shared";
import { pages } from "./cursor";
import { gameOf, type Game } from "./game.shared";
import { hiddenBadges, type HiddenBadge } from "./logic/badges";
import { normalizePlaces } from "./logic/places";
import { PIC, pic } from "./pic";
import { date, many, number } from "../../core/format";

export const feature: Feature = { on: { all: ["games.badges", "games.hiddenBadges"] }, pages: ["game"], when: { near: `${BOX} .badge-row` } };

const CSS = `:host{display:block;margin:8px 0 16px}.k-btn{margin-left:-12px}.row{display:flex;align-items:center;gap:12px;padding:12px 0;border-top:1px solid var(--rx-line);color:inherit;text-decoration:none}.row:hover b{text-decoration:underline}.row b,.row small{display:block}p{margin:8px 0!important}${PIC}`;

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx), uid = viewer();
  if (!game || uid === null) return;
  const host = h("section", { id: "rx-hb", "aria-label": "Hidden badges" }), root = mount(host, { signal: ctx.signal, css: CSS }), out = h("div"), say = h("p", { class: "muted", role: "status", hidden: true });
  const go = button({ label: "Find hidden badges I earned", kind: "quiet", size: "s", onPress: () => void look() });
  root.box.append(go.el, say, out);
  ctx.place(host, { at: BOX, where: "after" });

  async function look(): Promise<void> {
    go.set({ busy: true }); say.hidden = false; say.textContent = "Looking through your badges…";
    try {
      const got = await scan(ctx, game!, uid!, (n) => { say.textContent = `Looking through your badges… ${number(n)}`; });
      if (!got) { say.textContent = "This game has more than 1,000 badges, too many to compare with yours."; go.el.hidden = true; return; }
      const { found, read, whole: all } = got;
      const scope = all ? `your ${many(read, "badge")}` : `your ${number(read)} most recent badges (the limit)`;
      say.textContent = found.length ? `${many(found.length, "hidden badge")} you earned here:` : `None found in ${scope}.`;
      const dates = found.length ? await awarded(ctx, uid!, found.slice(0, 100).map((b) => b.id)).catch(() => null) : null;
      const rows = found.map((b) => line(ctx, b, dates?.get(b.id)));
      if (out.childElementCount) void swap(out, rows); else { out.append(...rows); void enterAll(rows); }
    } catch { if (!ctx.signal.aborted) say.textContent = "Couldn't look through your badges. Try again."; }
    go.set({ busy: false });
  }
};

async function scan(ctx: Ctx, game: Game, uid: number, step: (n: number) => void): Promise<{ found: HiddenBadge[]; read: number; whole: boolean } | null> {
  // the list first: a badge we could not check against it would look hidden
  const [list, places] = await Promise.all([badgeList(ctx, game.universeId), pages(ctx, `https://develop.roblox.com/v2/universes/${game.universeId}/places?limit=100`, { max: 20 })]);
  if (!list.whole) return null;
  const mine = await pages(ctx, `https://badges.roblox.com/v1/users/${uid}/badges?limit=100&sortOrder=Desc`, { max: 15, private: true, gap: 150, onPage: step });
  return { found: hiddenBadges(mine.rows, list.raw, new Set([game.placeId, game.rootPlaceId, ...normalizePlaces(places.rows).map((p) => p.id)])), read: mine.rows.length, whole: mine.whole };
}
const line = (ctx: Ctx, b: HiddenBadge, got?: string): HTMLElement =>
  h("a", { class: "row", href: `https://www.roblox.com/badges/${b.id}` }, pic(thumb(ctx, "badges/icons", b.id), 64, true),
    h("span", null, h("b", null, b.name), h("small", { class: "muted" }, [b.enabled ? "No longer listed by the game" : "Disabled by the game", got ? `You earned it ${date(got)}` : ""].filter(Boolean).join(" · "))));
