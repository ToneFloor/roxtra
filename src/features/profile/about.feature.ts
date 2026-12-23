// Our sections in Roblox's About dialog ("more" on a profile). Loaded when that button is pointed at, so nothing is asked before.
// Adapted from RoValra (GPL-3.0) src/content/features/profile, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Child, type Ctx, type Feature, type Start } from "../../core";
import { passes } from "../../core/again";
import { read, viewer } from "../../core/net";
import { date } from "../../core/format";
import { thumb } from "../../core/lookups";
import { noteBox, readNote, saveNote } from "./note";
import { mask, tip } from "../../ui";
import { ABOUT_HEAD, account, enter, exit, memberships, MORE, pageCss } from "./page.shared";
import { insights } from "./insights.shared";
import { picture } from "./row.shared";
import { pieces } from "./pieces";
import { compact, parseGameIds, parseGameStats, parseOnline, parseOwned, parseVerified } from "./aboutParse";
import { id, obj, rows, span, text } from "./parse.shared";

export const feature: Feature = {
  on: { any: [{ all: ["profileExtras.enabled", { any: ["profileExtras.friends", "profileExtras.extras", "profileExtras.creator", "profileExtras.notes"] }] }, "profile.idVerified", "profile.ageChecked", "profile.friendedFrom"] },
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

/** Games they made (200 at most) and communities they own, as one line for `show`. Rejects after it when the communities got lost. */
async function creator(ctx: Ctx, uid: number, show: (line: string) => void): Promise<void> {
  const ids: number[] = [];
  let next = "", page = 0;
  do {
    const r = await read(ctx, `https://games.roblox.com/v2/users/${uid}/games?accessFilter=2&limit=50&sortOrder=Asc${next && `&cursor=${encodeURIComponent(next)}`}`, { parse: parseGameIds });
    ids.push(...r.ids); next = r.next;
  } while (next && ++page < 4);
  const parts: Promise<{ playing: number; visits: number }>[] = [];
  for (let i = 0; i < ids.length; i += 50) parts.push(read(ctx, `https://games.roblox.com/v1/games?universeIds=${ids.slice(i, i + 50).join(",")}`, { maxAge: 60_000, parse: parseGameStats }));
  let lost: unknown;
  const [own, ...stats] = await Promise.all([memberships(ctx, uid).then((r) => parseOwned(r, uid)).catch((e: unknown) => { lost = e; return null; }), ...parts]);
  const sum = (k: "playing" | "visits") => compact(stats.reduce((n, s) => n + s[k], 0));
  show([...(ids.length ? [`${sum("playing")} playing now`, `${sum("visits")} visits`, `${ids.length}${next ? "+" : ""} game${ids.length === 1 ? "" : "s"}`] : []),
    ...(own?.count ? [`owns ${own.count} communit${own.count === 1 ? "y" : "ies"} (${compact(own.members)} members)`] : [])].join(" · "));
  if (lost) throw lost;
}

/** Roblox gives one of these for its age check. Rejects when an answer got lost and the other is no yes. Without one nobody can tell: they may have removed it, or their inventory is private. */
async function ageChecked(ctx: Ctx, uid: number): Promise<boolean> {
  const got = await Promise.allSettled([119934643965525, 121199209890990].map((item) => read(ctx, `https://inventory.roblox.com/v1/users/${uid}/items/0/${item}/is-owned`, { maxAge: 600_000, retry: false, parse: (v) => v === true })));
  if (got.some((r) => r.status === "fulfilled" && r.value)) return true;
  for (const r of got) if (r.status === "rejected" && passes(r.reason)) throw r.reason;
  return false;
}

function mutuals(ctx: Ctx, all: readonly { id: number; name: string }[]): Child {
  const list = h("div", { class: "rx-list" }, all.slice(0, 40).map((f) => {
    const name = f.name || `#${f.id}`;
    // the initial is there until the picture is, and stays when there is none
    return tip(h("a", { href: `/users/${f.id}/profile`, "aria-description": `#${f.id}` }, h("div", { class: "rx-face", "aria-hidden": "true", "data-initial": [...name][0]!.toUpperCase() }, picture(thumb(ctx, "users/avatar-headshot", f.id))), h("span", null, name)), "friends", name);
  }));
  return [mask(list, "friends"), all.length > 40 ? `and ${all.length - 40} more` : null];
}

/** Fills one About dialog. Every section has its place from the start, so the order never depends on which answer comes first.
 *  Returns what to call after a setting changed, and with `true` when the dialog is gone. */
function fill(ctx: Ctx, root: HTMLElement, host: Element, dialog: Element, uid: number, me: number | null): (over?: boolean) => void {
  const other = me !== null && me !== uid, extra = (id: "friends" | "extras" | "creator" | "notes") => ctx.get("profileExtras.enabled") && ctx.get(`profileExtras.${id}`);
  /** A section whose answer gets lost comes a moment later; with a clear no it stays away. */
  const quiet = (live: () => boolean, load: () => Promise<unknown>) => void ctx.again(async () => { if (live()) await load().catch((e: unknown) => { if (passes(e)) throw e; }); });
  const slot = (key: string, title: string, mark?: string) => {
    const body = h("div", { class: "text-body-medium" }), el = h("div", { class: "gap-small flex flex-col", "data-rx": key, hidden: true }, h("h3", { class: "group-description-dialog-body-header text-heading-small block" }, title), body);
    root.append(el);
    return {
      show(kid: Child) { if (!root.isConnected) host.append(root); body.replaceChildren(); for (const k of [kid].flat() as (Node | string | null)[]) if (k) body.append(k); if (mark) el.id = mark; root.hidden = false; void enter(el); },
      hide() {
        if (!el.hidden) void exit(el, { remove: false }).then(() => {
          if (!el.hidden) return; // it came back meanwhile
          body.replaceChildren(); el.removeAttribute("id");
          root.hidden = [...root.children].every((x) => (x as HTMLElement).hidden);
        });
      },
    };
  };
  const joined = slot("joined", "Joined"), online = slot("online", "Last online"), mutual = slot("mutual", "Mutual friends"), origin = slot("origin", "How you became friends"), age = slot("age", "Verified age"),
    together = slot("together", "You play together most"), made = slot("creator", "Creator"), note = slot("note", "Private note"), verified = slot("verified", "ID verification", "rx-idv");
  const shown = () => !!dialog.querySelector("[data-testid*=join-date i],.profile-join-date") || [...dialog.querySelectorAll("span,dt,h3")].some((e) => !root.contains(e) && /^(?:join(?:ed)? date|date joined|joined)\b/i.test(e.textContent?.trim() ?? ""));
  let box: ReturnType<typeof noteBox> | null = null;

  return pieces([{
    on: () => extra("extras"),
    load(live) {
      if (!shown()) quiet(live, () => account(ctx, uid).then((r) => Date.parse(text(obj(r)?.["created"], 40))).then((at) => { if (live() && at > 0 && !shown()) joined.show(`${date(at)} (${span(at, Date.now()) || "today"})`); }));
      if (!other) return;
      quiet(live, () => read(ctx, "https://presence.roblox.com/v1/presence/users", { body: { userIds: [uid] }, maxAge: 20_000, retry: false, parse: (r) => parseOnline(r, uid, Date.now()) }).then((t) => { if (live() && t) online.show(mask(h("span", null, t), "friends")); }));
      quiet(live, () => insights(ctx, uid, "tc_info_boost").then(async (i) => {
        if (!live() || !i.friendsSince) return;
        const { playedTogether: u } = await insights(ctx, uid, "profile_info_boost");
        if (!live() || !u) return;
        const game = await read(ctx, `https://games.roblox.com/v1/games?universeIds=${u}`, { maxAge: 300_000, parse: (r) => { const g = rows(r).find((x) => x["id"] === u), place = id(g?.["rootPlaceId"]); return place ? { place, name: text(g?.["name"], 100) || "Untitled game" } : null; } });
        if (live() && game) together.show(mask(h("a", { href: `/games/${game.place}/-` }, game.name), "friends"));
      }));
    },
    clear() { for (const s of [joined, online, together]) s.hide(); },
  }, {
    on: () => other && extra("friends"),
    load: (live) => quiet(live, () => insights(ctx, uid, "tc_info_boost").then((i) => { if (live() && i.mutual.length) mutual.show(mutuals(ctx, i.mutual)); })),
    clear: () => mutual.hide(),
  }, {
    on: () => other && ctx.get("profile.friendedFrom"),
    load: (live) => quiet(live, async () => {
      const words = (await insights(ctx, uid, "tc_info_boost")).origin ?? (await insights(ctx, uid, "profile_info_boost")).origin;
      if (live() && words) origin.show(mask(h("span", null, words), "friends"));
    }),
    clear: () => origin.hide(),
  }, {
    // one row for two settings: a friend's age band says more than "checked", so then the reward items are not asked for
    on: () => me !== null && `${other && extra("extras") ? "band" : ""}${ctx.get("profile.ageChecked") ? "check" : ""}`,
    load: (live) => quiet(live, async () => {
      let lost: unknown;
      const band = other && extra("extras") ? (await insights(ctx, uid, "tc_info_boost").catch((e: unknown) => { lost = e; return null; }))?.ageBand : null;
      if (!live()) return;
      if (band) return age.show(band);
      age.hide();
      if (ctx.get("profile.ageChecked") && await ageChecked(ctx, uid) && live()) age.show("Age checked by Roblox");
      if (lost) throw lost;
    }),
    clear: () => age.hide(),
  }, {
    on: () => extra("creator"),
    load: (live) => quiet(live, () => creator(ctx, uid, (t) => { if (live() && t) made.show(t); })),
    clear: () => made.hide(),
  }, {
    on: () => other && extra("notes"),
    load(live) {
      if (me === null) return;
      if (box) return note.show(box.el); // the same box again: it may hold text that could not be saved
      void readNote(me, uid).then((n) => { if (live()) note.show(mask((box = noteBox(n, (t) => saveNote(me, uid, t))).el, "friends")); }, () => { if (live()) note.show("Your notes can't be read right now. They are not changed."); });
    },
    clear() { box?.flush(); note.hide(); }, // a note that was being typed is kept
  }, {
    on: () => me !== null && ctx.get("profile.idVerified"),
    load: (live) => quiet(live, () => read(ctx, `https://apis.roblox.com/talent/v1/users/verification?userIds=${uid}`, { maxAge: 600_000, retry: false, parse: (r) => parseVerified(r, uid) }).then((v) => {
      if (live() && v !== null) verified.show(h("div", { class: v && "rx-idv-on" }, v ? "ID verified" : "Not ID verified"));
    })),
    clear: () => verified.hide(),
  }]);
}

export const start: Start = async (ctx) => {
  const uid = ctx.page.id;
  if (!uid) return;
  const me = viewer();
  pageCss(CSS);
  // Roblox builds this dialog anew every time. Our box goes in with its first section: when there is nothing to say, nothing is added
  const filled = new WeakSet<Element>(), open = new Set<() => void>();
  ctx.watch(["profileExtras.enabled", "profileExtras.friends", "profileExtras.extras", "profileExtras.creator", "profileExtras.notes", "profile.idVerified", "profile.ageChecked", "profile.friendedFrom"], () => { for (const update of open) update(); });
  ctx.each(ABOUT_HEAD, (head) => {
    const host = head.parentElement?.parentElement;
    if (!host || head.closest("#rx-about") || filled.has(host)) return;
    filled.add(host);
    const root = h("div", { id: "rx-about", class: "gap-xxlarge flex flex-col", hidden: true });
    const set = fill(ctx, root, host, host.closest(".foundation-web-dialog-content") ?? host, uid, me), update = () => set();
    open.add(update); update();
    return () => { open.delete(update); root.remove(); set(true); filled.delete(host); };
  });
};
