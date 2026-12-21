// Our sections in Roblox's About dialog ("more" on a profile). Loaded when that button is pointed at, so nothing is asked before.
// Adapted from RoValra (GPL-3.0) src/content/features/profile, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Child, type Ctx, type Feature, type Start } from "../../core";
import { read, viewer } from "../../core/net";
import { thumb } from "../../core/lookups";
import { noteBox, readNote, saveNote } from "./note";
import { ABOUT_HEAD, dateText, enter, insights, memberships, MORE, pageCss } from "./page.shared";
import { picture } from "./row.shared";
import { compact, parseGameIds, parseGameStats, parseOnline, parseOwned, parseVerified } from "./aboutParse";
import { id, rows, span, text } from "./parse.shared";

export const feature: Feature = {
  on: { any: [{ all: ["profileExtras.enabled", { any: ["profileExtras.friends", "profileExtras.extras", "profileExtras.creator", "profileExtras.notes"] }] }, "profile.idVerified"] },
  pages: ["profile"], when: { hover: MORE },
};

const CSS = `
#rx-about[hidden],#rx-about [hidden]{display:none!important}#rx-about h3{margin:0}#rx-about a{color:inherit;text-decoration:underline}
#rx-about .rx-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(76px,1fr));gap:12px 8px}
#rx-about .rx-list a{min-width:0;text-align:center;text-decoration:none;font:500 14px/20px var(--rx-font);border-radius:var(--rx-r2)}
#rx-about .rx-list span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-about .rx-list a:hover span{text-decoration:underline;text-underline-offset:2px}
#rx-about .rx-face{position:relative;width:60px;height:60px;margin:0 auto 4px;border-radius:50%;overflow:hidden;background:var(--rx-surface-3);font-size:22px;line-height:60px}
#rx-about .rx-face::before{content:attr(data-initial)}
#rx-about .rx-face img{position:absolute;inset:0;width:100%;height:100%;background:var(--rx-surface-3)}#rx-about .rx-face img:not([src]){display:none}
#rx-about .rx-note{width:100%;min-height:40px;padding:8px 12px;border:1px solid var(--rx-line);border-radius:var(--rx-r2);background:none;color:inherit;font:inherit;text-align:start;white-space:pre-wrap;word-break:break-word;cursor:text;transition:border-color var(--rx-dur-1) var(--rx-ease)}
#rx-about .rx-note:hover{border-color:var(--rx-line-strong)}#rx-about .rx-note.rx-empty{color:var(--rx-text-muted)}
#rx-about textarea{display:block;width:100%;box-sizing:border-box;min-height:60px;padding:8px 12px;border:1px solid var(--rx-emph);border-radius:var(--rx-r2);background:none;color:inherit;font:inherit;resize:vertical}
#rx-about .rx-hint{margin-top:4px;font:400 12px/16px var(--rx-font);color:var(--rx-text-muted)}#rx-about .rx-hint:empty{display:none}
#rx-about :is(a,.rx-note,textarea):focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px}
#rx-idv .rx-idv-on{color:var(--rx-pos)}`;

/** Games they made (200 at most) and communities they own, as one line. */
async function creator(ctx: Ctx, uid: number): Promise<string> {
  const ids: number[] = [];
  let next = "", page = 0;
  do {
    const r = await read(ctx, `https://games.roblox.com/v2/users/${uid}/games?accessFilter=2&limit=50&sortOrder=Asc${next && `&cursor=${encodeURIComponent(next)}`}`, { parse: parseGameIds });
    ids.push(...r.ids); next = r.next;
  } while (next && ++page < 4);
  const parts: Promise<{ playing: number; visits: number }>[] = [];
  for (let i = 0; i < ids.length; i += 50) parts.push(read(ctx, `https://games.roblox.com/v1/games?universeIds=${ids.slice(i, i + 50).join(",")}`, { maxAge: 60_000, parse: parseGameStats }));
  const [own, ...stats] = await Promise.all([memberships(ctx, uid).then((r) => parseOwned(r, uid)).catch(() => null), ...parts]);
  const sum = (k: "playing" | "visits") => compact(stats.reduce((n, s) => n + s[k], 0));
  return [...(ids.length ? [`${sum("playing")} playing now`, `${sum("visits")} visits`, `${ids.length}${next ? "+" : ""} experience${ids.length === 1 ? "" : "s"}`] : []),
    ...(own?.count ? [`owns ${own.count} communit${own.count === 1 ? "y" : "ies"} (${compact(own.members)} members)`] : [])].join(" · ");
}

function mutuals(ctx: Ctx, all: readonly { id: number; name: string }[]): Child {
  const list = h("div", { class: "rx-list" }, all.slice(0, 40).map((f) => {
    const name = f.name || `#${f.id}`;
    // the initial is there until the picture is, and stays when there is none
    return h("a", { href: `/users/${f.id}/profile`, title: name, "aria-description": `#${f.id}` }, h("div", { class: "rx-face", "aria-hidden": "true", "data-initial": [...name][0]!.toUpperCase() }, picture(thumb(ctx, "users/avatar-headshot", f.id))), h("span", null, name));
  }));
  return [list, all.length > 40 ? `and ${all.length - 40} more` : null];
}

