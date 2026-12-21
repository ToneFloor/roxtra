// More profile details, ported from RoValra (lazy module content/profilemore-ui.js, imported by pages/profile.ts while one of
// its switches is on). Read-only: every request below is a GET or a read-only POST, nothing on the account changes.
//   profile.socialLinks    - the player's social links (Roblox's own profile-platform About component) under the bio / "more" button
//   profile.followsYou     - a "Follows you" chip after the @username (one following-exists read, logged in, never on your own profile)
//   profile.idVerified     - "ID verified" / "Not ID verified" in Roblox's About dialog (one talent read, only when the dialog opens)
//   profile.ageChecked     - "Age checked" / "No age check found" in About (two is-owned reads on Roblox's age-check reward items)
//   profile.communityRoles - the player's role under each community tile on their profile (one groups/roles read, shared with profileextras)
// Adapted from RoValra (GPL-3.0) src/content/features/profile/socialLinks.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/features/profile/header/followsYou.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/features/profile/header/idVerificationBadge.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/features/profile/header/ageVerificationBadge.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/features/profile/grouprole.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Differences: no XHR interception (one profile-platform read of our own instead of RoValra's page-world hook), no RoValra art (Roblox's
// own icon font and utility classes), no join dates (Roblox does not publish them), React re-renders are healed for 20 s only.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor, watchList } from "../shared/dom";
import { rbx } from "../shared/api";
import { viewerId } from "../shared/session";
import { AGE_CHECK_ITEMS, ageChecked } from "../shared/rovalraAvcr";
import { communityIdFromHref, parseFollowsYou, parseSocialLinks, parseVerification, roleNames, type SocialLink } from "../shared/profileMore";

const MORE = ".profile-platform-container .more-btn";
const USERNAME = ".user-profile-header-info .stylistic-alts-username";
const DIALOG_HEAD = ".foundation-web-dialog-content .group-description-dialog-body-header";
const TILE = '#collection-carousel-item a[href*="/communities/"],#collection-carousel-item a[href*="/groups/"],[class*="-carouselItem"] .base-tile a[href*="/communities/"]';
const HEAL_MS = 20_000;

const CSS = `
.rx-social{display:flex;flex-direction:column;gap:8px;margin-top:10px}
.rx-social>div{display:flex;flex-wrap:wrap;gap:8px}
.rx-social>span{color:var(--rx-text-strong);font:700 16px/1.3 var(--rx-font)}
.rx-social a.rx-sl{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:var(--rx-pill);background:var(--rx-surface-3);color:var(--rx-text-strong)!important;font:600 13px/1 var(--rx-font);text-decoration:none!important;max-width:240px}
.rx-social a.rx-sl:hover{background:var(--rx-hover)}
.rx-social a.rx-sl>span:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-social .icon{flex:none;width:16px;height:16px}
.rx-follows{display:inline-flex;align-items:center;margin-left:8px;padding:2px 8px;border-radius:var(--rx-pill);background:var(--rx-surface-3);color:var(--rx-text-muted);font:600 12px/16px var(--rx-font);white-space:nowrap;vertical-align:middle}
.rx-crole{display:block;margin-top:2px;color:var(--rx-text-muted);font-size:12px;line-height:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-idv .rx-idv-on{color:var(--rx-pos)}
`;

