// Up to nine sections in Roblox's own About dialog, the one behind "more". Each asks for itself, comes when it has something to say, and goes when its setting goes.
import { h, type Child, type Ctx, type Feature, type SettingId, type Start } from "../../core";
import { passes } from "../../core/again";
import { date, players, short } from "../../core/format";
import { thumb } from "../../core/lookups";
import { pages, read, viewer } from "../../core/net";
import { mask, tip } from "../../ui";
import { toast } from "../../ui/toast.shared";
import { parseGameIds, parseGameStats, parseOnline, parseOwned, parseVerified } from "./aboutParse";
import { insights } from "./insights.shared";
import { keep, Newer, noteBox, readNote, saveNote } from "./note";
import { ABOUT_HEAD, account, enter, exit, memberships, MORE, pageCss } from "./page.shared";
import { id, obj, rows, text } from "./parse.shared";
import { pieces } from "./pieces";
import { picture } from "./row.shared";
import { span } from "./span";

export const feature: Feature = {
  on: { any: [{ all: ["profileExtras.enabled", { any: ["profileExtras.friends", "profileExtras.extras", "profileExtras.creator", "profileExtras.notes"] }] }, "profile.idVerified", "profile.ageChecked", "profile.friendedFrom"] },
  pages: ["profile"], when: { hover: MORE },
};

const CSS = `
#rx-about{display:flex;flex-direction:column}#rx-about>[data-rx][hidden],#rx-about[hidden]{display:none}
#rx-about h3{margin:0 0 4px}#rx-about p{margin:0;overflow-wrap:anywhere}#rx-about a{color:var(--rx-text-strong)}
#rx-about :is(a,button):focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px;border-radius:var(--rx-r1)}
.rx-idv-on{color:var(--rx-pos)}
#rx-about .rx-list{display:flex;flex-wrap:wrap;gap:12px 8px;margin-top:8px}#rx-about .rx-list+p{margin-top:8px;color:var(--rx-text-muted)}
#rx-about .rx-list a{width:64px;text-align:center;text-decoration:none;font-size:12px;line-height:16px}
#rx-about .rx-list a>span:last-child{display:block;margin-top:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-face{position:relative;display:grid;place-items:center;width:48px;height:48px;margin:0 auto;border-radius:50%;overflow:hidden;background:var(--rx-surface-2);color:var(--rx-text-muted);font-size:18px}
.rx-face::before{content:attr(data-letter)}.rx-face img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background:var(--rx-surface-2)}.rx-face img:not([src]){display:none}
#rx-about .rx-note{display:block;width:100%;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:start;white-space:pre-wrap;overflow-wrap:anywhere;cursor:text}
#rx-about .rx-note.rx-empty,#rx-about .rx-hint{color:var(--rx-text-muted)}#rx-about .rx-note:hover{color:var(--rx-text-strong)}
#rx-about .rx-hint{margin-top:4px;font-size:12px;line-height:16px}#rx-about .rx-hint:empty{display:none}
#rx-about .rx-kept{white-space:pre-wrap}.rx-kept button{padding:0;border:0;background:none;color:var(--rx-text-strong);font:inherit;text-decoration:underline;cursor:pointer}
#rx-about textarea{display:block;width:100%;padding:8px 12px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);background:var(--rx-hover);color:var(--rx-text-strong);font:inherit;resize:vertical}`;

const TITLES = { joined: "Joined", online: "Last online", mutual: "Mutual friends", origin: "How you became friends", age: "Verified age", together: "You play together most", creator: "Creator", note: "Private note", verified: "ID verification" };
type Key = keyof typeof TITLES;
const ABOUT_FRIENDS: readonly Key[] = ["online", "mutual", "origin", "together", "note"];
const MOST_MUTUAL = 40; // about six rows of faces
const PAGE = 50, MOST_GAMES = 200; // Roblox's page, and four of them: nearly every creator has fewer
const AGE_ITEMS = [119934643965525, 121199209890990]; // Roblox gives one of these to somebody whose age it checked
const SETTINGS: readonly SettingId[] = ["profileExtras.enabled", "profileExtras.friends", "profileExtras.extras", "profileExtras.creator", "profileExtras.notes", "profile.idVerified", "profile.ageChecked", "profile.friendedFrom"];

