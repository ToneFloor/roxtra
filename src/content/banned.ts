// Banned-user profile. Roblox 302s a banned user's profile to /request-error, so this script has two jobs:
//  1. on /request-error: if the background saw a profile navigation just before, one users API call decides
//     whether that user is banned; if so, go to Roxtra's own route /banned-users/<id>/profile.
//  2. on /banned-users/<id>/profile (Roblox serves a plain 404 shell there, URL stays): replace the error with
//     name, joined date, a Banned tag, Currently Wearing (3D model rendered by Roblox from the item list when the viewer is logged in, see
//     content/avatar3d.ts; below it one row of worn items), Friends, Groups (lazy content/bannedPanel.ts) and games.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { getAvatar, getUser, rbx, type AvatarAsset } from "../shared/api";
import { AVATAR_CSS, bodyColorRow } from "../shared/avatarView";
import { AVATAR3D_CSS, Avatar3dError, failNote, mountAvatar3d } from "./avatar3d";
import {
  bannedPathUserId, bannedProfilePath, compactCount, freshVisit, gameCards, isBannedUser, joinedLabel,
  normalProfilePath, type GameCard, type GameIn, type VisitRecord,
} from "../shared/banned";

const CSS = `${AVATAR_CSS}${AVATAR3D_CSS}
#rx-banned{max-width:970px;margin:0 auto;padding:20px 12px 40px;color:var(--rx-text);font:14px/1.4 var(--rx-font)}
#rx-banned h1{margin:0;font-size:28px;font-weight:800;color:var(--rx-text-strong)}
#rx-banned h2{margin:0;font-size:20px;font-weight:700;color:var(--rx-text-strong)}
#rx-banned .rx-card{background:var(--rx-surface-1);border-radius:var(--rx-r3);padding:18px 20px;margin-bottom:16px}
#rx-banned .rx-head{display:flex;gap:18px;align-items:center;flex-wrap:wrap}
#rx-banned .rx-ph{width:96px;height:96px;border-radius:var(--rx-r3);background:var(--rx-surface-3);display:flex;align-items:center;justify-content:center;font-size:40px;font-weight:800;opacity:.7}
#rx-banned .rx-who{min-width:0;flex:1}
#rx-banned .rx-sub{opacity:.75;margin-top:2px}
#rx-banned .rx-tags{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;align-items:center}
#rx-banned .rx-banned-tag{display:inline-block;font-size:12px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;padding:3px 10px;border-radius:999px;background:var(--rx-neg);color:var(--rx-on-neg)}
#rx-banned .rx-desc{margin-top:10px;white-space:pre-wrap;word-break:break-word;opacity:.9}
#rx-banned .rx-top{display:flex;flex-wrap:wrap;gap:10px 14px;align-items:center;margin-bottom:6px}
#rx-banned .rx-spacer{flex:1}
#rx-banned .rx-note{font-size:12px;color:var(--rx-text-muted);margin-bottom:12px}
#rx-banned .rx-btn{cursor:pointer;border:1px solid var(--rx-line-strong);background:var(--rx-surface-2);color:inherit;border-radius:var(--rx-r3);padding:5px 12px;font:600 13px var(--rx-font)}
#rx-banned .rx-btn:hover{border-color:var(--rx-emph)}
#rx-banned .rx-msg{padding:14px 0;opacity:.7}
#rx-banned .rx-games{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;margin-top:10px}
#rx-banned .rx-game{display:block;text-decoration:none!important;color:inherit!important;min-width:0}
#rx-banned .rx-game:hover .rx-imgwrap{outline:2px solid var(--rx-emph)}
#rx-banned .rx-visits{font-size:12px;color:var(--rx-text-muted);margin-top:1px}
`;

const sendVisitQuery = (): Promise<VisitRecord | null> =>
  new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage({ type: "rx-take-profile-visit" }, (r) => {
        void chrome.runtime.lastError; // worker asleep/unavailable → treat as "no record"
        resolve((r as VisitRecord | null) ?? null);
      });
    } catch { resolve(null); }
  });