const uid = Number(/\/users\/(\d+)\//.exec(location.pathname)?.[1] ?? 0);

/** Keep `node` where `place` puts it while React may still rebuild the header (20 s), then stop watching. */
function heal(root: Element, place: () => void) {
  place();
  const mo = watchList(root, place, 50);
  setTimeout(() => mo.disconnect(), HEAL_MS);
}

function socialBlock(links: SocialLink[]): HTMLElement {
  return h("div", { class: "rx-social", "data-rx": "social" },
    h("span", { class: "group-description-dialog-body-header text-heading-small block" }, "Social links"),
    h("div", null, links.map((l) => h("a", { class: "rx-sl", href: l.url, target: "_blank", rel: "noopener noreferrer nofollow", title: l.url },
      l.icon ? h("span", { class: `icon ${l.icon}`, "aria-hidden": "true" }) : null, h("span", null, l.label)))));
}

async function socialLinks() {
  // About (with socialLinks) is only sent to signed-in viewers: no request while logged out
  const r = await rbx<unknown>("https://apis.roblox.com/profile-platform-api/v1/profiles/get", {
    method: "POST", ttl: 300_000, retry429: false,
    body: { profileId: String(uid), profileType: "User", components: [{ component: "About" }], includeComponentOrdering: false },
  }).catch(() => null);
  const links = parseSocialLinks(r);
  if (!links.length) return;
  const more = await waitFor(MORE, 10_000);
  const root = more?.closest(".profile-platform-container");
  if (!root) return;
  const block = socialBlock(links);
  heal(root, () => {
    const btn = root.querySelector(MORE);
    if (btn && btn.nextElementSibling !== block) btn.after(block);
  });
}

async function followsYou() {
  const r = await rbx<unknown>("https://friends.roblox.com/v1/user/following-exists", {
    method: "POST", body: { targetUserIds: [uid] }, ttl: 120_000, private: true, retry429: false,
  }).catch(() => null);
  if (parseFollowsYou(r, uid) !== true) return;
  const name = await waitFor(USERNAME, 10_000);
  const root = name?.closest(".profile-platform-container") ?? name?.parentElement?.parentElement;
  if (!root) return;
  const chip = h("span", { class: "rx-follows", "data-rx": "follows", title: "This player follows you" }, "Follows you");
  heal(root, () => {
    const n = root.querySelector(USERNAME);
    if (n && n.nextElementSibling !== chip) n.after(chip);
  });
}

function idVerification() {
  let answer: Promise<boolean | null> | undefined;
  // Roblox builds the About dialog anew on every "more" click; our section goes last in it (after profileextras' #rx-about)
  document.addEventListener("click", async (e) => {
    if (!(e.target as Element | null)?.closest?.(MORE)) return;
    answer ??= rbx<unknown>(`https://apis.roblox.com/talent/v1/users/verification?userIds=${uid}`, { ttl: 600_000, retry429: false })
      .then((r) => parseVerification(r, uid)).catch(() => null);
    const [head, v] = await Promise.all([waitFor(DIALOG_HEAD, 5000), answer]);
    const host = head?.parentElement?.parentElement;
    if (v == null || !host?.isConnected || document.getElementById("rx-idv")) return;
    host.append(h("div", { id: "rx-idv", class: "gap-small flex flex-col" },
      h("h3", { class: "group-description-dialog-body-header text-heading-small block", style: { margin: "0" } }, "ID verification"),
      h("div", { class: `text-body-medium ${v ? "rx-idv-on" : ""}` }, v ? "ID verified" : "Not ID verified")));
  }, true);
}

function ageCheck() {
  let answer: Promise<boolean | null> | undefined;
  document.addEventListener("click", async (e) => {
    if (!(e.target as Element | null)?.closest?.(MORE)) return;
    answer ??= Promise.all(AGE_CHECK_ITEMS.map((id) => rbx<unknown>(`https://inventory.roblox.com/v1/users/${uid}/items/0/${id}/is-owned`, { ttl: 600_000, retry429: false })
      .catch(() => null))).then(ageChecked);
    const [head, v] = await Promise.all([waitFor(DIALOG_HEAD, 5000), answer]);
    const host = head?.parentElement?.parentElement;
    if (v == null || !host?.isConnected || document.getElementById("rx-age-check")) return;
    host.append(h("div", { id: "rx-age-check", class: "gap-small flex flex-col" },
      h("h3", { class: "group-description-dialog-body-header text-heading-small block", style: { margin: "0" } }, "Age check"),
      h("div", { class: "text-body-medium", title: v ? "This player owns Roblox's age check reward" : "They may have removed the reward item, so this can be wrong" }, v ? "Age checked" : "No age check found")));
  }, true);
}

async function communityRoles() {
  const first = await waitFor(TILE, 15_000);
  if (!first) return;
  const roles = roleNames(await rbx<unknown>(`https://groups.roblox.com/v1/users/${uid}/groups/roles?includeLocked=true`, { ttl: 300_000 }).catch(() => null));
  if (!roles.size) return;
  const mark = () => {
    for (const a of document.querySelectorAll<HTMLAnchorElement>(TILE)) {
      if (a.querySelector(".rx-crole,.user-community-role")) continue; // ours, or RoSeal's
      const role = roles.get(communityIdFromHref(a.getAttribute("href")) ?? 0);
      if (!role) continue;
      const meta = a.querySelector(".base-tile-metadata > div") ?? a.querySelector(".base-tile-metadata") ?? a;
      meta.append(h("span", { class: "rx-crole", title: `Their role: ${role}` }, role));
    }
  };
  const box = first.closest(".profile-communities,[class*='-carousel']")?.parentElement ?? document.body;
  mark();
  watchList(box, mark, 150); // the carousel draws more tiles as it scrolls
}

async function main() {
  if (!uid) return;
  const s: Settings = await loadSettings();
  injectStyle("roxtra-profilemore", CSS);
  const me = await viewerId();
  const other = me != null && me !== uid;
  if (s["profile.socialLinks"] && me != null) void socialLinks();
  if (s["profile.followsYou"] && other) void followsYou();
  if (s["profile.idVerified"] && me != null) idVerification();
  if (s["profile.ageChecked"] && me != null) ageCheck();
  if (s["profile.communityRoles"]) void communityRoles();
}

void main();
