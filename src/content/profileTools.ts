// Profile extras ported from RoValra (lazy content/profiletools-ui.js, imported by pages/profile.ts). Read-only; nothing is asked
// until you click a button (community sorting and the colour preview ask nothing at all).
//   profile.avatarDownload - "Download picture": avatar / bust / portrait PNG from Roblox's thumbnails API, saved on your click
//   profile.avatar3d       - "3D avatar": their avatar in ROXTRA's own viewer (content/view3d.js), from Roblox's avatar-3d thumbnail
//   profile.passes         - "Passes": passes on sale in their public experiences; buying happens on Roblox's own pass page
//   profile.hiddenGames    - "Hidden experiences": places they made that the profile does not list (public inventory only)
//   profile.links          - Rolimons, Inventory and Favorites links, and Copy ID (nothing is requested)
//   profile.groupFilters   - sort and grid view for the Communities row
//   profile.avatarCard     - a gap around the header avatar
//   profile.usernameColor  - @username in the colour classic chat gives it
// Adapted from RoValra (GPL-3.0) src/content/features/profile/header/avatarDownload.js@4c2206d
// Adapted from RoValra (GPL-3.0) src/content/features/profile/header/donationlink.js@4c2206d
// Adapted from RoValra (GPL-3.0) src/content/features/profile/hiddengames.js@4c2206d
// Adapted from RoValra (GPL-3.0) src/content/features/profile/groupFilters.js@4c2206d
// Adapted from RoValra (GPL-3.0) src/content/features/profile/improvedAvatarCard.js@4c2206d and src/css/features/profile/improved_avatar_card.scss@4c2206d
// Adapted from RoValra (GPL-3.0) src/content/features/profile/header/usernameColor.js@4c2206d
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor, watchList } from "../shared/dom";
import { rbx, thumb } from "../shared/api";
import { openDialog } from "../shared/rvDialog";
import { rolimonsPlayerLink } from "../shared/rolimons";
import { loadViewer } from "../shared/view3dLoader";
import type { ViewerHandle } from "./view3d";
import { hiddenPlaces, parsePasses, parsePlaces, sortOrder, sortPasses, usernameColor, type GroupSort, type Pass, type Place } from "../shared/rvProfile";

