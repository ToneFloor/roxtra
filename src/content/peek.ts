// Hover any link to a player (friends, servers, search, comments…) → floating outfit card.
// One delegated listener on document; the card element is created lazily and reused.
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle } from "../shared/dom";
import { icon } from "../shared/icons";
import { getAvatar, getUser, thumb } from "../shared/api";
import { AVATAR_CSS, bodyColorRow, isShowcaseAsset, itemTile } from "../shared/avatarView";
import { getOutfitsPage, rateLimitWait } from "../shared/outfitApi";
import { isBannedUser } from "../shared/banned";
import { BANNED_CHIP } from "../shared/reveal";
import { revealImage } from "../shared/revealApi";

const USER_HREF = /\/users\/(\d+)(?:\/profile)?(?:[/?#]|$)/;
const CSS = `${AVATAR_CSS}
#rx-peek{position:fixed;z-index:2147483000;width:344px;max-width:calc(100vw - 16px);box-sizing:border-box;padding:12px;
 background:var(--rx-surface-1);color:var(--rx-text);
 border:1px solid var(--rx-line-strong);border-radius:var(--rx-r3);
 box-shadow:var(--rx-shadow-2);font:13px/1.35 var(--rx-font);display:none;opacity:0;transform:translateY(4px) scale(.98);pointer-events:none;
 transition:opacity var(--rx-dur-1) var(--rx-ease-out),transform var(--rx-dur-1) var(--rx-ease-out),display var(--rx-dur-1) allow-discrete}
#rx-peek.rx-show{display:block;opacity:1;transform:none;pointer-events:auto;transition-duration:var(--rx-dur-2);transition-timing-function:var(--rx-ease)}
@starting-style{#rx-peek.rx-show{opacity:0;transform:translateY(4px) scale(.98)}}
#rx-peek .rx-head{display:flex;gap:10px;align-items:center;margin-bottom:10px}
#rx-peek .rx-body{width:64px;height:64px;border-radius:var(--rx-r2);background:var(--rx-surface-3);object-fit:cover;flex:none}
#rx-peek .rx-who{min-width:0;flex:1}
#rx-peek .rx-dn{font-weight:700;font-size:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-peek .rx-un{color:var(--rx-text-muted);font-size:12px;margin-bottom:5px}
#rx-peek .rx-chip{color:var(--rx-text)!important;background:var(--rx-surface-3)!important;padding:2px 8px!important;font-size:12px!important}
#rx-peek .rx-meta{display:flex;gap:8px;align-items:center}
#rx-peek .rx-foot{margin-top:10px;font-size:12px}
#rx-peek .rx-foot a{color:var(--rx-link)!important;text-decoration:none}
#rx-peek .rx-msg{padding:14px 4px;text-align:center;opacity:.7}
#rx-peek .rx-orow{margin-top:10px;border-top:1px solid var(--rx-line-strong);padding-top:8px}
#rx-peek .rx-obtn{cursor:pointer;border:0;background:none;color:var(--rx-link);font:600 12px var(--rx-font);padding:0}
#rx-peek .rx-orow .rx-name{font-size:12px;-webkit-line-clamp:1}
#rx-peek .rx-skel{height:64px;border-radius:var(--rx-r2);background:var(--rx-surface-3);opacity:.6}
#rx-peek .rx-rv-chip{display:inline-block;font-size:12px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;padding:2px 8px;border-radius:999px;background:var(--rx-neg);color:var(--rx-on-neg)}
`;

let enabled = false;
let showOutfitsRow = true;
let revealBanned = true; // setting friends.revealBanned: a banned player's blocked picture is rebuilt (one render at a time, cached; shared/revealApi.ts)
let delay = 350;
let card: HTMLDivElement | null = null;
let showTimer = 0;
let hideTimer = 0;
let currentAnchor: Element | null = null;
let token = 0; // guards against late responses for a previous hover

function ensureCard(): HTMLDivElement {
  if (card) return card;
  injectStyle("roxtra-peek", CSS);
  card = h("div", { id: "rx-peek", role: "dialog", "aria-label": "Avatar preview" });
  card.addEventListener("mouseenter", () => clearTimeout(hideTimer));
  card.addEventListener("mouseleave", scheduleHide);
  document.body.append(card);
  return card;
}

function place(anchor: Element) {
  const c = card!;
  const r = anchor.getBoundingClientRect();
  const cw = c.offsetWidth, ch = c.offsetHeight;
  let left = Math.min(Math.max(8, r.left), window.innerWidth - cw - 8);
  let top = r.bottom + 8;
  if (top + ch > window.innerHeight - 8) top = Math.max(8, r.top - ch - 8);
  c.style.left = `${left}px`;
  c.style.top = `${top}px`;
}

function hide() {
  clearTimeout(showTimer);
  clearTimeout(hideTimer);
  card?.classList.remove("rx-show");
  currentAnchor = null;
  token++;
}
function scheduleHide() {
  clearTimeout(hideTimer);
  hideTimer = window.setTimeout(hide, 220);
}

/** "Outfits" row: nothing is requested until the button is clicked (one list request + batched thumbnails). */
function outfitsRow(uid: number, onGrow: () => void): HTMLElement {
  const row = h("div", { class: "rx-orow" });
  const open = h("button", { class: "rx-obtn", type: "button" }, "Show outfits ▸");
  open.addEventListener("click", async () => {
    row.replaceChildren(h("span", { class: "rx-msg" }, "Loading outfits…"));
    try {
      const p = await getOutfitsPage(uid);
      if (!p.data.length) { row.replaceChildren(h("span", { style: { opacity: ".7" } }, "No public outfits.")); return; }
      row.replaceChildren(
        h("div", { style: { fontWeight: "600", marginBottom: "6px" } }, `Outfits (${p.data.length}${p.nextToken ? "+" : ""})`),
        h("div", { class: "rx-grid rx-small" }, p.data.slice(0, 6).map((o) => {
          const img = h("img", { class: "rx-img", alt: "", decoding: "async" });
          thumb("users/outfits", o.id).then((u) => u && (img.src = u));
          return h("a", { class: "rx-tile", href: `https://www.roblox.com/users/${uid}/profile#rx-outfit-${o.id}`, title: o.name },
            h("div", { class: "rx-imgwrap" }, img), h("div", { class: "rx-name" }, o.name));
        })),
        p.data.length > 6 || p.nextToken ? h("div", { class: "rx-foot" }, h("a", { href: `https://www.roblox.com/users/${uid}/profile#rx-inspector` }, "All outfits ", icon("arrow-right", 12))) : "");
    } catch (e) {
      row.replaceChildren(h("span", { style: { opacity: ".7" } }, rateLimitWait(e) ? "Roblox is rate-limiting outfit lookups, try again in a minute." : "Couldn't load outfits."));
    }
    onGrow();
  });
  row.append(open);
  return row;
}

async function show(anchor: Element, uid: number) {
  const my = ++token;
  const c = ensureCard();
  c.replaceChildren(h("div", { class: "rx-skel" }));
  c.classList.add("rx-show");
  place(anchor);

  try {
    // the name is a nicety: never let a slow/rate-limited users API hold the card up for more than a few seconds
    const nameOrNull = Promise.race([getUser(uid).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
    const [avatar, user] = await Promise.all([getAvatar(uid), nameOrNull]);
    if (my !== token) return;
    const shown = avatar.assets.filter(isShowcaseAsset);
    const bodyImg = h("img", { class: "rx-body", alt: "", decoding: "async" });
    // A banned player's own picture is blocked: rebuild it from their avatar instead (only when the users lookup said isBanned; otherwise the normal thumbnail).
    const banned = revealBanned && isBannedUser(user);
    if (banned) void revealImage(uid).then((u) => { if (u && my === token) bodyImg.src = u; });
    else thumb("users/avatar", uid, "150x150").then((u) => u && (bodyImg.src = u));

    c.replaceChildren(
      h("div", { class: "rx-head" }, bodyImg,
        h("div", { class: "rx-who" },
          h("div", { class: "rx-dn" }, user?.displayName ?? `User ${uid}`),
          h("div", { class: "rx-un" }, user ? `@${user.name}` : ""),
          h("div", { class: "rx-meta" }, banned ? h("span", { class: "rx-rv-chip", title: "Roblox shows this account as deleted; it is banned" }, BANNED_CHIP) : null, h("span", { class: "rx-chip" }, avatar.playerAvatarType), bodyColorRow(avatar.bodyColors)))),
      shown.length
        ? h("div", { class: "rx-grid rx-small" }, shown.slice(0, 24).map((a) => itemTile(a, undefined, { compact: true })))
        : h("div", { class: "rx-msg" }, "Only the default look: no accessories or clothing."),
      h("div", { class: "rx-foot" },
        `${avatar.assets.length} items total · `,
        h("a", { href: `https://www.roblox.com/users/${uid}/profile#rx-inspector` }, "Full inspector ", icon("arrow-right", 12))),
      showOutfitsRow ? outfitsRow(uid, () => place(anchor)) : "",
    );
    place(anchor);
  } catch {
    if (my === token) c.replaceChildren(h("div", { class: "rx-msg" }, "Couldn't load this avatar."));
  }
}

function onOver(e: MouseEvent) {
  const t = e.target as Element | null;
  const a = t?.closest?.("a[href*='/users/']") as HTMLAnchorElement | null;
  if (!a || a.closest("#rx-peek")) return;
  if (a === currentAnchor) { clearTimeout(hideTimer); return; }
  const m = USER_HREF.exec(a.getAttribute("href") ?? "");
  if (!m) return;
  clearTimeout(showTimer);
  clearTimeout(hideTimer);
  currentAnchor = a;
  const uid = Number(m[1]);
  showTimer = window.setTimeout(() => show(a, uid), delay);
}

function onOut(e: MouseEvent) {
  const a = (e.target as Element | null)?.closest?.("a[href*='/users/']");
  if (!a || a !== currentAnchor) return;
  const to = e.relatedTarget as Element | null;
  if (to && (a.contains(to) || to.closest?.("#rx-peek"))) return;
  clearTimeout(showTimer);
  scheduleHide();
}

const onKey = (e: KeyboardEvent) => e.key === "Escape" && hide();
const onScroll = () => card?.classList.contains("rx-show") && hide();

function setEnabled(on: boolean) {
  if (on === enabled) return;
  enabled = on;
  const fn = on ? "addEventListener" : "removeEventListener";
  document[fn]("mouseover", onOver as EventListener, { passive: true });
  document[fn]("mouseout", onOut as EventListener, { passive: true });
  document[fn]("keydown", onKey as EventListener);
  window[fn]("scroll", onScroll, { passive: true, capture: false });
  if (!on) hide();
}

function apply(s: Settings) {
  delay = Number(s["peek.delay"]) || 350;
  showOutfitsRow = s["peek.outfits"] !== false;
  revealBanned = s["friends.revealBanned"] !== false;
  setEnabled(!!s["peek.enabled"]);
}
loadSettings().then(apply);
watchSettings(apply);
