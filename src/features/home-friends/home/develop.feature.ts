// "Games you develop": a closed line under the friends row. Nothing is asked before you open it.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-244.js:1731-1760
import { h, type Feature, type Start } from "../../../core";
import { read, whoIs } from "../../../core/net";
import { button, enter, mount } from "../../../ui";
import { card, disclosure, emptyState, enterAll, skeleton, swap } from "../../../ui/flow.shared";
import { iEdit } from "../../../ui/icons";
import { gameIcon } from "../data/api.shared";
import { isObj, text } from "../data/read";
import { FRIENDS } from "./dom";
import { compact, normalizeDevGames, studioUrl, type DevGame } from "./row-model";

export const feature: Feature = { on: "home.develop", pages: ["home"], when: { near: FRIENDS }, slot: { at: FRIENDS, where: "after", height: 48 } };

const CSS = `.box{padding:0 16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:inset 0 0 0 1px var(--rx-line)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}
.pic{display:block;width:100%;aspect-ratio:1;border-radius:var(--rx-r2);object-fit:cover;background:var(--rx-surface-3)}
.name{margin-top:8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.more{display:flex;justify-content:center;margin-top:12px}
.k-cd{padding:12px}.edit{margin-top:8px}`;

export const start: Start = async (ctx) => {
  const me = await whoIs(ctx), slot = ctx.slot;
  if (!me || !slot) return;
  const root = mount(slot, { signal: ctx.signal, css: CSS });

  const tile = (g: DevGame): HTMLElement => {
    const pic = h("span", { class: "pic" }), studio = studioUrl(g.placeId, g.universeId), edit = h("div", { class: "edit" });
    void gameIcon(ctx, g.universeId).then((src) => { if (!src) return; const img = h("img", { class: "pic", alt: "", decoding: "async", src }); img.onload = () => { pic.replaceWith(img); void enter(img, { from: "fade" }); }; });
    // the browser asks before it opens Studio
    const quick = () => { edit.replaceChildren(...(ctx.get("home.quickEdit") && studio ? [button({ label: "Edit in Studio", icon: iEdit, size: "s", wide: true, onPress: () => { location.href = studio; } }).el] : [])); };
    quick(); ctx.watch(["home.quickEdit"], quick);
    return card({ label: g.name, href: g.placeId ? `/games/${g.placeId}` : `/games/refer?UniverseId=${g.universeId}`, body: [pic, h("h3", { class: "name", title: g.name }, g.name), h("div", { class: "muted small num" }, g.visits === null ? "Visits unknown" : `${compact(g.visits)} visits`), edit] });
  };
  const page = (cursor: string) => read(ctx, `https://games.roblox.com/v2/users/${me}/games?accessFilter=2&limit=50&sortOrder=Desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, {
    private: true, parse: (raw) => { if (!isObj(raw) || !Array.isArray(raw["data"])) throw new Error("no list"); return { games: normalizeDevGames(raw["data"]), next: text(raw["nextPageCursor"]) }; } });

  const body = h("div");
  const load = async () => {
    void swap(body, h("div", { class: "grid" }, Array.from({ length: 4 }, () => skeleton("box", { height: 210 }))), { from: "fade" });
    try {
      const first = await page("");
      if (!first.games.length) return void swap(body, emptyState({ title: "No public games", text: "Games you publish show up here." }));
      const grid = h("div", { class: "grid" }, first.games.map(tile)), foot = h("div", { class: "more" });
      let next = first.next;
      const more = button({ label: "Show more", kind: "quiet", onPress: async () => {
        more.set({ busy: true });
        try { const p = await page(next), fresh = p.games.map(tile); next = p.next; grid.append(...fresh); void enterAll(fresh); if (!next) foot.remove(); } catch { more.set({ label: "Try again" }); }
        more.set({ busy: false });
      } });
      foot.append(more.el);
      void swap(body, [grid, next ? foot : null]);
    } catch {
      if (!ctx.signal.aborted) void swap(body, emptyState({ title: "Roblox did not answer", action: button({ label: "Try again", onPress: () => void load() }).el }));
    }
  };
  root.box.append(h("div", { class: "box" }, disclosure({ label: "Games you develop", body: () => { void load(); return body; } }).el));
};
