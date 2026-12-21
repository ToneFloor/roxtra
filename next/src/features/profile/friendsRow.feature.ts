// Roblox shows no Friends section on some profiles. There we add one row of friends. Never two lists: if Roblox's comes late, order.feature
// hides ours (`#rx-friends` rule below).
import { h, type Ctx, type Feature, type Start } from "../../core";
import { read } from "../../core/net";
import { thumb } from "../../core/lookups";
import { id, rows, text } from "./parse.shared";
import { CONTENT, enter, enterAll, FRIENDS, HEADING, people, picture, sideways } from "./page.shared";

export const feature: Feature = { on: "profile.friendsRow", pages: ["profile"], when: "dom" };

const CSS = `
.profile-content:has(>.react-friends-carousel-container)>#rx-friends{display:none}
#rx-friends{margin-bottom:24px;--rx-at:25px}
#rx-friends .rx-wr-head a{color:inherit;text-decoration:none}
#rx-friends .friends-count{margin-left:4px;color:var(--rx-text-muted);font-weight:500}
#rx-friends .rx-wr-row{gap:8px}
#rx-friends .rx-fr-tile{flex:0 0 100px;display:flex;flex-direction:column;align-items:center;gap:4px;color:var(--rx-text);text-decoration:none;font:400 12px/16px var(--rx-font)}
#rx-friends .rx-fr-tile img{width:90px;height:90px;border-radius:50%;background:var(--rx-surface-3);object-fit:cover;transition:scale var(--rx-dur-2) var(--rx-ease)}
#rx-friends .rx-fr-tile:hover img{scale:1.04}
#rx-friends .rx-fr-tile span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-friends .rx-fr-tile:focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px;border-radius:var(--rx-r1)}`;

/** Roblox has finished adding sections: nothing new for half a second, six seconds at most. */
const settled = (ctx: Ctx) => new Promise<void>((done) => {
  let stop = ctx.after(500, done);
  ctx.after(6000, done);
  ctx.each(`${CONTENT}>*`, () => { stop(); stop = ctx.after(500, done); });
});

export const start: Start = async (ctx) => {
  const uid = ctx.page.id;
  if (!uid || !await ctx.find(CONTENT, 25_000)) return;
  await settled(ctx);
  if (document.querySelector(FRIENDS)) return;
  const list = (await read(ctx, `https://friends.roblox.com/v1/users/${uid}/friends`, { maxAge: 300_000,
    parse: (r) => rows(r).flatMap((f) => { const n = id(f["id"]); return n ? [{ id: n, name: text(f["displayName"], 60) || text(f["name"], 40) }] : []; }) })).slice(0, 100);
  if (!list.length || document.querySelector(FRIENDS)) return;
  // Roblox often leaves the names out
  const unnamed = list.filter((f) => !f.name).map((f) => f.id), names = unnamed.length ? await people(ctx, unnamed).catch(() => null) : null;
  ctx.style(CSS);

  const row = h("div"), left = list.map((f) => ({ id: f.id, name: f.name || names?.get(f.id)?.displayName || `User ${f.id}` }));
  const more = (n: number) => {
    const add = left.splice(0, n).map((f) => h("a", { class: "rx-fr-tile", href: `https://www.roblox.com/users/${f.id}/profile`, title: f.name }, picture(thumb(ctx, "users/avatar-headshot", f.id)), h("span", null, f.name)));
    row.append(...add);
    return add;
  };
  more(20);
  const side = sideways(row, () => { if (left.length) enterAll(more(20)); });
  const section = h("section", { id: "rx-friends" }, h("div", { class: "rx-wr-head" }, h("a", { href: `https://www.roblox.com/users/${uid}/friends` }, h("h2", { class: HEADING }, "Friends", h("span", { class: "friends-count" }, `(${list.length})`)))), side.el);
  ctx.place(section, { at: CONTENT, where: "last" });
  side.check(); void enter(section, { from: "fade" });
};
