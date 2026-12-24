// The list behind "3 friends played": who and when, newest first. Names and faces are asked for the rows on screen only.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { again } from "../../core/again";
import { person, thumb } from "../../core/lookups";
import { viewer } from "../../core/net";
import { mask } from "../../ui";
import { list } from "../../ui/list.shared";
import { openDialog } from "../../ui/window.shared";
import { friendsPlayed } from "./friendsdata.shared";
import { gameOf } from "./game.shared";
import type { FriendPlayed } from "./logic/places";
import { PIC, pic } from "./pic";
import { date, many } from "../../core/format";

export const feature: Feature = { on: "games.friendsPlayed", pages: ["game"], when: { hover: "#rx-gx-friends" } };

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx), uid = viewer();
  if (!game || uid === null) return;
  const friends = await friendsPlayed(ctx, uid, game.universeId);
  ctx.each<HTMLElement>("#rx-gx-friends", (line) => { if (line.getAttribute("aria-expanded") === "true") show(ctx, friends, line); }, { attrs: ["aria-expanded"] });
};

const CSS = `${PIC}.row{display:flex;align-items:center;gap:12px;color:inherit;text-decoration:none}.row:hover b{text-decoration:underline}.row b,.row small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.row>span:last-child{min-width:0}`;
let open = false; // Roblox drew its header again: the line comes back still marked as open
function show(ctx: Ctx, friends: readonly FriendPlayed[], from: HTMLElement): void {
  if (open) return;
  open = true;
  const title = `${many(friends.length, "friend")} played this`, stop = new AbortController(), box = mask(h("div"), "friends");
  const d = openDialog({ title, body: box, css: CSS, signal: ctx.signal, onClose: () => { open = false; stop.abort(); from.setAttribute("aria-expanded", "false"); } });
  box.append(list({ label: title, items: friends, key: (f) => String(f.id), rowHeight: 56, scroller: d.body, signal: stop.signal, row: (f) => {
    const name = h("b", null, `User ${f.id}`), when = f.lastPlayed ? `Last played ${date(f.ms)}` : "", small = h("small", { class: "muted" }, when);
    void again(stop, ctx.name, () => person(stop, f.id).then((u) => { if (!u) return; name.textContent = u.displayName; small.textContent = [`@${u.name}`, when].filter(Boolean).join(" · "); }));
    return h("a", { class: "row", href: `https://www.roblox.com/users/${f.id}/profile` }, pic(thumb(stop, "users/avatar-headshot", f.id), 40, true), h("span", null, name, small));
  } }).el);
}
