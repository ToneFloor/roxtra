// BTRoblox-style extras that ROXTRA did not have yet (feature ideas from BTRoblox; all code, CSS and icons are ROXTRA's own).
// One small bundle, routed by page:
// (The catalog cards and the item page moved to content/itemextras.ts.)
//   /games/N                 compact badge stats                          games.compactBadges
//   /users/N/profile         inventory section + public outfits          profile.inventory
//   /home                    player counts on game tiles that lack one    home.playerCounts
// Efficiency: one settings read; the shared waitFor; observers only on the list a feature decorates (never the page);
// requests only for tiles on screen (IntersectionObserver), batched, cached for the tab.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor, watchList } from "../shared/dom";
import { icon } from "../shared/icons";
import { sectionHead } from "../shared/sectionHead";
import { ApiError, rbx, thumb } from "../shared/api";
import { AVATAR_CSS, CATS_CSS } from "../shared/avatarView";
import { buildOutfitsPanel, OUTFIT_CSS } from "../shared/outfitView";
import { viewerId } from "../shared/session";
import { compactBadgeStat, INV_CATEGORIES, parseInventory, playingText, universeFromHref } from "../shared/btrextras";

const CSS = `
:is(.rx-bx-btn,.rx-pi-foot,.rx-pi-grid,.rx-outfits,.rx-pc)[hidden]{display:none!important}
.rx-bx-btn{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-radius:var(--rx-r2);border:1px solid var(--rx-line-strong);background:var(--rx-surface-0);color:var(--rx-text-strong);font:600 12px/1 var(--rx-font);cursor:pointer}
.rx-bx-btn:hover{background:var(--rx-hover)}.rx-bx-btn:disabled{opacity:.55;cursor:default}
#rx-pinv{margin-top:24px}
#rx-pinv .rx-sec-head{cursor:pointer;margin-bottom:0}
#rx-pinv .rx-cats{margin:var(--rx-s3) 0}
/* heading like the profile's other ones ("Favorites >"): no mark, arrow next to the title */
#rx-pinv .rx-sec-mark,#rx-pinv.rx-min .rx-pi-tg~.rx-sec-icon{display:none!important}
#rx-pinv .rx-sec-head{gap:0}
#rx-pinv .rx-sec-sp,#rx-pinv .rx-pi-tg~.rx-sec-icon{order:1}
#rx-pinv .rx-pi-tg svg{transition:transform var(--rx-dur-2) var(--rx-ease)}
#rx-pinv.rx-min .rx-pi-tg svg{transform:rotate(-90deg)}
#rx-pinv .rx-pi-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:12px;min-height:60px}
#rx-pinv .rx-pi-card{display:flex;flex-direction:column;gap:6px;color:var(--rx-text);text-decoration:none;min-width:0;animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
#rx-pinv .rx-pi-pic{aspect-ratio:1;border-radius:var(--rx-r2);background:var(--rx-surface-2);overflow:hidden;display:flex;align-items:center;justify-content:center}
#rx-pinv .rx-pi-pic img{width:100%;height:100%;object-fit:contain}
#rx-pinv .rx-pi-name{font-size:13px;font-weight:600;color:var(--rx-text-strong);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-pinv .rx-pi-card:hover .rx-pi-name{text-decoration:underline}
#rx-pinv .rx-pi-foot{display:flex;align-items:center;justify-content:center;gap:12px;margin-top:12px}
#rx-pinv .rx-pi-msg{grid-column:1/-1;padding:24px 8px;text-align:center;color:var(--rx-text-muted)}
#rx-pinv .rx-pi-pager{color:var(--rx-text-muted);font-size:13px;min-width:60px;text-align:center}
.rx-pc{display:inline-flex;align-items:center;gap:3px;margin-left:auto;color:var(--rx-text-muted);font:500 12px/1 var(--rx-font);white-space:nowrap}
.rx-pc-row{display:flex;align-items:center;gap:8px}
`;
const STYLE = "rx-bx-style";
const path = location.pathname.replace(/^\/[a-z]{2}(?:-[a-z]{2})?(?=\/)/i, "");
const posInt = (v: unknown) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0; };

