// Hover any link to a player (friends, servers, search, comments…) → floating outfit card.
// Hover a link to a community (peek.groups) → its card (emblem, owner, members, visits, description, shout): shared/peekGroup.ts, RoGold-derived.
// One delegated listener on document; the card element is created lazily and reused.
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle } from "../shared/dom";
import { icon } from "../shared/icons";
import { getAvatar, getUser, thumb } from "../shared/api";
import { buildOutfitsPanel } from "../shared/outfitView";
import { AVATAR_CSS, bodyColorRow, isShowcaseAsset, itemTile } from "../shared/avatarView";
import { isBannedUser } from "../shared/banned";
import { BANNED_CHIP } from "../shared/reveal";
import { revealImage } from "../shared/revealApi";
import { groupIcon, groupIdOf, loadGroup, shortNum, type GroupCard } from "../shared/peekGroup";
import { formatDate } from "../shared/dateFormat";

const USER_HREF = /\/users\/(\d+)(?:\/profile)?(?:[/?#]|$)/;
const LINK = "a[href*='/users/'],a[href*='/communities/'],a[href*='/groups/']";
const CSS = `${AVATAR_CSS}
#rx-peek{position:fixed;z-index:2147483000;width:344px;max-width:calc(100vw - 16px);box-sizing:border-box;padding:12px;
 background:var(--rx-surface-1);color:var(--rx-text);
 border:1px solid var(--rx-line-strong);border-radius:var(--rx-r3);
 box-shadow:var(--rx-shadow-2);font:13px/1.35 var(--rx-font);display:none;opacity:0;transform:translateY(4px) scale(.98);pointer-events:none;
 transition:opacity var(--rx-dur-1) var(--rx-ease-out),transform var(--rx-dur-1) var(--rx-ease-out),display var(--rx-dur-1) allow-discrete}
#rx-peek.rx-show{display:block;opacity:1;transform:none;pointer-events:auto;transition-duration:var(--rx-dur-2);transition-timing-function:var(--rx-ease)}
#rx-peek.rx-show.rx-yield{visibility:hidden;pointer-events:none}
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
#rx-peek .rx-btn{cursor:pointer;border:1px solid var(--rx-line-strong);background:var(--rx-surface-2);color:inherit;border-radius:var(--rx-r3);padding:3px 10px;font:600 12px var(--rx-font)}
#rx-peek .rx-oerr{display:flex;flex-direction:column;gap:6px;align-items:flex-start}
#rx-peek .rx-skel{height:64px;border-radius:var(--rx-r2);background:var(--rx-surface-3);opacity:.6}
#rx-peek .rx-gicon{border-radius:var(--rx-r2)}
#rx-peek .rx-gstats{display:flex;flex-wrap:wrap;gap:4px 12px;margin:0 0 8px;color:var(--rx-text-muted);font-size:12px}
#rx-peek .rx-gstats b{color:var(--rx-text-strong);font-weight:700}
#rx-peek .rx-gdesc{margin:0 0 8px;white-space:pre-line;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:4;overflow-wrap:anywhere}
#rx-peek .rx-gshout{margin:0 0 4px;padding:8px 10px;border-radius:var(--rx-r2);background:var(--rx-surface-3);overflow-wrap:anywhere}
#rx-peek .rx-gshout .rx-un{margin:0 0 2px}
#rx-peek .rx-gshout div:last-child{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
#rx-peek .rx-vb{display:inline-block;width:14px;height:14px;margin-left:4px;vertical-align:-2px;border-radius:50%;background:var(--rx-text-strong);color:var(--rx-surface-1);font-size:10px;line-height:14px;text-align:center;font-weight:800}
#rx-peek .rx-rv-chip{display:inline-block;font-size:12px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;padding:2px 8px;border-radius:999px;background:var(--rx-neg);color:var(--rx-on-neg)}
`;

let enabled = false;
let showOutfitsRow = true;
let peekGroups = true; // setting peek.groups
let dateFmt: unknown = "language"; // setting ui.dateFormat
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

// Roblox's own hover cards (Home friends carousel: game + Join; friends page / profile popovers). The peek must never cover
// them: it is placed beside them, re-checked while open (Roblox may open its card after ours), and closes when the
// pointer moves into one. Portaled popovers only; the tile button (class options-dropdown) is not matched.
const NATIVE_POP = "[class*='friend-tile-dropdown'],[data-testid*='friend-tile-dropdown'],[class*='friend-card-dropdown'],.popover,.rbx-popover-content,.popover-content,[data-radix-popper-content-wrapper],[role='dialog'],[role='tooltip'],[role='menu']";
const isOurs = (el: Element) => !!el.closest("#rx-peek,[id^='rx-'],[class^='rx-']");
function nativePops(anchor: Element): DOMRect[] {
  const ar = anchor.getBoundingClientRect(), out: DOMRect[] = [];
  // plus any floating layer portaled straight into <body> (Roblox's React popovers), whatever its class
  const portals = [...document.body.children].filter((el) => el.id !== "rx-peek" && /^(fixed|absolute)$/.test(getComputedStyle(el).position));
  for (const el of [...document.querySelectorAll(NATIVE_POP), ...portals]) {
    if (isOurs(el) || el.contains(anchor)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 20) continue;
    // only cards near this avatar (a far-away menu is not in the way)
    if (r.right < ar.left - 480 || r.left > ar.right + 480 || r.bottom < ar.top - 480 || r.top > ar.bottom + 480) continue;
    if (getComputedStyle(el).visibility === "hidden") continue;
    out.push(r);
  }
  return out;
}
const overlaps = (x: number, y: number, w: number, hgt: number, r: DOMRect) => x < r.right && x + w > r.left && y < r.bottom && y + hgt > r.top;
function place(anchor: Element) {
  const c = card!;
  const r = anchor.getBoundingClientRect();
  const cw = c.offsetWidth, ch = c.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
  const cx = (x: number) => Math.min(Math.max(8, x), vw - cw - 8), cy = (y: number) => Math.min(Math.max(8, y), vh - ch - 8);
  const below = r.bottom + 8, above = r.top - ch - 8;
  const pops = nativePops(anchor);
  const cands: [number, number][] = [[cx(r.left), below + ch > vh - 8 ? Math.max(8, above) : below]];
  if (pops.length) {
    const u = pops.reduce((a, b) => new DOMRect(Math.min(a.left, b.left), Math.min(a.top, b.top), Math.max(a.right, b.right) - Math.min(a.left, b.left), Math.max(a.bottom, b.bottom) - Math.min(a.top, b.top)));
    const top = cy(Math.min(r.top, u.top));
    cands.push([u.right + 8, top], [u.left - cw - 8, top], [cx(r.left), cy(Math.max(r.bottom, u.bottom) + 8)], [cx(r.left), Math.min(r.top, u.top) - ch - 8]);
  }
  // clamp each spot to the viewport, then take the first that keeps clear of Roblox's card
  const pick = !pops.length ? cands[0] : cands.map(([x, y]): [number, number] => [cx(x), cy(y)]).find(([x, y]) => !pops.some((p) => overlaps(x, y, cw, ch, p)));
  c.classList.toggle("rx-yield", !pick); // no free spot: stay out of the way (hidden, never over Roblox's Join)
  const [left, top] = pick ?? cands[0];
  c.style.left = `${left}px`;
  c.style.top = `${top}px`;
}
let watchTimer = 0;
function watchNative() {
  clearInterval(watchTimer);
  watchTimer = window.setInterval(() => { if (currentAnchor && card?.classList.contains("rx-show")) place(currentAnchor); else clearInterval(watchTimer); }, 150);
}

const linkChanges = new MutationObserver(hide);
function hide() {
  linkChanges.disconnect();
  clearTimeout(showTimer);
  clearTimeout(hideTimer);
  clearInterval(watchTimer);
  card?.classList.remove("rx-show", "rx-yield");
  currentAnchor = null;
  token++;
}
function scheduleHide() {
  clearTimeout(hideTimer);
  hideTimer = window.setTimeout(hide, 220);
}

/** "Outfits" row: nothing is requested until the button is clicked. The list itself is the shared panel (shared/outfitView.ts), compact. */
function outfitsRow(uid: number, onGrow: () => void): HTMLElement {
  const row = h("div", { class: "rx-orow" });
  const open = h("button", { class: "rx-obtn", type: "button" }, "Show outfits ▸");
  open.addEventListener("click", () => {
    const title = h("div", { style: { fontWeight: "600", marginBottom: "6px" } }, "Outfits");
    const panel = buildOutfitsPanel({ uid, showPrices: () => false, compact: true, onLabel: (t) => { title.textContent = t; onGrow(); } });
    row.replaceChildren(title, panel.el);
    panel.ensureLoaded();
    onGrow();
  });
  row.append(open);
  return row;
}

async function show(anchor: Element, uid: number) {
  const my = ++token;
  const c = ensureCard();
  c.setAttribute("aria-label", "Avatar preview");
  c.dataset.kind = "player";
  c.replaceChildren(h("div", { class: "rx-skel" }));
  c.classList.add("rx-show");
  place(anchor);
  watchNative();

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
        h("a", { href: `https://www.roblox.com/users/${uid}/profile` }, "View profile ", icon("arrow-right", 12))),
      showOutfitsRow ? outfitsRow(uid, () => place(anchor)) : "",
    );
    place(anchor);
  } catch {
    if (my === token) c.replaceChildren(h("div", { class: "rx-msg" }, "Couldn't load this avatar."));
  }
}