const uid = Number(/\/users\/(\d+)\//.exec(location.pathname)?.[1] ?? 0);

const CSS = `
.rx-ptools{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.rx-ptools button,.rx-gbar button{height:32px;padding:0 12px;border:0;border-radius:var(--rx-pill);background:var(--rx-surface-3);color:var(--rx-text-strong);font:600 13px/1 var(--rx-font);cursor:pointer}
.rx-ptools a{display:inline-flex;align-items:center;height:32px;padding:0 12px;border-radius:var(--rx-pill);background:var(--rx-surface-3);color:var(--rx-text-strong);font:600 13px/1 var(--rx-font);text-decoration:none}
.rx-ptools a:hover,.rx-ptools button:hover,.rx-gbar button:hover{background:var(--rx-hover)}
.rx-ptools button[aria-pressed=true],.rx-gbar button[aria-pressed=true]{background:var(--rx-primary);color:var(--rx-on-primary)}
.rx-p3d{position:relative;width:min(360px,100%);height:380px;margin-top:10px;border-radius:var(--rx-r3);overflow:hidden;background:var(--rx-surface-3)}
.rx-gbar{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}
.rx-gbar .rx-gbar-gap{flex:1}
.rx-ggrid{display:grid!important;grid-template-columns:repeat(auto-fill,minmax(150px,1fr))!important;gap:12px!important;transform:none!important;width:100%!important;overflow:visible!important}
`;
const CARD_CSS = ".user-profile-header-details-avatar-container .avatar.avatar-card-fullbody{box-shadow:0 0 0 6px var(--color-surface-0,var(--rx-surface-0)),0 0 0 7px var(--color-stroke-default,var(--rx-line))}";

const failed = (body: HTMLElement, text: string) => body.replaceChildren(h("div", { class: "rx-msg" }, text));

// ── download picture ──
async function pictureUrl(type: string, size: string): Promise<string | null> {
  for (let i = 0; i < 5; i++) {
    const r = await rbx<{ data?: { state: string; imageUrl: string | null }[] }>(
      `https://thumbnails.roblox.com/v1/users/${type}?userIds=${uid}&size=${size}&format=Png&isCircular=false`, { ttl: 0, retry429: false });
    const d = r.data?.[0];
    if (d?.state === "Completed" && d.imageUrl) return d.imageUrl;
    if (d?.state !== "Pending") return null;
    await new Promise((res) => setTimeout(res, 900));
  }
  return null;
}
async function save(url: string, name: string) {
  if (!/^https:\/\/[a-z0-9-]+\.rbxcdn\.com\//.test(url)) throw new Error("not a Roblox image");
  const res = await fetch(url);
  if (!res.ok) throw new Error(String(res.status));
  const blob = URL.createObjectURL(await res.blob());
  const a = h("a", { href: blob, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(blob), 10_000);
}
function downloadDialog() {
  const d = openDialog("Download picture");
  const size = h("select", { "aria-label": "Size" }, ["150x150", "420x420", "720x720"].map((v) => h("option", { value: v }, v)));
  size.value = "420x420";
  const msg = h("div", { class: "rx-msg", "aria-live": "polite" }, "Saves a PNG to your downloads.");
  const name = (document.querySelector(".stylistic-alts-username")?.textContent ?? "").replace(/[^\w]/g, "") || String(uid);
  const kinds: [string, string, string][] = [["Full avatar", "avatar", "avatar"], ["Bust", "avatar-bust", "bust"], ["Head", "avatar-headshot", "portrait"]];
  const buttons = kinds.map(([label, type, suffix]) => h("button", { type: "button", "data-type": type, onclick: async (e: Event) => {
    if (!e.isTrusted) return;
    msg.textContent = "Downloading…";
    try {
      const url = await pictureUrl(type, size.value);
      if (!url) { msg.textContent = "Roblox has no picture in that size."; return; }
      await save(url, `${name}_${suffix}_${size.value}.png`);
      msg.textContent = "Saved.";
    } catch { msg.textContent = "Could not download the picture."; }
  } }, label));
  // Roblox draws busts only up to 420
  size.addEventListener("change", () => { buttons[1].disabled = size.value === "720x720"; });
  d.body.append(h("div", { class: "rx-bar" }, size, ...buttons), msg);
}

// ── 3D avatar, in the page flow under the buttons ──
let stage: HTMLElement | null = null, viewer: ViewerHandle | null = null;
async function toggle3d(row: HTMLElement, btn: HTMLElement) {
  if (stage) { viewer?.destroy(); viewer = null; stage.remove(); stage = null; btn.setAttribute("aria-pressed", "false"); return; }
  const box = (stage = h("div", { class: "rx-p3d", "data-rx": "profile3d" }, h("div", { class: "rx-msg", style: { padding: "12px" } }, "Loading 3D avatar…")));
  btn.setAttribute("aria-pressed", "true");
  row.after(box);
  try {
    let url: string | null = null;
    for (let i = 0; i < 5 && !url && stage === box; i++) {
      const r = await rbx<{ state?: string; imageUrl?: string | null }>(`https://thumbnails.roblox.com/v1/users/avatar-3d?userId=${uid}`, { ttl: 0, retry429: false });
      if (r.state === "Completed" && r.imageUrl) url = r.imageUrl;
      else if (r.state !== "Pending") break;
      else await new Promise((res) => setTimeout(res, 1200));
    }
    if (!url) throw new Error("no model");
    const v = await loadViewer();
    if (stage !== box) return;
    viewer = v.mountViewer(box, url, { rateLimitUi: true });
    await viewer.ready;
  } catch { if (stage === box) box.replaceChildren(h("div", { class: "rx-msg", style: { padding: "12px" } }, "Roblox has no 3D avatar for this player right now.")); }
}

// ── experiences (shared by passes and hidden) ──
async function publicGames(): Promise<{ id: number; name: string }[]> {
  const out: { id: number; name: string }[] = [];
  let cursor = "";
  for (let page = 0; page < 10; page++) {
    const r = await rbx<{ data?: { id: number; name: string }[]; nextPageCursor?: string | null }>(
      `https://games.roblox.com/v2/users/${uid}/games?accessFilter=2&limit=50&sortOrder=Asc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { ttl: 300_000 });
    out.push(...(r.data ?? []));
    if (!(cursor = r.nextPageCursor ?? "")) break;
  }
  return out;
}

const MAX_GAMES = 50;
async function passesDialog() {
  const d = openDialog("Passes in their experiences");
  failed(d.body, "Loading…");
  try {
    const all = await publicGames(), games = all.slice(0, MAX_GAMES);
    const passes: Pass[] = [];
    let errors = 0;
    for (let i = 0; i < games.length && d.bg.isConnected; i += 4) {
      await Promise.all(games.slice(i, i + 4).map((g) =>
        rbx<unknown>(`https://apis.roblox.com/game-passes/v1/universes/${g.id}/game-passes?pageSize=100&passView=Full`, { ttl: 300_000 })
          .then((r) => void passes.push(...parsePasses(r, g.name)), () => void errors++)));
    }
    if (!passes.length) return failed(d.body, errors ? "Roblox did not answer for some experiences. Try again later." : "No passes on sale.");
    const grid = h("div", { class: "rx-grid" });
    const sort = h("select", { "aria-label": "Sort by price" }, h("option", { value: "asc" }, "Price: low to high"), h("option", { value: "desc" }, "Price: high to low"));
    const draw = () => grid.replaceChildren(...sortPasses(passes, sort.value as "asc" | "desc").map((p) => {
      const img = h("img", { alt: "", loading: "lazy" });
      void rbx<{ data?: { imageUrl?: string | null }[] }>(`https://thumbnails.roblox.com/v1/game-passes?gamePassIds=${p.id}&size=150x150&format=Png`, { ttl: 600_000, retry429: false })
        .then((r) => { const u = r.data?.[0]?.imageUrl; if (u) img.src = u; }, () => {});
      return h("a", { class: "rx-cell", href: `https://www.roblox.com/game-pass/${p.id}/-`, target: "_blank", rel: "noopener noreferrer", title: `${p.name} (${p.game})` },
        img, h("b", null, p.name), h("span", null, `R$ ${p.price.toLocaleString("en-US")}`), h("span", null, p.game));
    }));
    sort.addEventListener("change", draw);
    draw();
    d.body.replaceChildren(h("div", { class: "rx-bar" }, sort,
      h("span", { class: "rx-msg" }, `${passes.length} on sale. Opens Roblox's own page to buy.${all.length > MAX_GAMES ? ` First ${MAX_GAMES} experiences only.` : ""}`)), grid);
  } catch { failed(d.body, "Couldn't load this player's experiences."); }
}

async function hiddenDialog() {
  const d = openDialog("Hidden experiences");
  failed(d.body, "Loading…");
  try {
    const can = await rbx<{ canView?: boolean }>(`https://inventory.roblox.com/v1/users/${uid}/can-view-inventory`, { ttl: 300_000 });
    if (can.canView !== true) return failed(d.body, "Their inventory is private, so hidden experiences can't be listed.");
    const created: Place[] = [];
    let cursor = "";
    for (let page = 0; page < 10 && d.bg.isConnected; page++) {
      const r = await rbx<{ nextPageCursor?: string | null }>(
        `https://inventory.roblox.com/v1/users/${uid}/places/inventory?cursor=${encodeURIComponent(cursor)}&itemsPerPage=100&placesTab=Created`, { ttl: 300_000 });
      created.push(...parsePlaces(r));
      if (!(cursor = r.nextPageCursor ?? "")) break;
    }
    const hidden = hiddenPlaces(created, new Set((await publicGames()).map((g) => g.id)));
    if (!hidden.length) return failed(d.body, "No hidden experiences.");
    const grid = h("div", { class: "rx-grid" }, hidden.map((p) => {
      const img = h("img", { alt: "", loading: "lazy" });
      void thumb("games/icons", p.universeId).then((u) => { if (u) img.src = u; });
      return h("a", { class: "rx-cell", href: `https://www.roblox.com/games/${p.placeId}`, title: p.name }, img, h("b", null, p.name));
    }));
    d.body.replaceChildren(h("div", { class: "rx-msg" }, `${hidden.length} experience${hidden.length === 1 ? "" : "s"} not listed on their profile.`), grid);
  } catch { failed(d.body, "Couldn't load their experiences."); }
}

// ── quick links ──
function quickLinks(): HTMLElement[] {
  const link = (key: string, label: string, href: string, title: string, out = false) =>
    h("a", { href, title, "data-do": key, ...(out ? { target: "_blank", rel: "noopener noreferrer" } : {}) }, label);
  const copy: HTMLElement = h("button", { type: "button", "data-do": "copyid", title: `Copy user ID ${uid}`, onclick: async (e: Event) => {
    if (!e.isTrusted) return;
    try { await navigator.clipboard.writeText(String(uid)); copy.textContent = "Copied"; } catch { copy.textContent = String(uid); }
    setTimeout(() => { copy.textContent = "Copy ID"; }, 2500);
  } }, "Copy ID");
  return [
    link("rolimons", "Rolimons", rolimonsPlayerLink(uid), "Open this player on Rolimons in a new tab", true),
    link("inventory", "Inventory", `https://www.roblox.com/users/${uid}/inventory`, "Their Roblox inventory"),
    link("favorites", "Favorites", `https://www.roblox.com/users/${uid}/favorites`, "Their favorite items and experiences"),
    copy,
  ];
}

// ── the button row under the bio ──
async function buttons(s: Settings) {
  const defs: [boolean, string, string, (row: HTMLElement, btn: HTMLElement) => void][] = [
    [!!s["profile.avatarDownload"], "download", "Download picture", () => downloadDialog()],
    [!!s["profile.avatar3d"], "3d", "3D avatar", (row, btn) => void toggle3d(row, btn)],
    [!!s["profile.passes"], "passes", "Passes", () => void passesDialog()],
    [!!s["profile.hiddenGames"], "hidden", "Hidden experiences", () => void hiddenDialog()],
  ];
  const links = !!s["profile.links"];
  if (!links && !defs.some((d) => d[0])) return;
  const more = await waitFor(".profile-platform-container .more-btn", 10_000);
  const root = more?.closest(".profile-platform-container");
  if (!root) return;
  const row: HTMLElement = h("div", { class: "rx-ptools", "data-rx": "ptools" });
  if (links) row.append(...quickLinks());
  for (const [on, key, label, run] of defs) {
    if (!on) continue;
    const b: HTMLElement = h("button", { type: "button", "data-do": key, onclick: () => run(row, b) }, label);
    row.append(b);
  }
  const place = () => {
    const btn = root.querySelector(".more-btn");
    if (btn && !row.isConnected) btn.parentElement!.append(row);
  };
  place();
  const mo = watchList(root, place, 50);
  setTimeout(() => mo.disconnect(), 20_000);
}

// ── Communities row: sort and grid. Tiles stay where React put them (CSS order only). ──
const TILE = '#collection-carousel-item,[class*="-carouselItem"]';
async function groupFilters() {
  const box = await waitFor<HTMLElement>(".profile-communities", 20_000);
  if (!box || !(await waitFor(`.profile-communities :is(${TILE})`, 15_000))) return;
  let sort: GroupSort = "default";
  let grid = false;
  try { grid = localStorage.getItem("rx.groupView") === "grid"; } catch { /* storage blocked */ }
  const sortBtns = (["default", "az", "za"] as const).map((m) => h("button", { type: "button", "data-sort": m, onclick: () => { sort = m; apply(); } }, m === "default" ? "Default" : m === "az" ? "A-Z" : "Z-A"));
  const viewBtns = [false, true].map((g) => h("button", { type: "button", "data-view": g ? "grid" : "row", onclick: () => { grid = g; try { localStorage.setItem("rx.groupView", g ? "grid" : "row"); } catch { /* storage blocked */ } apply(); } }, g ? "Grid" : "Row"));
  const bar = h("div", { class: "rx-gbar", "data-rx": "gbar" }, ...sortBtns, h("span", { class: "rx-gbar-gap" }), ...viewBtns);
  const apply = () => {
    const tiles = [...box.querySelectorAll<HTMLElement>(TILE)];
    const carousel = tiles[0]?.parentElement;
    if (!carousel) return;
    if (!bar.isConnected) box.querySelector("h2")?.after(bar);
    const names = tiles.map((t) => (t.querySelector(".base-tile-title") ?? t.querySelector(".base-tile-metadata span") ?? t).textContent?.trim() ?? "");
    const order = sortOrder(names, sort);
    tiles.forEach((t, i) => (t.style.order = order[i] ? String(order[i]) : ""));
    if (carousel.classList.contains("rx-ggrid") !== grid) carousel.classList.toggle("rx-ggrid", grid);
    for (const b of sortBtns) b.setAttribute("aria-pressed", String(b.dataset.sort === sort));
    for (const b of viewBtns) b.setAttribute("aria-pressed", String((b.dataset.view === "grid") === grid));
  };
  apply();
  watchList(box, apply, 150);
}

async function nameColour() {
  const el = await waitFor<HTMLElement>(".stylistic-alts-username", 15_000);
  const paint = () => {
    for (const n of document.querySelectorAll<HTMLElement>(".stylistic-alts-username")) {
      const c = usernameColor(n.textContent ?? "");
      if (c) n.style.color = c;
    }
  };
  if (!el) return;
  paint();
  const mo = watchList(el.closest(".profile-platform-container") ?? el.parentElement!, paint, 100);
  setTimeout(() => mo.disconnect(), 20_000);
}

async function main() {
  if (!uid) return;
  const s = await loadSettings();
  injectStyle("rx-ptools-style", CSS);
  if (s["profile.avatarCard"]) injectStyle("rx-avcard-style", CARD_CSS);
  void buttons(s);
  if (s["profile.groupFilters"]) void groupFilters();
  if (s["profile.usernameColor"]) void nameColour();
}
void main();
