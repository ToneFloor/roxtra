// The profile of a banned player, drawn where Roblox shows its error: who they are, what they wear, friends, groups and games.
import { h, type Ctx } from "../../core";
import { person } from "../../core/lookups";
import { button, mask, mount } from "../../ui";
import { avatar, badge, emptyState, skeleton, swap } from "../../ui/flow.shared";
import { bannedPicture } from "../profile/public";
import { isAbort, sorry, statusOf } from "./api";
import { joinedLabel, visitsText, type Account, type Friend, type GameCard, type Group } from "./banned";
import { account, friendCount, friends, games, groups } from "./banned-api";
import { section, tile } from "./banned-cards";
import { gameUrl } from "./games";
import { picture } from "./picture";

// `swap` puts what it draws into a .k-pane: the gaps between the cards and the size of the picture belong to that
const CSS = `.page{max-width:970px;margin:0 auto;padding:var(--rx-s5) var(--rx-s3) 40px}.page>.k-pane{display:grid;grid-template-columns:minmax(0,1fr);gap:var(--rx-s4)}.card{padding:var(--rx-s5);border-radius:var(--rx-r3);background:var(--rx-surface-1);min-width:0}.card>h2{margin-bottom:var(--rx-s4)!important}
.head{display:flex;flex-wrap:wrap;align-items:center;gap:var(--rx-s5)}.head .who{flex:1 1 240px;min-width:0}.face{position:relative;flex:none;width:96px;height:96px}.face .k-av{border-radius:var(--rx-r3)}.face>.k-pane{width:96px;height:96px}.face .k-pane>img{display:block;width:100%;height:100%;border-radius:var(--rx-r3);background:var(--rx-surface-3);object-fit:cover;object-view-box:inset(11.9% 28.3% 44.6% 28.3%)}
.tags{display:flex;flex-wrap:wrap;gap:var(--rx-s2);margin-top:var(--rx-s2)}.about{margin-top:var(--rx-s3)!important;white-space:pre-wrap;overflow-wrap:anywhere}.more{display:flex;justify-content:center;margin-top:var(--rx-s3)}
.tile{display:flex;flex-direction:column;align-items:center;height:100%;color:var(--rx-text);text-decoration:none;text-align:center;border-radius:var(--rx-r2)}.tile>span.t{display:block;width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;color:var(--rx-text-strong);margin-top:var(--rx-s2)}.tile>span.small{display:block;width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
a.tile:hover>span.t{text-decoration:underline}.square .k-av{border-radius:var(--rx-r2)}.bar{display:flex;flex-wrap:wrap;align-items:center;gap:var(--rx-s2);margin-bottom:var(--rx-s4)}.bar h2{flex:1}.bar.top{margin-bottom:var(--rx-s2)}.view{position:relative;height:360px;margin:var(--rx-s3) 0 var(--rx-s4);border-radius:var(--rx-r2);background:var(--rx-surface-2);overflow:hidden}.dots{display:inline-flex}.dots i{width:16px;height:16px;border-radius:50%;box-shadow:inset 0 0 0 1px var(--rx-line-strong)}.dots i+i{margin-inline-start:-4px}`;

export async function draw(ctx: Ctx, id: number): Promise<void> {
  const host = h("div", { id: "rx-banned" }), root = mount(host, { signal: ctx.signal, css: CSS }), page = h("div", { class: "page" }, h("div", { class: "card" }, skeleton("text", { count: 3 })));
  root.box.append(page);
  ctx.style("#content>:not(#rx-banned){display:none!important}"); // Roblox's error text; it is back when this ends
  ctx.place(host, { at: "#content", where: "first" });
  const load = async () => {
    try { const who = await account(ctx, id); if (!ctx.signal.aborted) show(ctx, page, who); }
    catch (e) {
      if (isAbort(e)) return;
      const gone = statusOf(e) === 404, again = button({ label: "Try again", onPress: () => { again.set({ busy: true }); void load(); } });
      void swap(page, h("div", { class: "card" }, emptyState(gone ? { title: "This account does not exist" } : { title: "Could not load this player", text: sorry(e, "this player"), action: again.el })));
    }
  };
  await load();
}

