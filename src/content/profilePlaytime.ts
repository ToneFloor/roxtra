// "Your playtime" on your OWN profile (profile.playtime): a heatmap and the most played games from the log ROXTRA keeps on this device
// (only if you turned "Keep a local playtime log" on; nothing is drawn otherwise). Never shown on other profiles, nothing is shared.
// The only requests are public game names/icons for the few games listed, once the section is on screen.
// Adapted from RoValra (GPL-3.0) src/content/features/profile/playtime.js@4c2206d (the local part only; sharing needs RoValra's server
// and is not ported). Modified for Roxtra.
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { rbx, thumb } from "../shared/api";
import { viewerId } from "../shared/session";
import { OTHER, UNKNOWN, buildGrid, dayKey, dayTotals, formatDuration, mergeMonths, migratePlaytime, playtimeKeys, topGames, totalInWindow } from "../shared/playtime";

const uid = Number(/\/users\/(\d+)\//.exec(location.pathname)?.[1] ?? 0);
const WEEKS = 26;

const CSS = `
.rx-ppt{margin:24px 0;padding:16px;border-radius:12px;background:var(--rx-surface-2);color:var(--rx-text-strong);font-family:var(--rx-font);clear:both}
.rx-ppt h2{margin:0 0 4px;font-size:20px;padding:0}
.rx-ppt .rx-ppt-sub{color:var(--rx-text-muted);font-size:13px;margin-bottom:12px}
.rx-ppt-grid{display:grid;grid-template-columns:repeat(${WEEKS},minmax(0,14px));grid-template-rows:repeat(7,auto);grid-auto-flow:column;gap:3px;margin-bottom:12px}
.rx-ppt-grid i{aspect-ratio:1;border-radius:3px;background:var(--rx-surface-3)}
.rx-ppt-grid i.e{background:transparent}
.rx-ppt-grid i.l1{background:color-mix(in srgb,var(--rx-brand) 28%,var(--rx-surface-3))}.rx-ppt-grid i.l2{background:color-mix(in srgb,var(--rx-brand) 50%,var(--rx-surface-3))}
.rx-ppt-grid i.l3{background:color-mix(in srgb,var(--rx-brand) 75%,var(--rx-surface-3))}.rx-ppt-grid i.l4{background:var(--rx-brand)}
.rx-ppt-games{display:grid;gap:8px}
.rx-ppt-games a{display:grid;grid-template-columns:36px 1fr auto;gap:10px;align-items:center;color:inherit;text-decoration:none;font-size:14px}
.rx-ppt-games a>span:first-child{width:36px;height:36px;border-radius:8px;background:var(--rx-surface-3);overflow:hidden}
.rx-ppt-games img{width:100%;height:100%}
.rx-ppt-games a>span:nth-child(2){overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
`;

async function main() {
  const s = await loadSettings();
  if (!s["profile.playtime"] || !uid || (await viewerId()) !== uid) return;
  const today = dayKey(Date.now());
  await migratePlaytime(chrome.storage.local, uid, Date.now());
  const days = mergeMonths(await chrome.storage.local.get(playtimeKeys(today, uid)), uid);
  const totals = dayTotals(days);
  if (!Object.keys(totals).length) return; // nothing tracked: no section
  const host = await waitFor<HTMLElement>(".profile-content", 25_000);
  if (!host || host.querySelector(".rx-ppt")) return;
  injectStyle("rx-profile-playtime", CSS);
  const { cols } = buildGrid(today, totals, WEEKS);
  const top = topGames(days, today, 30, 8).filter((g) => g.u !== OTHER && g.u !== UNKNOWN).slice(0, 5);
  const rows = top.map((g) => ({ ...g, pic: h("span"), name: h("span", null, "Experience"), link: null as unknown as HTMLAnchorElement }));
  for (const r of rows) r.link = h("a", { "data-rx-universe": r.u }, r.pic, r.name, h("b", null, formatDuration(r.minutes))) as HTMLAnchorElement;
  const card = h("section", { class: "rx-ppt", "data-rx": "profile-playtime" },
    h("h2", null, "Your playtime"),
    h("div", { class: "rx-ppt-sub" }, `Last 7 days ${formatDuration(totalInWindow(days, today, 7))} · last 30 days ${formatDuration(totalInWindow(days, today, 30))}. Tracked on this device; only you see it.`),
    h("div", { class: "rx-ppt-grid", role: "img", "aria-label": `Playtime per day over the last ${WEEKS} weeks` },
      cols.flat().map((c) => (c ? h("i", { class: c.level ? "l" + c.level : "", title: `${c.day}: ${formatDuration(c.minutes)}` }) : h("i", { class: "e" })))),
    rows.length ? h("div", { class: "rx-ppt-games" }, rows.map((r) => r.link)) : null);
  host.append(card);
  if (!rows.length) return;
  const names = async () => {
    const g = await rbx<{ data?: { id: number; name: string; rootPlaceId: number }[] }>(`https://games.roblox.com/v1/games?universeIds=${rows.map((r) => r.u).join(",")}`, { ttl: 600_000 }).catch(() => null);
    for (const r of rows) {
      const x = g?.data?.find((d) => String(d.id) === r.u);
      if (x) { r.name.textContent = x.name; if (x.rootPlaceId > 0) r.link.href = `/games/${x.rootPlaceId}/-`; }
      void thumb("games/icons", Number(r.u)).then((url) => { if (url) r.pic.replaceChildren(h("img", { alt: "", src: url })); }).catch(() => undefined);
    }
  };
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); void names(); } });
  io.observe(card);
}

void main();
