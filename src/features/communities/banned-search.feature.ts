// Roblox's People search leaves banned players out. When the search is exactly a username or an id, and Roblox says that account is banned, its card goes first.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { passes } from "../../core/again";
import { read } from "../../core/net";
import { enter, pageCss } from "../../ui";
import { bannedPicture } from "../profile/public";
import { accountNamed, keywordOf, lookupPlan, type Account } from "./banned";
import { account } from "./banned-api";
import { listed } from "./parse";
import { bannedProfilePath } from "./public";

const APP = "#react-player-search-web-app", GRID = `${APP} .player-search-results-grid`;
export const feature: Feature = { on: "search.bannedUsers", pages: ["search"], when: { near: APP } };

export const start: Start = (ctx) => {
  let turn = 0, card: ReturnType<typeof put> | null = null, last = "";
  const follow = () => {
    const text = /\/search\/users\/?$/i.test(location.pathname) ? keywordOf(location.search) : "";
    if (text === last) return;
    last = text; card?.out(); card = null;
    const mine = ++turn;
    if (text) void ctx.again(async () => { const who = mine === turn && await find(ctx, text); if (who && mine === turn && !ctx.signal.aborted) card = put(ctx, who); });
  };
  ctx.each(GRID, () => card?.seat()); // the results came after our card
  ctx.url(follow); follow(); // a new search does not always load a new page
};

async function find(ctx: Ctx, text: string): Promise<Account | null> {
  let lost: unknown = null;
  const no = (e: unknown) => { if (passes(e)) lost = e; return null; };
  const { username, id } = lookupPlan(text);
  const named = username && await read(ctx, "https://users.roblox.com/v1/usernames/users", { body: { usernames: [username], excludeBannedUsers: false }, maxAge: 300_000, retry: false, parse: (r) => accountNamed(listed(r), username) }).catch(no);
  for (const uid of new Set([named, id])) {
    const who = uid ? await account(ctx, uid).catch(no) : null;
    if (who?.banned) return who;
  }
  if (lost) throw lost;
  return null;
}

/** Roblox's own card markup, so it looks and behaves like its neighbours. */
function put(ctx: Ctx, who: Account): { seat(): void; out(): void } {
  pageCss(`#rx-sb-card .rx-sb-chip{flex:none;padding:0 7px;border-radius:var(--rx-r1);font-size:12px;font-weight:600;line-height:20px;background:var(--rx-neg-soft);color:var(--rx-neg)}#rx-sb-card .rx-sb-pic{background:var(--rx-surface-3)}
#rx-sb-card img{object-fit:cover;object-view-box:inset(11.9% 28.3% 44.6% 28.3%)}#rx-sb-card.rx-sb-alone{max-width:320px}`);
  const pic = h("span", { class: "thumbnail-2d-container height-full width-full rx-sb-pic" });
  const card = h("article", { id: "rx-sb-card", class: "player-search-card relative flex width-full min-height-2000 flex-col bg-surface-100 radius-medium", "data-testid": `player-card-${who.id}`, "data-rx-banned": "1" },
    h("div", { class: "player-search-card-body relative flex width-full grow items-start gap-large padding-large" }, h("span", { class: "player-search-avatar shrink-0" }, h("span", { class: "player-search-avatar-clip" }, pic)),
      h("div", { class: "player-search-card-caption flex flex-col justify-start gap-xsmall" },
        h("div", { class: "flex min-width-0 items-center gap-small" }, h("div", { class: "player-search-card-name flex items-center gap-xxsmall text-body-large content-emphasis" }, h("a", { class: "player-search-profile-link min-width-0 text-truncate-end", href: `https://www.roblox.com${bannedProfilePath(who.id)}` }, who.displayName)),
          h("span", { class: "rx-sb-chip", title: "Roblox banned this account. ROXTRA found it by its exact username or ID." }, "Banned")),
        h("p", { class: "text-body-small content-muted" }, `@${who.name}`))));
  void bannedPicture(ctx, who.id).then((src) => { if (src) pic.append(h("img", { class: "height-full width-full object-cover", src, alt: who.name })); });

  // first in Roblox's results, or alone at the top when Roblox found nobody
  const grid = () => document.querySelector<HTMLElement>(GRID), first = () => { const g = grid(); card.classList.toggle("rx-sb-alone", !g); return g ?? document.querySelector<HTMLElement>(`${APP}>*`); };
  const out = ctx.place(card, { at: first, where: "first" });
  void enter(card);
  return { seat() { const g = grid(); if (g && first() === g && card.parentElement !== g) g.prepend(card); }, out() { void out(); } };
}