// ── Job 1: /request-error → /banned-users/<id>/profile ───────────────────────
async function maybeRedirect() {
  const uid = freshVisit(await sendVisitQuery(), Date.now());
  if (!uid) return;
  const user = await getUser(uid).catch(() => null);
  if (isBannedUser(user)) location.replace(bannedProfilePath(uid));
}

// ── Job 2: the page ──────────────────────────────────────────────────────────
type GameIcon = { data: { targetId: number; state: string; imageUrl: string | null }[] };

function gameTile(g: GameCard, icons: Map<number, string>): HTMLElement {
  const img = h("img", { class: "rx-img", alt: "", decoding: "async", loading: "lazy" });
  const url = icons.get(g.universeId);
  if (url) img.src = url;
  return h("a", { class: "rx-game", href: `https://www.roblox.com/games/${g.placeId}`, title: g.name },
    h("div", { class: "rx-imgwrap" }, img), h("div", { class: "rx-name" }, g.name),
    h("div", { class: "rx-visits" }, `${compactCount(g.visits)} visits`));
}

async function gamesSection(uid: number): Promise<HTMLElement> {
  const wrap = h("div", { class: "rx-card" }, h("h2", null, "Games"), h("div", { class: "rx-msg" }, "Loading…"));
  const msg = wrap.querySelector<HTMLElement>(".rx-msg")!;
  try {
    const r = await rbx<{ data: GameIn[] }>(`https://games.roblox.com/v2/users/${uid}/games?accessFilter=Public&limit=50`, { ttl: 300_000 });
    const cards = gameCards(r.data);
    if (!cards.length) { msg.textContent = "No public games."; return wrap; }
    wrap.querySelector("h2")!.textContent = `Games (${cards.length})`;
    const ids = cards.map((c) => c.universeId).join(",");
    const ic = await rbx<GameIcon>(`https://thumbnails.roblox.com/v1/games/icons?universeIds=${ids}&returnPolicy=PlaceHolder&size=150x150&format=Webp`, { ttl: 300_000 })
      .catch(() => ({ data: [] } as GameIcon));
    const icons = new Map(ic.data.filter((d) => d.state === "Completed" && d.imageUrl).map((d) => [d.targetId, d.imageUrl!]));
    msg.replaceWith(h("div", { class: "rx-games" }, cards.map((c) => gameTile(c, icons))));
  } catch { msg.textContent = "Couldn't load this user's games."; }
  return wrap;
}

// The Wearing row and the Friends / Groups sections are a lazy module, so /request-error never loads it.
let uiP: Promise<typeof import("./bannedPanel")> | null = null;
const ui = () => (uiP ??= import(chrome.runtime.getURL("content/banned-ui.js")));
/** `assets` null = the avatar call failed. */
async function wearingInto(body: HTMLElement, assets: AvatarAsset[] | null, showPrices: boolean) {
  try { body.replaceChildren((await ui()).wearingRow(assets, showPrices)); }
  catch { body.replaceChildren(h("div", { class: "rx-msg" }, "Couldn't load this user's items.")); }
}

