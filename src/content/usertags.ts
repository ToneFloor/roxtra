// User tag chips under the display name on /users/{id}/profile. Public Roblox data only, one lookup per player per day
// (cached), nothing is fetched until the header exists. Chips go in their own row inside the header's name column,
// so a long name or many chips can never push the buttons around.
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { rbx } from "../shared/api";
import {
  BEST_ID, TITLE_MAX, cleanTitle, computeTags, isBest, normalizeCats, parseHeaderRelation, setTitle, titleOf, toggleAssign,
  type CategoryState, type Facts, type TagKind, type TagToggles,
} from "../shared/usertags";
import { catsKey, factsOf, loadCache, loadCats, resolveFacts, saveCats, updateCats, type Want } from "../shared/usertagsApi";
import { TAG_CSS, categoryMenu, chip } from "../shared/usertagsUi";
import { viewerId } from "../shared/session";
import { icon } from "../shared/icons";

// Best friend toggle + Title next to "+ Category" (friends.categorize / friends.titles). Same tag geometry (theme.ts); "on" uses the heart tone.
const FC_PROFILE_CSS = `
#rx-tags .rx-fc-pbest.rx-on{border-style:solid;border-color:color-mix(in srgb,var(--rx-neg) 45%,transparent);color:var(--rx-neg)!important}
#rx-tags .rx-fc-pbest svg{flex:none}
#rx-tags .rx-fc-ptitle.rx-on{border-style:solid;font-weight:400!important;max-width:220px;overflow:hidden;text-overflow:ellipsis}
#rx-tags button.rx-utag{font-family:var(--rx-font);font-size:12px;margin:0}
#rx-tags .rx-fc-ptin{box-sizing:border-box;height:calc(1em + 8px);width:150px;margin:0;padding:0 9px;border-radius:99px;border:1px solid var(--rx-line-strong);background:var(--rx-surface-0);color:var(--rx-text-strong);font:400 12px var(--rx-font)}`;

const uid = Number(/\/users\/(\d+)\//.exec(location.pathname)?.[1] ?? 0);
// On a profile only these chips show: Roblox already has the Verified badge and the Friends button, and the profileExtras pills
// show joined date and mutual friends. Verified / New / Veteran / mutual stay in the friend requests panel (content/friends.ts).
const KINDS: TagKind[] = ["staff", "star", "banned", "custom"];
const OFF: TagKind[] = ["verified", "new", "veteran", "mutual"]; // computeTags treats a missing toggle as on: say off

async function main() {
  const s = await loadSettings();
  if (!s["tags.profile"] || !uid) return;
  const on: TagToggles = { ...Object.fromEntries(OFF.map((k) => [k, false])), ...Object.fromEntries(KINDS.map((k) => [k, s[`tags.${k}`] !== false])) };
  // The profile header is rendered by React after load. Its stable bits: .user-profile-header-info, and the
  // "@username" line (.stylistic-alts-username) right under the display name.
  const handle = await waitFor<HTMLElement>(".user-profile-header .stylistic-alts-username", 15_000);
  const anchor = handle?.parentElement;
  if (!anchor?.parentElement) return;
  injectStyle("roxtra-tags", TAG_CSS);

  const row = h("div", { class: "rx-utags", id: "rx-tags" });
  anchor.after(row);

  const want: Want = {
    profile: false,
    groups: !!(on.staff || on.star),
    account: on.banned ? "single" : false,
  };
  const viewer = await viewerId(); // categories belong to the signed-in account; logged out: none shown, none saved
  const fcOn = s["friends.categorize"] !== false && !!viewer && viewer !== uid, titlesOn = s["friends.titles"] !== false;
  let cats: CategoryState = (on.custom || fcOn) && viewer ? await loadCats(viewer) : { defs: [], assign: {} };
  let relation: Pick<Facts, "friend" | "mutual"> = {};
  let editing = false; // the Title field is open: a redraw must not take it away
  if (fcOn) { injectStyle("rx-fc-prof", FC_PROFILE_CSS); const ck = catsKey(viewer); chrome.storage.onChanged.addListener((ch, a) => { if (a === "local" && ck && ch[ck]) { cats = normalizeCats(ch[ck].newValue); if (!editing) void draw(); } }); }

  /** Best friend toggle + Title (friends only; also shown when you already gave this player one). Same store as the Friends page and Home. */
  const friendControls = (): HTMLElement[] => {
    if (!fcOn || !viewer || (relation.friend !== true && !isBest(cats, uid) && !titleOf(cats, uid))) return [];
    const best = isBest(cats, uid);
    const heart = h("button", { type: "button", class: `rx-utag rx-utag-btn rx-fc-pbest${best ? " rx-on" : ""}`, "aria-pressed": String(best), title: best ? "Remove from your Best friends" : "Mark as a Best friend (stored on this device only)" },
      icon(best ? "heart-filled" : "heart", 12), "Best friend");
    heart.addEventListener("click", async () => { const n = await updateCats(viewer, (c) => toggleAssign(c, uid, BEST_ID)); if (n) cats = n; await draw(); row.querySelector<HTMLElement>(".rx-fc-pbest")?.focus(); });
    if (!titlesOn) return [heart];
    const t = titleOf(cats, uid);
    const tb = h("button", { type: "button", class: `rx-utag rx-utag-btn rx-fc-ptitle${t ? " rx-on" : ""}`, title: t ? "Edit the title you gave this friend" : "Give this friend a short title, e.g. brother (stored on this device only)" }, t || "+ Title");
    tb.addEventListener("click", () => {
      editing = true;
      const inp = h("input", { type: "text", class: "rx-fc-ptin", maxlength: TITLE_MAX * 2, value: t, placeholder: "e.g. brother", "aria-label": "Title for this friend", autocomplete: "off", spellcheck: "false" });
      let done = false;
      const finish = async (save: boolean) => {
        if (done) return; done = true; editing = false;
        if (save && cleanTitle(inp.value) !== t) { const n = await updateCats(viewer, (c) => setTitle(c, uid, inp.value)); if (n) cats = n; }
        await draw(); row.querySelector<HTMLElement>(".rx-fc-ptitle")?.focus();
      };
      inp.addEventListener("input", () => { if ([...inp.value].length > TITLE_MAX) inp.value = [...inp.value].slice(0, TITLE_MAX).join(""); });
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); void finish(true); } else if (e.key === "Escape") { e.preventDefault(); void finish(false); } });
      inp.addEventListener("blur", () => { void finish(true); });
      tb.replaceWith(inp);
      inp.focus(); inp.select();
    });
    return [heart, tb];
  };

  const draw = async () => {
    const f: Facts = { ...factsOf(await loadCache(), uid), ...relation };
    const tags = computeTags(f, { now: Date.now(), on, cats });
    const kids: HTMLElement[] = tags.map(chip);
    if (on.custom && viewer) {
      const btn = h("span", { class: "rx-utag rx-utag-btn", title: "Put this player in one of your own categories (Family, Duo...). Stored on this device only.", role: "button", tabindex: "0",
        onclick: () => categoryMenu(btn, uid, () => cats, (n) => { cats = n; void saveCats(viewer, n); void draw(); }) }, "+ Category");
      kids.push(btn);
    }
    if (editing) return;
    row.replaceChildren(...kids, ...friendControls());
  };

  await draw(); // saved categories show immediately
  const jobs: Promise<unknown>[] = [resolveFacts([uid], want, () => { void draw(); })];
  if (fcOn && (await viewerId()) != null) {
    // Friend status decides whether the Best friend / Title buttons show. Logged-in only: Roblox leaves it empty for visitors, so the call is skipped for them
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