const VB = () => h("span", { class: "rx-vb", title: "Verified", "aria-label": "Verified" }, "✓");

/** Community card. Read-only: three cached public GETs and the emblem. */
async function showGroup(anchor: Element, gid: number) {
  const my = ++token;
  const c = ensureCard();
  c.setAttribute("aria-label", "Community preview");
  c.dataset.kind = "community";
  c.replaceChildren(h("div", { class: "rx-skel" }));
  c.classList.add("rx-show");
  place(anchor);
  watchNative();
  let g: GroupCard | null = null;
  try { g = await loadGroup(gid); } catch { /* below */ }
  if (my !== token) return;
  if (!g) { c.replaceChildren(h("div", { class: "rx-msg" }, "Couldn't load this community.")); return; }
  const img = h("img", { class: "rx-body rx-gicon", alt: "", decoding: "async" });
  void groupIcon(gid).then((u) => { if (u && my === token) img.src = u; });
  const stat = (n: number | null, what: string, title: string) => n === null ? null : h("span", { title: `${n.toLocaleString()} ${title}` }, h("b", null, shortNum(n)), ` ${what}`);
  const created = g.created ? formatDate(g.created, dateFmt) : "";
  c.replaceChildren(
    h("div", { class: "rx-head" }, img,
      h("div", { class: "rx-who" },
        h("div", { class: "rx-dn", title: g.name }, g.name, g.verified ? VB() : null),
        h("div", { class: "rx-un" }, g.owner ? ["By ", h("a", { href: `https://www.roblox.com/users/${g.owner.id}/profile`, style: { color: "inherit" } }, `@${g.owner.name}`), g.owner.verified ? VB() : null] : "No owner"),
        h("div", { class: "rx-meta" }, g.locked ? h("span", { class: "rx-chip" }, "Locked") : null,
          g.publicEntry === false && !g.locked ? h("span", { class: "rx-chip" }, "Join by request") : null))),
    h("div", { class: "rx-gstats" }, stat(g.members, "members", "members"), stat(g.visits, "visits", "visits on its public experiences (first 100)"),
      created ? h("span", null, `Created ${created}`) : null),
    g.description ? h("div", { class: "rx-gdesc" }, g.description) : "",
    g.shout ? h("div", { class: "rx-gshout" }, h("div", { class: "rx-un" }, `Shout${g.shout.poster ? ` by ${g.shout.poster}` : ""}${g.shout.updated ? ` · ${formatDate(g.shout.updated, dateFmt)}` : ""}`), h("div", null, g.shout.body)) : "",
    h("div", { class: "rx-foot" }, h("a", { href: `https://www.roblox.com/communities/${gid}` }, "View community ", icon("arrow-right", 12))),
  );
  place(anchor);
}

