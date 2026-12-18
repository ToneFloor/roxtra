// Banned users in Roblox's People search (setting search.bannedUsers). NOT a content script: an ES module that the always-on
// hook (content/powersearch.ts) import()s on /search/users only.
// Roblox's People search leaves banned accounts out. When the search text is an exact username (POST users/v1/usernames/users
// with excludeBannedUsers:false) or a user id, ONE users GET says whether that account is banned. Only then a card in Roblox's
// own result markup (recorded live logged out, 2026-12-17: div.player-search-results-grid > article.player-search-card, see
// docs/port/specs/live-selectors.md) goes first in the grid, with the real name, a Banned chip and the picture rebuilt by
// revealApi (Roblox serves a placeholder for banned accounts), linking to ROXTRA's banned profile page.
// The grid is React's: our card is put back if a re-render drops it (childList observer on the results column only, stops after 20 s).
import { h, injectStyle, waitFor } from "../shared/dom";
import { getUser, rbx } from "../shared/api";
import { revealImage } from "../shared/revealApi";
import { bannedProfilePath } from "../shared/banned";
import { keywordOf, lookupPlan, parseUserReply, parseUsernameLookup, type Account } from "../shared/navSuggest";

const CSS = `
#rx-sb-card .rx-sb-chip{flex:none;font-size:12px;font-weight:600;line-height:18px;padding:0 8px;border-radius:999px;background:var(--rx-neg-soft);color:var(--rx-neg);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--rx-neg) 35%,transparent)}
#rx-sb-card .rx-sb-pic{background:var(--rx-surface-3)}
#rx-sb-card img{object-fit:cover;object-view-box:inset(11.9% 28.3% 44.6% 28.3%)}
`;

/** The banned account this search names exactly, or null (not banned, not found, or a lookup failed). */
async function bannedMatch(keyword: string): Promise<Account | null> {
  const plan = lookupPlan(keyword);
  const ids: number[] = [];
  if (plan.username) {
    const acc = parseUsernameLookup(await rbx<unknown>("https://users.roblox.com/v1/usernames/users",
      { method: "POST", body: { usernames: [plan.username], excludeBannedUsers: false }, ttl: 300_000, retry429: false }).catch(() => null), plan.username);
    if (acc) ids.push(acc.id);
  }
  if (plan.id && !ids.includes(plan.id)) ids.push(plan.id);
  for (const id of ids) {
    const u = parseUserReply(await getUser(id).catch(() => null), id);
    if (u?.banned) return u;
  }
  return null;
}

function card(a: Account): HTMLElement {
  const href = `https://www.roblox.com${bannedProfilePath(a.id)}`;
  const pic = h("span", { class: "thumbnail-2d-container height-full width-full rx-sb-pic" });
  void revealImage(a.id).then((u) => { if (u) pic.append(h("img", { class: "height-full width-full object-cover", src: u, alt: a.name })); });
  return h("article", { id: "rx-sb-card", class: "player-search-card relative flex width-full min-height-2000 flex-col bg-surface-100 radius-medium", "data-testid": `player-card-${a.id}`, "data-rx-banned": "1" },
    h("div", { class: "player-search-card-body relative flex width-full grow items-start gap-large padding-large" },
      h("span", { class: "player-search-avatar shrink-0" }, h("span", { class: "player-search-avatar-clip" }, pic)),
      h("div", { class: "player-search-card-caption flex flex-col justify-start gap-xsmall" },
        h("div", { class: "flex min-width-0 items-center gap-small" },
          h("div", { class: "player-search-card-name flex items-center gap-xxsmall text-body-large content-emphasis" },
            h("a", { class: "player-search-profile-link min-width-0 text-truncate-end", href }, a.displayName)),
          h("span", { class: "rx-sb-chip", title: "Roblox banned this account. ROXTRA found it by its exact username or id." }, "Banned")),
        h("p", { class: "text-body-small content-muted" }, `@${a.name}`))));
}

async function main() {
  const keyword = keywordOf(location.search);
  if (!keyword) return;
  const [acc, grid] = await Promise.all([bannedMatch(keyword), waitFor<HTMLElement>("#react-player-search-web-app", 15_000)]);
  if (!acc || !grid) return;
  injectStyle("rx-sb-style", CSS);
  const el = card(acc);
  // First in Roblox's results grid; with no grid (Roblox found nobody) a grid of our own at the top of the results column.
  const place = () => {
    const list = grid.querySelector<HTMLElement>(".player-search-results-grid:not([data-rx-sb-grid])");
    if (list) {
      if (list.firstElementChild === el) return;
      const own = el.parentElement?.matches("[data-rx-sb-grid]") ? el.parentElement : null;
      list.prepend(el); own?.remove(); return;
    }
    if (el.isConnected) return;
    const col = grid.firstElementChild;
    if (col) col.prepend(h("div", { class: "player-search-results-grid", "data-rx-sb-grid": "1" }, el));
  };
  place();
  const mo = new MutationObserver(place);
  mo.observe(grid, { childList: true, subtree: true });
  setTimeout(() => mo.disconnect(), 20_000);
}

void main();
