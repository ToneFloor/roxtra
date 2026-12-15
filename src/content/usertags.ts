// User tag chips under the display name on /users/{id}/profile. Public Roblox data only, one lookup per player per day
// (cached), nothing is fetched until the header exists. Chips go in their own row inside the header's name column,
// so a long name or many chips can never push the buttons around.
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { rbx } from "../shared/api";
import { computeTags, parseHeaderRelation, type CategoryState, type Facts, type TagKind, type TagToggles } from "../shared/usertags";
import { factsOf, loadCache, loadCats, resolveFacts, saveCats, type Want } from "../shared/usertagsApi";
import { TAG_CSS, categoryMenu, chip } from "../shared/usertagsUi";
import { viewerId } from "../shared/session";

const uid = Number(/\/users\/(\d+)\//.exec(location.pathname)?.[1] ?? 0);
const KINDS: TagKind[] = ["staff", "star", "verified", "plus", "banned", "new", "veteran", "friend", "mutual", "custom"];

async function main() {
  const s = await loadSettings();
  if (!s["tags.profile"] || !uid) return;
  const on: TagToggles = Object.fromEntries(KINDS.map((k) => [k, s[`tags.${k}`] !== false]));
  // The profile header is rendered by React after load. Its stable bits: .user-profile-header-info, and the
  // "@username" line (.stylistic-alts-username) right under the display name.
  const handle = await waitFor<HTMLElement>(".user-profile-header .stylistic-alts-username", 15_000);
  const anchor = handle?.parentElement;
  if (!anchor?.parentElement) return;
  injectStyle("roxtra-tags", TAG_CSS);

  const row = h("div", { class: "rx-utags", id: "rx-tags" });
  anchor.after(row);

  const want: Want = {
    profile: !!(on.verified || on.plus),
    groups: !!(on.staff || on.star),
    account: on.new || on.veteran || on.banned ? "single" : false,
  };
  const viewer = await viewerId(); // categories belong to the signed-in account; logged out: none shown, none saved
  let cats: CategoryState = on.custom && viewer ? await loadCats(viewer) : { defs: [], assign: {} };
  let relation: Pick<Facts, "friend" | "mutual"> = {};

  const draw = async () => {
    const f: Facts = { ...factsOf(await loadCache(), uid), ...relation };
    const tags = computeTags(f, { now: Date.now(), on, cats });
    const kids: HTMLElement[] = tags.map(chip);
    if (on.custom && viewer) {
      const btn = h("span", { class: "rx-utag rx-utag-btn", title: "Put this player in one of your own categories (Family, Best friend...). Stored on this device only.", role: "button", tabindex: "0",
        onclick: () => categoryMenu(btn, uid, () => cats, (n) => { cats = n; void saveCats(viewer, n); void draw(); }) }, "+ Category");
      kids.push(btn);
    }
    row.replaceChildren(...kids);
  };

  await draw(); // saved categories show immediately
  const jobs: Promise<unknown>[] = [resolveFacts([uid], want, () => { void draw(); })];
  if ((on.friend || on.mutual) && (await viewerId()) != null) {
    // Logged-in only: Roblox leaves friend status / mutual count empty for visitors, so the call is skipped for them
    // (viewerId is shared/session.ts: the meta tag, or the one per-page answer the other profile bundles also use).
    jobs.push(rbx<{ profiles?: Record<string, { components?: { UserProfileHeader?: unknown } }> }>(
      "https://apis.roblox.com/profile-platform-api/v1/profiles/batch/get",
      { method: "POST", ttl: 300_000, retry429: false, body: { profileType: "User", profileIds: [String(uid)], components: [{ component: "UserProfileHeader" }] } })
      .then((r) => {
        const rel = parseHeaderRelation(r.profiles?.[String(uid)]?.components?.UserProfileHeader);
        relation = { friend: rel.friend ?? undefined, mutual: rel.mutual ?? undefined };
      }).catch(() => { /* leave unknown */ }));
  }
  await Promise.allSettled(jobs);
  await draw();
}

void main();