// ── game page: compact badge stats ───────────────────────────────────────────
async function compactBadges(): Promise<void> {
  const box = await waitFor<HTMLElement>(".badge-container", 25000);
  if (!box) return;
  const fix = () => {
    box.querySelectorAll<HTMLElement>(".badge-stats-info").forEach((el) => {
      if (el.dataset.rxCb && el.dataset.rxCb === el.textContent) return;
      const c = compactBadgeStat(el.textContent);
      if (!c) return;
      el.dataset.rxCb = c.text; el.textContent = c.text; el.title = c.title;
    });
  };
  fix();
  watchList(box, fix, 150);
}

// ── profile: inventory ───────────────────────────────────────────────────────
const PAGE = 25;
const OPEN_KEY = "profileInventoryOpen";
// read now: Roblox's router rewrites the hash (to "#!#…") while the page loads. Links come from the hover preview (peek.ts).
const outfitLink = /rx-outfit(?:s|-(\d+))$/.exec(location.hash);

async function profileInventory(uid: number, s: Settings): Promise<void> {
  const [host, st] = await Promise.all([waitFor<HTMLElement>(".profile-content", 25000), chrome.storage.local.get(OPEN_KEY).catch(() => ({} as Record<string, unknown>))]);
  if (!host || document.getElementById("rx-pinv")) return;
  injectStyle(STYLE, `${CSS}${CATS_CSS}${AVATAR_CSS}${OUTFIT_CSS}`);
  let cat: (typeof INV_CATEGORIES)[number] | null = outfitLink ? null : INV_CATEGORIES[0]; // null = the Outfits tab
  let open = !!outfitLink || st[OPEN_KEY] === true, started = false, isPrivate = false;
  const cursors: string[] = [""]; let page = 0, next: string | null = null, busy = false;
  const grid = h("div", { class: "rx-pi-grid" });
  const pager = h("span", { class: "rx-pi-pager", role: "status" });
  const prev = h("button", { type: "button", class: "rx-bx-btn", disabled: true, "aria-label": "Previous page" }, icon("arrow-left", 14), "Previous") as HTMLButtonElement;
  const nxt = h("button", { type: "button", class: "rx-bx-btn", disabled: true, "aria-label": "Next page" }, "Next", icon("arrow-right", 14)) as HTMLButtonElement;
  const foot = h("div", { class: "rx-pi-foot" }, prev, pager, nxt);
  const tab = (label: string, c: typeof cat) => h("button", { type: "button", "aria-pressed": String(c === cat), onclick: () => {
    if (busy || c === cat) return;
    cat = c; cursors.length = 1; page = 0;
    for (const [b, v] of tabs) b.setAttribute("aria-pressed", String(v === c));
    void show();
  } }, label);
  const outfitsTab = tab("Outfits", null);
  const tabs: [HTMLElement, typeof cat][] = [...INV_CATEGORIES.map((c): [HTMLElement, typeof cat] => [tab(c.label, c), c]), [outfitsTab, null]];
  const outfits = buildOutfitsPanel({ uid, showPrices: () => !!s["profile.prices"], onLabel: (t) => { outfitsTab.textContent = t; } });
  const toggle = h("button", { type: "button", class: "rx-sec-icon rx-pi-tg", "aria-controls": "rx-pinv-body", "aria-label": "Show inventory" }, icon("chevron-down", 16));
  const head = sectionHead("Inventory", "Inventory on profiles", [toggle]);
  const body = h("div", { class: "rx-co", id: "rx-pinv-body" }, h("div", { class: "rx-co-in" },
    h("div", { class: "rx-cats", role: "group", "aria-label": "Inventory category" }, tabs.map(([b]) => b)), outfits.el, grid, foot));
  const sec = h("div", { id: "rx-pinv", class: "section" }, head, body);
  const setOpen = (v: boolean) => {
    open = v;
    sec.classList.toggle("rx-min", !v);
    toggle.setAttribute("aria-expanded", String(v));
  };
  setOpen(open);
  // the whole header opens it; its settings button keeps its own click
  head.addEventListener("click", (e) => {
    const b = (e.target as Element).closest("button");
    if (b && b !== toggle) return;
    setOpen(!open);
    void chrome.storage.local.set({ [OPEN_KEY]: open });
    if (open) start();
  });
  const msg = (t: string) => grid.replaceChildren(h("div", { class: "rx-pi-msg", role: "status" }, t));
  const hrefFor = (r: { id: number; type: string }) => r.type === "Place" ? `https://www.roblox.com/games/${r.id}` : /^(Model|Decal|Audio|MeshPart|Plugin|Animation|Video)$/.test(r.type) ? `https://create.roblox.com/store/asset/${r.id}` : `https://www.roblox.com/catalog/${r.id}`;

  async function show() {
    outfits.el.hidden = !!cat; grid.hidden = !cat; foot.hidden = !cat || isPrivate;
    if (!cat) { outfits.ensureLoaded(); return; }
    if (isPrivate) { msg("This inventory is private."); return; } // outfits are public either way
    busy = true; prev.disabled = nxt.disabled = true;
    msg("Loading…");
    const types = cat.types.join(",");
    const r = await rbx<unknown>(`https://inventory.roblox.com/v2/users/${uid}/inventory?assetTypes=${types}&limit=${PAGE}&sortOrder=Desc${cursors[page] ? `&cursor=${encodeURIComponent(cursors[page])}` : ""}`, { ttl: 120_000, retry429: false }).catch((e) => e as Error);
    busy = false;
    if (r instanceof Error) { if (r instanceof ApiError && r.status === 403) { isPrivate = true; void show(); } else msg("Couldn't load the inventory. Try again in a moment."); return; }
    const { rows, next: n } = parseInventory(r);
    next = n;
    pager.textContent = `Page ${page + 1}`;
    prev.disabled = page === 0; nxt.disabled = !next;
    if (!rows.length) { msg(page ? "No more items." : `No ${cat.label.toLowerCase()} to show.`); return; }
    grid.replaceChildren(...rows.map((row) => {
      const pic = h("div", { class: "rx-pi-pic" });
      void thumb("assets", row.id, "150x150").then((u) => { if (u) pic.append(h("img", { src: u, alt: "", loading: "lazy" })); });
      return h("a", { class: "rx-pi-card", href: hrefFor(row), title: row.name }, pic, h("div", { class: "rx-pi-name" }, row.name));
    }));
  }
  prev.addEventListener("click", () => { if (page > 0 && !busy) { page--; void show(); } });
  nxt.addEventListener("click", () => { if (next && !busy) { cursors[page + 1] = next; page++; void show(); } });

  function start() {
    if (started) return;
    started = true;
    if (!cat) { void show(); if (outfitLink?.[1]) outfits.openOutfit(Number(outfitLink[1])); }
    else msg("Loading…");
    busy = !!cat;
    void rbx<{ canView?: boolean }>(`https://inventory.roblox.com/v1/users/${uid}/can-view-inventory`, { ttl: 300_000, retry429: false }).catch(() => null).then((can) => {
      isPrivate = can?.canView === false; // a failed check is not "private": show() reports its own errors
      busy = false;
      if (cat) void show();
    });
  }
  host.append(sec);
  // nothing is requested while it is closed; left open last time, it loads once it is near the screen
  if (outfitLink) { start(); sec.scrollIntoView({ block: "start" }); }
  else if (open) {
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); start(); } }, { rootMargin: "200px 0px" });
    io.observe(sec);
  }
}

