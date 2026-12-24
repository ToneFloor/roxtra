// Friends who are in this game now, on its tile. One friends list and one presence lookup on the first hover, asked again on a later hover after
// two minutes, never on a timer. On Home the people in Roblox's friends row are taken, so what Home already asked is used as it is.
import { h, hides, type Feature, type Start } from "../../../core";
import { many } from "../../../core/format";
import { person, presence, rows, thumb, id, type Presence } from "../../../core/lookups";
import { read, viewer } from "../../../core/net";
import { enterAll } from "../../../ui/flow.shared";
import { tooltip } from "../../../ui/float.shared";
import { mask } from "../../../ui";
import { friendsInGame, isStale, stackOf, TILE } from "./logic";
import { complete, gameOf, tilePart, type Game } from "./overlay.shared";
import type { PlayerCard } from "./player";

const MAX = 400, DWELL = 450;
/** Whoever stands in Home's friends row: Roblox puts friends who are playing first there. */
const inRow = () => [...new Set([...document.querySelectorAll('.friends-carousel-tile a[href*="/users/"]')].flatMap((a) => id(Number(/\/users\/(\d+)/.exec(a.getAttribute("href") ?? "")?.[1])) ?? []))];
export const feature: Feature = { on: { all: ["discover.tileButtons", "discover.tileFriends"] }, pages: ["home", "charts", "communities", "profile", "inventory", "game"], when: { hover: TILE } };
export const start: Start = (ctx) => {
  ctx.style(`.rx-tb-fr{display:flex;margin-top:auto;padding-left:6px;min-width:0}.rx-tb-av.rx-tb-av,.rx-tb-more.rx-tb-more{flex:none;display:grid!important;place-items:center;width:var(--b)!important;height:var(--b)!important;min-width:0!important;margin:0 0 0 -6px!important;padding:0!important;border:0!important;border-radius:50%!important;background:var(--rx-surface-2)!important;box-shadow:0 0 0 2px var(--rx-surface-0);color:var(--rx-text-strong)!important;font:600 11px/1 var(--rx-font)!important;overflow:hidden;cursor:pointer;pointer-events:auto}.rx-tb-more{cursor:default}.rx-tb-av img{display:block;width:100%;height:100%;object-fit:cover}`);
  const box = h("div", { class: "rx-tb-fr", role: "group", "aria-label": "Friends in this game" });
  let at: number | undefined, seen: readonly Presence[] = [], asking: Promise<void> | null = null, drawn = "", now: Game | null = null;
  let card: PlayerCard | null = null, wait = () => {};
  const load = () => asking ??= (async () => {
    seen = []; // they may have moved on: an old answer is not shown, nor kept when the new one gets lost
    const me = viewer();
    if (!me) return;
    const row = inRow(), list = row.length ? row : await read(ctx, `https://friends.roblox.com/v1/users/${me}/friends`, { private: true, retry: false, parse: (v) => rows(v).flatMap((r) => id(r["id"]) ?? []) });
    seen = (await Promise.all(list.slice(0, MAX).map((f) => presence(ctx, f)))).filter((p) => p !== null);
  })().catch(() => { /* no list: no friends on the tile, asked again after two minutes */ }).finally(() => { asking = null; at = Date.now(); });

  const face = (uid: number) => {
    const img = h("img", { alt: "", decoding: "async" }), el = h("button", { type: "button", class: "rx-tb-av", "data-act": "friend", "data-uid": String(uid), "aria-label": "A friend is playing. Open profile" }, img);
    mask(el, "friends");
    let name = "";
    tooltip(el, () => (hides("friends") ? "" : name)); // streamer mode: a tip can't be blurred like the picture, so there is none
    void thumb(ctx, "users/avatar-headshot", uid, "48x48").then((u) => { if (u) img.src = u; }, () => {});
    void person(ctx, uid).then((p) => { if (p) { name = p.displayName; el.setAttribute("aria-label", `${name} is playing. Open profile`); } }, () => {});
    for (const t of ["pointerdown", "mousedown", "keydown"]) el.addEventListener(t, (e) => e.stopPropagation());
    el.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); if (e.isTrusted) location.href = `https://www.roblox.com/users/${uid}/profile`; });
    const later = () => { wait(); wait = ctx.after(DWELL, () => { import("./player").then((m) => { if (!ctx.signal.aborted && el.matches(":hover,:focus-visible")) (card ??= m.playerCard(ctx)).open(el, uid); }, () => {}); }); };
    el.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch") later(); });
    el.addEventListener("focus", () => { if (el.matches(":focus-visible")) later(); });
    for (const t of ["pointerleave", "blur"]) el.addEventListener(t, () => { wait(); card?.leave(); });
    return el;
  };
  const draw = (g: Game) => {
    const list = friendsInGame(seen, g), key = `${g.placeId}:${g.universeId}:${list.map((p) => p.userId)}`;
    if (key === drawn) return;
    drawn = key;
    const { shown, more } = stackOf(list), els = shown.map((p) => face(p.userId));
    if (more) { const m = mask(h("span", { class: "rx-tb-more" }, `+${more}`), "friends"); tooltip(m, () => (hides("friends") ? "" : `${many(more, "more friend")} playing`)); els.push(m as unknown as HTMLButtonElement); }
    box.replaceChildren(...els);
    void enterAll(els);
  };
  tilePart(ctx, { row: "middle", order: 1, el: box, show: async (tile, g) => {
    const mine = now = g, wait = isStale(at, Date.now()) ? load() : null;
    draw(g);
    await wait;
    const full = await complete(ctx, g), still = gameOf(tile);
    if (!ctx.signal.aborted && now === mine && still.placeId === mine.placeId && still.universeId === mine.universeId) draw(full);
  } });
};