/** Short numbers and a "+" for "at least", so not the core's `many`. */
const many = (n: number, one: string, more: string, plus = "") => `${short(n)}${plus} ${n === 1 && !plus ? one : more}`;

/** Roblox's own join date: marked as such, or a label that begins with it. The About text itself is not a label. */
function saysJoined(dialog: Element): boolean {
  if (dialog.querySelector('.profile-join-date,[data-testid*="join-date" i]')) return true;
  return [...dialog.querySelectorAll(".group-description-dialog-body-header,h2,h3,h4,dt,label,span")].some((e) => !e.closest("#rx-about,p") && /^\s*(join(ed)? date|date joined|joined)\b/i.test(e.textContent ?? ""));
}

// `ctx.again` repeats a lost answer, so the requests here say `retry: false`: one layer, not both
/** Has Roblox checked this person's age? false only says that nobody can tell. */
async function ageChecked(ctx: Ctx, uid: number): Promise<boolean> {
  let lost: unknown;
  for (const item of AGE_ITEMS) {
    try { if (await read(ctx, `https://inventory.roblox.com/v1/users/${uid}/items/0/${item}/is-owned`, { retry: false, maxAge: 300_000, parse: (v) => v === true })) return true; }
    catch (e) { if (!lost || passes(e)) lost = e; }
  }
  if (lost) throw lost;
  return false;
}

async function gamesLine(ctx: Ctx, uid: number): Promise<string[]> {
  const made = await pages(ctx, (cursor) => `https://games.roblox.com/v2/users/${uid}/games?accessFilter=2&limit=${PAGE}&sortOrder=Asc${cursor && `&cursor=${encodeURIComponent(cursor)}`}`, { max: MOST_GAMES / PAGE, retry: false, maxAge: 300_000, parse: (v) => { const { ids, next } = parseGameIds(v); return { items: ids, next }; } });
  if (made.error) throw made.error;
  const ids = [...new Set(made.items)], groups = Array.from({ length: Math.ceil(ids.length / PAGE) }, (_, i) => ids.slice(i * PAGE, (i + 1) * PAGE));
  if (!ids.length) return [];
  const sums = await Promise.all(groups.map((g) => read(ctx, `https://games.roblox.com/v1/games?universeIds=${g.join(",")}`, { retry: false, maxAge: 300_000, parse: parseGameStats })));
  const all = (key: "playing" | "visits") => sums.reduce((n, s) => n + s[key], 0);
  return [`${players(all("playing"))} playing now`, many(all("visits"), "visit", "visits"), many(ids.length, "game", "games", made.complete ? "" : "+")];
}

let saving: Promise<unknown> = Promise.resolve();