// ── home: player counts on game tiles that show none ─────────────────────────
async function homePlayerCounts(): Promise<void> {
  if (!(await viewerId())) return;
  const box = await waitFor<HTMLElement>("#HomeContainer .game-home-page-container", 25000);
  if (!box) return;
  injectStyle(STYLE, CSS);
  const counts = new Map<number, number>();
  const want = new Set<number>();
  let timer = 0;
  const paint = (tile: HTMLElement, n: number) => {
    if (tile.querySelector(".rx-pc")) return;
    const chip = h("span", { class: "rx-pc", title: `${n.toLocaleString()} playing now` }, h("span", { class: "icon-filled-person-play", "aria-hidden": "true" }), playingText(n));
    const foot = tile.querySelector<HTMLElement>(".sdui-game-tile-footer-row, .sdui-game-tile-footer, .wide-game-tile-metadata");
    if (foot) { foot.classList.add("rx-pc-row"); foot.append(chip); } else tile.append(h("div", { class: "rx-pc-row" }, chip));
  };
  const flush = async () => {
    timer = 0;
    const ids = [...want].slice(0, 50);
    ids.forEach((i) => want.delete(i));
    if (!ids.length) return;
    const r = await rbx<{ data?: { id?: number; playing?: number }[] }>(`https://games.roblox.com/v1/games?universeIds=${ids.join(",")}`, { ttl: 120_000, retry429: false }).catch(() => null);
    for (const g of r?.data ?? []) if (posInt(g.id) && typeof g.playing === "number") counts.set(g.id!, g.playing);
    box.querySelectorAll<HTMLElement>("[data-rx-pc]").forEach((t) => { const n = counts.get(Number(t.dataset.rxPc)); if (n !== undefined) paint(t, n); });
    if (want.size) timer = window.setTimeout(flush, 150);
  };
  const io = new IntersectionObserver((es) => {
    for (const e of es) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      const u = Number((e.target as HTMLElement).dataset.rxPc);
      if (counts.has(u)) paint(e.target as HTMLElement, counts.get(u)!); else want.add(u);
    }
    if (want.size && !timer) timer = window.setTimeout(flush, 150);
  }, { rootMargin: "200px" });
  // two tile kinds: SDUI tiles (universe id in the link) and the logged-in Home's classic
  // li.hover-game-tile, whose element id is the universe id (live-checked 2026-12-15)
  const scan = () => box.querySelectorAll<HTMLElement>(".sdui-game-tile:not([data-rx-pc]), li.hover-game-tile:not([data-rx-pc])").forEach((tile) => {
    if (tile.closest(".friend-carousel-container, .react-friends-carousel-container")) return;
    const classic = tile.matches("li.hover-game-tile");
    const u = classic ? (/^\d{1,20}$/.test(tile.id) ? Number(tile.id) : null) : universeFromHref(tile.querySelector("a[href]")?.getAttribute("href"));
    const shown = classic
      ? /playing/i.test(tile.querySelector(".wide-game-tile-metadata, .game-card-info")?.textContent ?? "")
      : !!(tile.querySelector('[data-testid="tile-footer-right"]')?.textContent ?? "").trim();
    tile.dataset.rxPc = u && !shown ? String(u) : "0";
    if (tile.dataset.rxPc !== "0") io.observe(tile);
  });
  scan();
  watchList(box, scan, 300);
}

// ── router ───────────────────────────────────────────────────────────────────
void loadSettings().then((s) => {
  const game = /^\/games\/\d{1,20}(?:\/|$)/i.test(path);
  const prof = /^\/users\/(\d{1,20})\/profile/i.exec(path);
  if (game) { if (s["games.badges"] !== false && s["games.compactBadges"] === true) void compactBadges(); }
  else if (prof) { if (s["profile.inventory"] === true) void profileInventory(Number(prof[1]), s); }
  else if (/^\/home\/?$/i.test(path)) { if (s["home.playerCounts"] === true) void homePlayerCounts(); }
});