/** Fills one About dialog. Every section has its place from the start, so the order never depends on which answer comes first. */
function fill(ctx: Ctx, root: HTMLElement, host: Element, dialog: Element, uid: number, me: number | null): () => void {
  const other = me !== null && me !== uid, extras = ctx.get("profileExtras.enabled"), friends = extras && ctx.get("profileExtras.friends"), more = extras && ctx.get("profileExtras.extras");
  const quiet = (p: Promise<unknown>) => void p.catch(() => {}); // a section whose answer fails stays away
  const slot = (key: string, title: string) => {
    const body = h("div", { class: "text-body-medium" }), el = h("div", { class: "gap-small flex flex-col", "data-rx": key, hidden: true }, h("h3", { class: "group-description-dialog-body-header text-heading-small block" }, title), body);
    root.append(el);
    return (kid: Child) => { if (!root.isConnected) host.append(root); body.replaceChildren(); for (const k of [kid].flat() as (Node | string | null)[]) if (k) body.append(k); root.hidden = false; void enter(el); return el; };
  };
  const joined = slot("joined", "Joined"), online = slot("online", "Last online"), mutual = slot("mutual", "Mutual friends"), age = slot("age", "Verified age"),
    together = slot("together", "You play together most"), made = slot("creator", "Creator"), note = slot("note", "Private note"), verified = slot("verified", "ID verification");
  let flush = () => {};

  if (more) {
    const shown = () => !!dialog.querySelector("[data-testid*=join-date i],.profile-join-date") || [...dialog.querySelectorAll("span,dt,h3")].some((e) => !root.contains(e) && /^(?:join(?:ed)? date|date joined|joined)\b/i.test(e.textContent?.trim() ?? ""));
    if (!shown()) quiet(read(ctx, `https://users.roblox.com/v1/users/${uid}`, { maxAge: 300_000, parse: (r) => Date.parse(text((r as { created?: unknown } | null)?.created, 40)) }).then((at) => { if (at > 0 && !shown()) joined(`${dateText(at)} (${span(at, Date.now()) || "today"})`); }));
    if (other) quiet(read(ctx, "https://presence.roblox.com/v1/presence/users", { body: { userIds: [uid] }, maxAge: 20_000, retry: false, parse: (r) => parseOnline(r, uid, Date.now()) }).then((t) => { if (t) online(t); }));
  }
  if (other && (friends || more)) quiet(insights(ctx, uid, "tc_info_boost").then(async (i) => {
    if (friends && i.mutual.length) mutual(mutuals(ctx, i.mutual));
    if (more && i.ageBand) age(i.ageBand);
    if (!more || !i.friendsSince) return;
    const { playedTogether: u } = await insights(ctx, uid, "profile_info_boost");
    if (!u) return;
    const game = await read(ctx, `https://games.roblox.com/v1/games?universeIds=${u}`, { maxAge: 300_000, parse: (r) => { const g = rows(r).find((x) => x["id"] === u), place = id(g?.["rootPlaceId"]); return place ? { place, name: text(g?.["name"], 100) || "Untitled experience" } : null; } });
    if (game) together(h("a", { href: `/games/${game.place}/-` }, game.name));
  }));
  if (extras && ctx.get("profileExtras.creator")) quiet(creator(ctx, uid).then((t) => { if (t) made(t); }));
  if (extras && other && ctx.get("profileExtras.notes")) void readNote(me, uid).then((n) => {
    const box = noteBox(n, (t) => saveNote(me, uid, t));
    flush = box.flush; note(box.el);
  }, () => note("Your notes can't be read right now. They are not changed."));
  if (me !== null && ctx.get("profile.idVerified")) quiet(read(ctx, `https://apis.roblox.com/talent/v1/users/verification?userIds=${uid}`, { maxAge: 600_000, retry: false, parse: (r) => parseVerified(r, uid) }).then((v) => {
    if (v !== null) verified(h("div", { class: v && "rx-idv-on" }, v ? "ID verified" : "Not ID verified")).id = "rx-idv";
  }));
  return () => flush();
}

export const start: Start = async (ctx) => {
  const uid = ctx.page.id;
  if (!uid) return;
  const me = viewer();
  pageCss(CSS);
  // Roblox builds this dialog anew every time. Our box goes in with its first section: when there is nothing to say, nothing is added
  const filled = new WeakSet<Element>();
  ctx.each(ABOUT_HEAD, (head) => {
    const host = head.parentElement?.parentElement;
    if (!host || head.closest("#rx-about") || filled.has(host)) return;
    filled.add(host);
    const root = h("div", { id: "rx-about", class: "gap-xxlarge flex flex-col", hidden: true });
    const flush = fill(ctx, root, host, host.closest(".foundation-web-dialog-content") ?? host, uid, me);
    return () => { flush(); root.remove(); filled.delete(host); }; // closing the dialog keeps a note that was being typed
  });
};
