// Live "Updated" time on game pages (games.updatedAgo): Roblox's Updated stat ("12/18/2026") becomes "12 minutes ago" /
// "3 hours ago" / "Yesterday" / the date, with the exact time in a tooltip, and keeps counting while the tab is open.
// A lazy ES module (content/updated-ui.js), imported by pages/game.ts only while the setting is on.
// Cost: one games API read when the page opens, then ONE timer (shared/updatedAgo.ts: every 30 s under an hour, every 5 min after,
// paused while the tab is hidden) that rewrites one text node only when it changes, and re-reads `updated` every 5 min while visible.
// Markup (live 2026-12-18): ul.game-stat-container > li.game-stat > p.text-label "Updated" + p.text-lead "12/18/2026". Roblox's own value
// stays in the page (hidden), ours is a sibling with the same classes, so React's node is never edited.
import { rbx } from "../shared/api";
import { h, injectStyle, waitFor } from "../shared/dom";
import { agoText, exactText, startLive } from "../shared/updatedAgo";
import { gameContext } from "./gameTab";

const CSS = `.rx-upd-li>.text-lead:not(.rx-upd){display:none!important}.rx-upd{white-space:normal}`;
const LABEL = /^(last )?updated$/i;

/** The first read shares api.ts's cache with the overview strip (gameOverview.ts, same URL); the 5-minute re-checks are always live. */
async function readUpdated(universeId: number, fresh = false): Promise<number | null> {
  const r = await rbx<{ data?: { updated?: string }[] }>(`https://games.roblox.com/v1/games?universeIds=${universeId}`, fresh ? { ttl: 0, fresh: true, retry429: false } : { ttl: 50_000, retry429: false }).catch(() => null);
  const t = Date.parse(r?.data?.[0]?.updated ?? "");
  return Number.isFinite(t) ? t : null;
}

/** The Updated stat: by its label, else (another language) the stat whose value is the same calendar day as `t`. */
function findStat(t: number): HTMLElement | null {
  const stats = [...document.querySelectorAll<HTMLElement>(".game-stat")];
  const byLabel = stats.find((s) => LABEL.test(s.querySelector(".text-label")?.textContent?.trim() ?? ""));
  if (byLabel) return byLabel;
  const day = new Date(t).toDateString();
  return stats.find((s) => { const v = Date.parse(s.querySelector(".text-lead")?.textContent?.trim() ?? ""); return Number.isFinite(v) && new Date(v).toDateString() === day; }) ?? null;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

void (async () => {
  const ctx = await gameContext();
  if (!ctx) return;
  const t0 = await readUpdated(ctx.universeId);
  if (!t0 || !await waitFor(".game-stat", 20000)) return;
  injectStyle("rx-upd-css", CSS);
  let out: HTMLElement | null = null;
  /** Our value element, (re)attached if Roblox redrew its stats. */
  const target = (t: number): HTMLElement | null => {
    if (out?.isConnected) return out;
    const li = findStat(t);
    if (!li) return null;
    out = li.querySelector<HTMLElement>(":scope > .rx-upd") ?? h("p", { class: "text-lead font-caption-body rx-upd", "data-rx": "updated" });
    li.classList.add("rx-upd-li");
    li.append(out);
    return out;
  };
  startLive(t0, {
    now: Date.now, setTimeout: (fn, ms) => setTimeout(fn, ms), clearTimeout: (id) => clearTimeout(id as number),
    hidden: () => document.visibilityState === "hidden",
    onVisibility: (fn) => document.addEventListener("visibilitychange", fn),
    fetch: () => readUpdated(ctx.universeId, true),
    render: (t) => {
      const el = target(t);
      if (!el) return;
      const text = cap(agoText(t, Date.now())), tip = "Updated " + exactText(t);
      if (el.textContent !== text) el.textContent = text;
      if (el.title !== tip) { el.title = tip; el.dataset.rxTime = new Date(t).toISOString(); }
    },
  });
})();