/** The community whose own page this is (its links to itself would only cover the page). */
const pageGroup = () => groupIdOf(location.pathname);

function onOver(e: MouseEvent) {
  const t = e.target as Element | null;
  const a = t?.closest?.(LINK) as HTMLAnchorElement | null;
  if (!a || a.closest("#rx-peek")) return;
  if (a.closest(NATIVE_POP) && !isOurs(a)) return; // links inside Roblox's own hover card
  if (a === currentAnchor) { clearTimeout(hideTimer); return; }
  const href = a.getAttribute("href") ?? "";
  const m = USER_HREF.exec(href);
  // community links: not in ROXTRA's own panels (lists of communities there would pop a card on every pass) and not the page's own community
  const gid = m ? null : groupIdOf(href);
  if (!m && (!gid || !peekGroups || a.closest("[id^='rx-'],[class^='rx-']") || gid === pageGroup())) return;
  clearTimeout(showTimer);
  clearTimeout(hideTimer);
  linkChanges.disconnect();
  linkChanges.observe(a, { attributeFilter: ["href"] });
  currentAnchor = a;
  if (gid) { showTimer = window.setTimeout(() => showGroup(a, gid), delay); return; }
  const uid = Number(m![1]);
  showTimer = window.setTimeout(() => show(a, uid), delay);
}

function onOut(e: MouseEvent) {
  const a = (e.target as Element | null)?.closest?.(LINK);
  if (!a || a !== currentAnchor) return;
  const to = e.relatedTarget as Element | null;
  if (to && (a.contains(to) || to.closest?.("#rx-peek"))) return;
  clearTimeout(showTimer);
  if (to && !isOurs(to) && (to.closest?.(NATIVE_POP) || nativePops(a).some((p) => { const t = to.getBoundingClientRect(); return t.left >= p.left && t.right <= p.right && t.top >= p.top && t.bottom <= p.bottom; }))) { hide(); return; } // into Roblox's card (Join): get out of its way now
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
  peekGroups = s["peek.groups"] !== false;
  dateFmt = s["ui.dateFormat"];
  setEnabled(!!s["peek.enabled"]);
}
export const ready = loadSettings().then(apply); // peekGate.ts replays the first hover once this resolves (this file is content/peek-ui.js, imported on that hover)
watchSettings(apply);