async function outfitSection(uid: number, showPrices: boolean): Promise<HTMLElement> {
  const body = h("div", null, h("div", { class: "rx-msg" }, "Loading…"));
  const meta = h("div", { class: "rx-top" });
  const note = h("div", { class: "rx-note" }, "Rebuilding this avatar in 3D from its current items…");
  const view = h("div", { class: "rx-3d" }, h("div", { class: "rx-3d-msg" }, "Loading 3D avatar…"));
  const root = h("div", { class: "rx-card", id: "rx-banned-outfit", "data-rx-section": "wearing" },
    h("div", { class: "rx-top" }, h("h2", null, "Currently Wearing"), h("span", { class: "rx-spacer" }), meta), note, view, body);
  const noView = (text: string) => { view.remove(); note.textContent = text; };
  try {
    const av = await getAvatar(uid);
    const assets = av.assets ?? [];
    if (!assets.length) {
      noView("Roblox blocks avatar renders for banned players.");
      void wearingInto(body, assets, showPrices); return root;
    }
    // 3D runs alongside the grid; any failure (logged out, no WebGL, render error) leaves the grid with a one-line note
    mountAvatar3d(view, uid).then(
      () => { note.textContent = "Rebuilt by Roblox from this player's current items (their own avatar image is blocked)."; },
      (e) => noView(failNote(e instanceof Avatar3dError ? e.kind : "error")));
    meta.append(h("span", { class: "rx-chip" }, av.playerAvatarType), bodyColorRow(av.bodyColors));
    const copy = h("button", { class: "rx-btn", onclick: async () => {
      const text = assets.map((a) => `${a.name} [${a.assetType.name}] https://www.roblox.com/catalog/${a.id}`).join("\n");
      await navigator.clipboard.writeText(text).catch(() => {});
      const old = copy.textContent; copy.textContent = "Copied!"; setTimeout(() => (copy.textContent = old), 1500);
    } }, "Copy item list");
    meta.append(copy);
    void wearingInto(body, assets, showPrices);
  } catch { noView("Roblox blocks avatar renders for banned players."); void wearingInto(body, null, showPrices); }
  return root;
}

async function renderPage(uid: number, s: Settings) {
  const host = await waitFor<HTMLElement>("#content", 8000);
  if (!host) return;
  injectStyle("roxtra-banned", CSS);
  const root = h("div", { id: "rx-banned" }, h("div", { class: "rx-msg" }, "Loading…"));
  host.replaceChildren(root);

  const user = await getUser(uid).catch(() => null);
  if (!user) return root.replaceChildren(h("div", { class: "rx-card" }, h("h2", null, "Couldn't load this user.")));
  const name = user.displayName || user.name;
  document.title = `${name} (@${user.name}) - Roblox`;
  const joined = joinedLabel(user.created);
  const desc = (user as { description?: string }).description?.trim();
  const ph = h("div", { class: "rx-ph", "aria-hidden": "true" }, (name[0] ?? "?").toUpperCase());
  const head = h("div", { class: "rx-card" }, h("div", { class: "rx-head" }, ph,
    h("div", { class: "rx-who" }, h("h1", null, name), h("div", { class: "rx-sub" }, `@${user.name}`),
      h("div", { class: "rx-tags" },
        isBannedUser(user) ? h("span", { class: "rx-banned-tag" }, "Banned") : null,
        joined ? h("span", { class: "rx-chip" }, joined) : null,
        h("span", { class: "rx-chip" }, `ID ${user.id}`)),
      desc ? h("div", { class: "rx-desc" }, desc) : null)));
  if (!isBannedUser(user)) {
    return root.replaceChildren(head, h("div", { class: "rx-card" }, h("div", null, "This user isn't banned. "),
      h("a", { href: normalProfilePath(uid) }, "Open their normal profile")));
  }
  root.replaceChildren(head);
  // their own picture is blocked: the rebuilt portrait (lazy, cached) replaces the initial once it has loaded; same toggle as banned friends
  if (s["friends.revealBanned"]) void ui().then((m) => m.portraitInto(ph, uid), () => {});
  // Friends and Groups load on their own once near view; nothing here waits on their data
  const [outfit, games, m] = await Promise.all([outfitSection(uid, !!s["profile.prices"]), gamesSection(uid), ui().catch(() => null)]);
  root.append(outfit, ...(m ? [m.friendsSection(uid), m.groupsSection(uid)] : []), games);
}

const path = location.pathname;
if (/^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/request-error\/?$/i.test(path)) {
  loadSettings().then(async (s) => { if (s["banned.profile"]) maybeRedirect(); });
} else {
  const uid = bannedPathUserId(path);
  if (uid) loadSettings().then(async (s) => { if (s["banned.profile"]) renderPage(uid, s); });
}
