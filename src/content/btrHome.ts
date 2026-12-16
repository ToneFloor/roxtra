// BTRoblox-style extras (feature ideas from BTRoblox; all code, CSS and icons are ROXTRA's own), Home: player counts on game tiles that lack one (home.playerCounts).
// Split from the old content/btrextras.ts so each page gets only its own part (the catalog and item parts live in itemextras.ts).
// Efficiency: one settings read; the shared waitFor; observers only on the list a feature decorates (never the page).
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor, watchList } from "../shared/dom";
import { rbx } from "../shared/api";
import { viewerId } from "../shared/session";
import { playingText, universeFromHref } from "../shared/btrextras";

const CSS = `
.rx-pc{display:inline-flex;align-items:center;gap:3px;margin-left:auto;color:var(--rx-text-muted);font:500 12px/1 var(--rx-font);white-space:nowrap}
.rx-pc-row{display:flex;align-items:center;gap:8px}
`;
const STYLE = "rx-bx-style";
const posInt = (v: unknown) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : 0; };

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

if (/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?home\/?$/i.test(location.pathname)) {
  void loadSettings().then((s) => { if (s["home.playerCounts"] === true) void homePlayerCounts(); });
}
