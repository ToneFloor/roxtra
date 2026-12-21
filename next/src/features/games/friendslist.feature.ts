// The list behind "3 friends played": who and when, newest first. Names and faces are asked for the rows on screen only.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { batch, read, thumb, viewer } from "../../core/net";
import { list, mask, openDialog } from "../../ui";
import { friendsPlayed } from "./friendsdata.shared";
import { gameOf } from "./game.shared";
import type { FriendPlayed } from "./logic/places";
import { positiveId, rec, rows, str } from "./logic/read";
import { PIC, pic } from "./pic";
import { date, plural } from "./words";

export const feature: Feature = { on: "games.friendsPlayed", pages: ["game"], when: { hover: "#rx-gx-friends" } };

export const start: Start = async (ctx) => {
  const [game, uid] = await Promise.all([gameOf(ctx), viewer()]);
  if (!game || uid === null) return;
  const friends = await friendsPlayed(ctx, uid, game.universeId);
  ctx.each<HTMLElement>("#rx-gx-friends", (line) => { if (line.getAttribute("aria-expanded") === "true") show(ctx, friends, line); }, { attrs: ["aria-expanded"] });
};

type Name = { name: string; shown: string };
// Until core's names service lands (PLAN.md, decision 36)
const names = batch<Name>({ max: 100, load: (ctx, ids) => read(ctx, "https://users.roblox.com/v1/users", { ttl: 300_000, body: { userIds: ids, excludeBannedUsers: false }, parse: (r) => {
  const out = new Map<number, Name>();
  for (const raw of rows(r)) { const u = rec(raw), id = positiveId(u?.id); if (id) out.set(id, { name: str(u?.name), shown: str(u?.displayName) }); }
  return out;
} }) });

const CSS = `${PIC}.row{display:flex;align-items:center;gap:12px;color:inherit;text-decoration:none}.row:hover b{text-decoration:underline}.row b,.row small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.row>span:last-child{min-width:0}`;
function show(ctx: Ctx, friends: readonly FriendPlayed[], from: HTMLElement): void {
  const title = `${plural(friends.length, "friend")} played this`, stop = new AbortController(), box = mask(h("div"), "friends");
  const d = openDialog({ title, body: box, css: CSS, onClose: () => { stop.abort(); from.setAttribute("aria-expanded", "false"); } });
  box.append(list({ label: title, items: friends, key: (f) => String(f.id), rowHeight: 56, scroller: d.body, signal: stop.signal, row: (f) => {
    const name = h("b", null, `User ${f.id}`), when = f.lastPlayed ? `Last played ${date(f.ms)}` : "", small = h("small", { class: "muted" }, when);
    void names(ctx, f.id).then((u) => { if (!u) return; name.textContent = u.shown || u.name || `User ${f.id}`; small.textContent = [u.name && `@${u.name}`, when].filter(Boolean).join(" · "); }, () => {});
    return h("a", { class: "row", href: `https://www.roblox.com/users/${f.id}/profile` }, pic(thumb(ctx, "headshot", f.id), 40, true), h("span", null, name, small));
  } }).el);
  ctx.undo(d.close);
}
