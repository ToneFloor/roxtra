// The row of friends for profiles where Roblox shows none.
import { h, type Ctx } from "../../core";
import { passes } from "../../core/again";
import { thumb } from "../../core/lookups";
import { read } from "../../core/net";
import { tip } from "../../ui";
import { id, rows, text } from "./parse.shared";
import { CONTENT, enter, FRIENDS, HEADING } from "./page.shared";
import { people } from "./people.shared";
import { enterAll, picture, sideways } from "./row.shared";

// Only Roblox's full row hides ours. Its empty place, come late, does not: that would be a hole until the friends are there
const CSS = `
.profile-content:has(>.react-friends-carousel-container)>#rx-friends{display:none}
#rx-friends{margin-bottom:24px;--rx-at:25px}
#rx-friends .rx-wr-head a{color:inherit;text-decoration:none}
#rx-friends .friends-count{margin-left:4px;color:var(--rx-text-muted);font-weight:500}
#rx-friends .rx-fr-tile{display:flex;flex-direction:column;align-items:center;gap:4px;color:var(--rx-text);text-decoration:none;font:400 12px/16px var(--rx-font)}
#rx-friends .rx-fr-tile img{width:90px;height:90px;border-radius:50%;background:var(--rx-surface-3);object-fit:cover;transition:scale var(--rx-dur-2) var(--rx-ease)}
#rx-friends .rx-fr-tile:hover img{scale:1.04}
#rx-friends .rx-fr-tile span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-friends .rx-fr-tile:focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px;border-radius:var(--rx-r1)}`;

export async function friends(ctx: Ctx, uid: number): Promise<void> {
  const all = await read(ctx, `https://friends.roblox.com/v1/users/${uid}/friends`, { maxAge: 300_000,
    parse: (r) => rows(r).flatMap((f) => { const n = id(f["id"]); return n ? [{ id: n, name: text(f["displayName"], 60) || text(f["name"], 40) }] : []; }) }), list = all.slice(0, 100);
  if (!list.length || document.querySelector(FRIENDS)) return;
  // Roblox often leaves the names out
  const unnamed = list.filter((f) => !f.name).map((f) => f.id), names = unnamed.length ? await people(ctx, unnamed).catch((e: unknown) => { if (passes(e)) throw e; return null; }) : null; // no answer: the core starts this again
  ctx.style(CSS);

  const row = h("div"), left = list.map((f) => ({ id: f.id, name: f.name || names?.get(f.id)?.displayName || `User ${f.id}` }));
  const more = (n: number) => {
    const add = left.splice(0, n).map((f) => {
      const a = h("a", { class: "rx-fr-tile", href: `https://www.roblox.com/users/${f.id}/profile` }, picture(thumb(ctx, "users/avatar-headshot", f.id)), h("span", null, f.name));
      return ctx.get("peek.enabled") ? a : tip(a, "friends", f.name); // the player card says the name too
    });
    row.append(...add);
    return add;
  };
  more(20);
  const side = sideways(row, { width: 100, gap: 8, end: () => { if (left.length) enterAll(more(20)); } });
  const section = h("section", { id: "rx-friends" }, h("div", { class: "rx-wr-head" }, h("a", { href: `https://www.roblox.com/users/${uid}/friends` }, h("h2", { class: HEADING }, "Friends", h("span", { class: "friends-count" }, `(${all.length})`)))), side.el);
  ctx.place(section, { at: CONTENT, where: "last" });
  void enter(section, { from: "fade" });
}