export const start: Start = (ctx) => {
  const whose = ctx.page.id, me = viewer();
  if (!whose) return;
  const uid: number = whose;
  const other = !!me && me !== uid, extras = (key: "friends" | "extras" | "creator" | "notes") => ctx.get("profileExtras.enabled") && ctx.get(`profileExtras.${key}`);
  pageCss(CSS);

  function fill(dialog: Element, list: () => Element | null, look: string): { update(over?: boolean): void; check(): void; box: HTMLElement } {
    const shown = new Set<Key>(), box = h("div", { id: "rx-about", hidden: true }), parts = new Map<Key, HTMLElement>();
    for (const key of Object.keys(TITLES) as Key[]) {
      const el = h("div", { "data-rx": key, hidden: true }, h("h3", { class: look }, TITLES[key]));
      if (ABOUT_FRIENDS.includes(key)) mask(el, "friends");
      parts.set(key, el); box.append(el);
    }
    let take: (() => unknown) | null = null, note: ReturnType<typeof noteBox> | null = null, held = true, waiting = 0;
    const draw = (keys: Iterable<Key>) => {
      box.hidden = false;
      if (!take) {
        const at = list(), gap = at && getComputedStyle(at).rowGap; // Roblox's own distance between sections
        if (gap && gap !== "normal") box.style.gap = gap; else box.style.gap = box.style.marginTop = "24px";
        take = ctx.place(box, { at: list, where: "last" });
      }
      for (const key of keys) void enter(parts.get(key)!);
    };
    /** What is there comes in one go, once every part has answered or after 400 ms: one by one, each would push the others down. */
    const free = () => { if (!held) return; held = false; if (shown.size) draw(shown); };
    ctx.after(400, free);
    const first = (go: () => Promise<unknown>) => {
      let mine = true;
      waiting++;
      return () => go().finally(() => { if (mine) { mine = false; if (!--waiting) free(); } });
    };
    const show = (key: Key, ...said: Child[]) => {
      const el = parts.get(key)!, body = h("div", null, ...said), old = el.children[1];
      if (shown.has(key) && old?.isEqualNode(body)) return;
      if (old) old.replaceWith(body); else el.append(body);
      const fresh = !shown.has(key);
      shown.add(key);
      if (fresh && !held) draw([key]);
    };
    const hide = (key: Key) => {
      if (!shown.delete(key)) return;
      void exit(parts.get(key)!, { remove: false }).then(() => { box.hidden = !shown.size; });
    };
    /** A lost answer is asked for again later; an answer for a part that is gone is dropped. */
    const ask = (go: (live: () => boolean) => Promise<unknown>) => (live: () => boolean) => void ctx.again(first(async () => { if (live()) await go(live); }));
    const line = (key: Key, find: () => Promise<Child>) => ({ load: ask(async (live) => { const said = await find(); if (live() && said) show(key, h("p", null, said)); }), clear: () => hide(key) });
    const known = () => insights(ctx, uid, "tc_info_boost"), more = () => insights(ctx, uid, "profile_info_boost");

    const update = pieces([
      { on: () => extras("extras"), ...line("joined", async () => {
        if (saysJoined(dialog)) return "";
        const at = obj(await account(ctx, uid))?.["created"], day = typeof at === "string" ? date(at) : "", long = day && span(Date.parse(at as string), Date.now());
        return saysJoined(dialog) ? "" : day && `${day}${long && ` (${long})`}`;
      }) },
      { on: () => other && extras("extras"), ...line("online", () => read(ctx, "https://presence.roblox.com/v1/presence/users", { body: { userIds: [uid] }, private: true, retry: false, maxAge: 20_000, parse: (v) => parseOnline(v, uid, Date.now()) })) },
      { on: () => other && extras("friends"), clear: () => hide("mutual"), load: ask(async (live) => {
        const { mutual } = await known(), rest = mutual.length - MOST_MUTUAL;
        if (!live() || !mutual.length) return;
        show("mutual", h("div", { class: "rx-list" }, mutual.slice(0, MOST_MUTUAL).map((f) => {
          const name = f.name || `#${f.id}`;
          return tip(h("a", { href: `/users/${f.id}/profile`, title: name }, h("span", { class: "rx-face", "data-letter": [...name][0]!.toUpperCase() }, picture(thumb(ctx, "users/avatar-headshot", f.id))), h("span", null, name)), "friends", name);
        })), rest > 0 && h("p", null, `and ${rest} more`));
      }) },
      { on: () => other && ctx.get("profile.friendedFrom"), ...line("origin", async () => (await known()).origin ?? (await more()).origin) },
      // one section for two settings: the name says which of them are on
      { on: () => `${other && extras("extras") ? "group" : ""}${me && ctx.get("profile.ageChecked") ? "check" : ""}`, clear: () => hide("age"), load: (live) => {
        const group = other && extras("extras"), check = ctx.get("profile.ageChecked");
        hide("age");
        ask(async () => {
          let lost: unknown, said: string | null = null;
          if (group) try { said = (await known()).ageBand; } catch (e) { lost = e; }
          if (!said && check && live() && await ageChecked(ctx, uid)) said = "Age checked by Roblox";
          if (said && live()) show("age", h("p", null, said));
          if (lost) throw lost;
        })(live);
      } },
      { on: () => other && extras("extras"), ...line("together", async () => {
        if (!(await known()).friendsSince) return null;
        const game = (await more()).playedTogether, row = game && await read(ctx, `https://games.roblox.com/v1/games?universeIds=${game}`, { retry: false, maxAge: 300_000, parse: (v) => rows(v).find((r) => id(r["id"]) === game) });
        if (!row) return null;
        const place = id(row["rootPlaceId"]), name = text(row["name"], 100);
        return place ? h("a", { href: `/games/${place}/-` }, name || "Untitled game") : name;
      }) },
      { on: () => extras("creator"), clear: () => hide("creator"), load: ask(async (live) => {
        const owned = memberships(ctx, uid, false).then((v) => parseOwned(v, uid)).then((o) => ({ o, lost: null }), (lost: unknown) => ({ o: null, lost }));
        const said = await gamesLine(ctx, uid), { o, lost } = await owned;
        if (o?.count) said.push(`owns ${many(o.count, "community", "communities")} (${many(o.members, "member", "members")})`);
        if (live() && said.length) show("creator", h("p", null, said.join(" · ")));
        if (lost) throw lost;
      }) },
      { on: () => other && extras("notes"), clear: () => { note?.flush(); note = null; hide("note"); }, load: (live) => void first(async () => {
        if (!me) return;
        await saving; // the box before this one may still be saving
        try {
          const now = await readNote(me, uid);
          if (!live()) return;
          const mine = note = noteBox(me, uid, now, (typed, over) => {
            const run = saveNote(me, uid, typed, over).catch((e: unknown) => {
              if (e instanceof Newer || note !== mine) { // any other text an open box still has, and tries again itself
                keep(me, uid, typed, over);
                toast({ text: typed ? "Your private note is not saved. About on this profile keeps your text until you reload or close the page." : "Your private note is not removed. Try again in About on this profile.", kind: "bad" });
              }
              throw e;
            });
            saving = run.catch(() => {});
            return run;
          });
          show("note", mine.el);
        } catch { if (live()) show("note", h("p", null, "Your notes can't be read right now. They are not changed.")); }
      })() },
      { on: () => !!me && ctx.get("profile.idVerified"), clear: () => { parts.get("verified")!.removeAttribute("id"); hide("verified"); }, load: ask(async (live) => {
        const yes = await read(ctx, `https://apis.roblox.com/talent/v1/users/verification?userIds=${uid}`, { retry: false, maxAge: 300_000, parse: (v) => parseVerified(v, uid) });
        if (!live() || yes === null) return;
        parts.get("verified")!.id = "rx-idv";
        show("verified", h("p", yes ? { class: "rx-idv-on" } : null, yes ? "ID verified" : "Not ID verified"));
      }) },
    ]);
    return { box, check: () => { if (shown.has("joined") && saysJoined(dialog)) hide("joined"); }, update: (over) => { update(over); if (over) void take?.(); } };
  }

  // Roblox builds the dialog new every time, and may fill it in steps: we stay as long as one of its titles does
  const open = new Map<Element, { heads: Set<Element>; it: ReturnType<typeof fill> }>();
  ctx.each(ABOUT_HEAD, (head) => {
    const dialog = head.closest(".foundation-web-dialog-content");
    if (!dialog || head.closest("#rx-about")) return;
    let d = open.get(dialog);
    if (!d) {
      const heads = new Set<Element>([head]);
      open.set(dialog, d = { heads, it: fill(dialog, () => [...heads].find((e) => e.isConnected)?.parentElement?.parentElement ?? null, head.className) });
      d.it.update();
    }
    d.heads.add(head); d.it.check();
    const mine = d;
    return () => { mine.heads.delete(head); if (!mine.heads.size) { open.delete(dialog); mine.it.update(true); } };
  });
  ctx.watch(SETTINGS, () => { for (const d of open.values()) d.it.update(); });
};