function show(ctx: Ctx, page: HTMLElement, who: Account): void {
  const was = document.title;
  document.title = `${who.displayName} (@${who.name}) - Roblox`;
  ctx.undo(() => { document.title = was; });
  const joined = joinedLabel(who.created), face = h("div", { class: "face" }, avatar({ name: who.displayName, size: 96 }));
  const head = h("div", { class: "card head" }, face, h("div", { class: "who" }, h("h1", null, who.displayName), h("div", { class: "muted" }, `@${who.name}`),
    h("div", { class: "tags" }, who.banned && badge("Banned", { tone: "bad" }), joined && badge(joined), badge(`ID ${who.id}`)), who.about && h("p", { class: "about" }, who.about)));
  if (!who.banned) { void swap(page, [head, h("div", { class: "card" }, h("p", null, "This player isn't banned. ", h("a", { href: `/users/${who.id}/profile` }, "Open their normal profile")))]); return; }
  portrait(ctx, face, who.id);
  const worn = h("div", { class: "card" }, skeleton("box", { height: 360 }));
  void import("./banned-wearing").then((m) => m.wearing(ctx, worn, who), () => { void swap(worn, h("p", { class: "muted" }, "Could not load what they are wearing. Reload the page.")); });
  void swap(page, [head, worn,
    section<Friend>(ctx, { id: "friends", title: "Friends", what: "friends", empty: "No friends.", first: 16, minWidth: 96, height: 140, load: async () => ({ list: await friends(ctx, who.id) }), total: () => friendCount(ctx, who.id), key: (f) => String(f.id), row: (f) => friend(ctx, f) }),
    section<Group>(ctx, { id: "groups", title: "Communities", what: "communities", empty: "No communities.", first: 12, minWidth: 132, height: 172, load: async () => ({ list: await groups(ctx, who.id) }), key: (g) => String(g.id),
      row: (g) => tile({ href: `/communities/${g.id}/`, pic: picture(ctx, "groups/icons", g.id, g.name, 120), name: g.name, sub: g.role, square: true }).el }),
    section<GameCard>(ctx, { id: "games", title: "Games", what: "games", empty: "No public games.", first: 12, minWidth: 132, height: 172, load: () => games(ctx, who.id), key: (g) => String(g.universeId),
      row: (g) => tile({ href: gameUrl(g.placeId), pic: picture(ctx, "games/icons", g.universeId, g.name, 120), name: g.name, sub: visitsText(g.visits), square: true }).el })]);
}

/** Roblox hides the picture of a banned player, so theirs is built again from the avatar. The initial stays until that picture is really there. */
function portrait(ctx: Ctx, face: HTMLElement, id: number): void {
  void bannedPicture(ctx, id).then((src) => {
    if (!src || ctx.signal.aborted) return;
    const img = h("img", { alt: "", decoding: "async" });
    img.addEventListener("load", () => { void swap(face, img, { from: "fade" }); }, { once: true, signal: ctx.signal });
    img.src = src;
  });
}

/** Friends come without names most of the time. They are asked for the cards on screen, a hundred at once. */
function friend(ctx: Ctx, f: Friend): HTMLElement {
  const label = f.displayName || f.name, t = tile({ href: `/users/${f.id}/profile`, pic: picture(ctx, "users/avatar-headshot", f.id, label || "?", 88), name: label || `ID ${f.id}`, sub: f.name && `@${f.name}` });
  if (!f.name) void person(ctx, f.id).then((p) => { if (p) t.set(p.displayName, `@${p.name}`); }, () => {}); // the id stays
  return mask(t.el, "friends");
}
