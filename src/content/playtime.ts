// "Played X h" chip on /games/<placeId> pages. Preferred source: Roblox's own 7-day screen time for this experience (one request, works with
// tracking off). Fallback: the totals written by the background tracker on this device. Shows nothing when neither has anything.
// Playtime is per Roblox account: the chip reads only the signed-in account's own keys (and nothing when logged out).
import { h, injectStyle, waitFor } from "../shared/dom";
import { loadSettings, watchSettings } from "../shared/settingsCore";
import { viewerId } from "../shared/session";
import { rbx } from "../shared/api";
import {
  K_GAMES, WEEKLY_SCREENTIME_URL, dayKey, formatDuration, formatHours, mergeMonths, migratePlaytime, playtimeKeys, totalInWindow, universeForPlace, weeklyMinutesFor,
  type GameInfo,
} from "../shared/playtime";
import { scopedKey } from "../shared/userScope";

const CHIP = "rx-playtime-chip";
const placeId = Number(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?games\/(\d+)/i.exec(location.pathname)?.[1] ?? 0);

const CSS = `
#${CHIP}{display:inline-flex;align-items:center;gap:6px;margin:6px 0 2px;padding:3px 10px;border-radius:999px;
  font-family:inherit;font-size:12px;color:var(--rx-text-strong);background:var(--rx-surface-2);
  border:1px solid var(--rx-line);cursor:pointer;user-select:none}
#${CHIP}:hover{border-color:var(--rx-emph)}
#${CHIP} i{width:8px;height:8px;border-radius:50%;background:var(--rx-primary);display:inline-block}`;

/** What the tracker on this device knows about the game (null when tracking never recorded anything for it). */
async function local(uid: number, universe: string | null): Promise<{ total: number; w7: number; w30: number } | null> {
  await migratePlaytime(chrome.storage.local, uid, Date.now());
  const store = await chrome.storage.local.get(playtimeKeys(dayKey(Date.now()), uid));
  const days = mergeMonths(store, uid);
  if (!Object.keys(days).length) return null;
  const u = universe ?? universeForPlace((store[scopedKey(K_GAMES, uid) ?? ""] as Record<string, GameInfo>) ?? {}, placeId);
  if (!u) return null;
  const today = dayKey(Date.now());
  const total = totalInWindow(days, today, 400, u);
  return total > 0 ? { total, w7: totalInWindow(days, today, 7, u), w30: totalInWindow(days, today, 30, u) } : null;
}

async function build(): Promise<HTMLElement | null> {
  const uid = await viewerId();
  if (!uid) return null; // logged out: there is no account whose playtime this could be
  // the universe: from what the tracker recorded for this place, else from the page itself
  const gk = scopedKey(K_GAMES, uid) ?? "";
  const recorded = universeForPlace(((await chrome.storage.local.get(gk))[gk] as Record<string, GameInfo>) ?? {}, placeId);
  const universe = recorded ?? (await waitFor<HTMLElement>("#game-detail-meta-data", 8000))?.getAttribute("data-universe-id") ?? null;
  // Roblox's own 7-day screen time first: it needs no tracking and no background timer. A game outside Roblox's top list (or any failure) falls back to the tracker.
  const roblox = universe ? weeklyMinutesFor(await rbx<unknown>(WEEKLY_SCREENTIME_URL, { private: true, ttl: 600_000, retry429: false }).catch(() => null), universe) : null;
  const mine = await local(uid, universe);
  if (roblox === null && !mine) return null;
  const tracked = mine ? `Tracked on this device: last 7 days ${formatDuration(mine.w7)}, last 30 days ${formatDuration(mine.w30)}, total ${formatDuration(mine.total)}. ` : "";
  const title = roblox !== null ? `Roblox's own screen time for the last 7 days. ${tracked}Click to open your Playtime page.` : `${tracked}Click to open your Playtime page.`;
  return h("button", { id: CHIP, class: CHIP, type: "button", title, "data-source": roblox !== null ? "roblox" : "tracker",
    onclick: () => { void chrome.runtime.sendMessage({ type: "rx-open-playtime" }); } },
    h("i"), roblox !== null ? `Played ${formatHours(roblox)} this week` : `Played ${formatHours(mine!.total)}`);
}

async function mount() {
  const s = await loadSettings();
  document.getElementById(CHIP)?.remove();
  if (s["playtime.chip"] !== true || !placeId) return;
  const chip = await build();
  if (!chip) return;
  const row = await waitFor<HTMLElement>(".game-title-container .game-title-row", 15000);
  if (!row) return;
  injectStyle("rx-playtime-style", CSS);
  document.getElementById(CHIP)?.remove();
  const slot = document.getElementById("rx-ov-pt"); // the game overview strip (gameOverview.ts), when it is on
  slot ? slot.append(chip) : row.insertAdjacentElement("afterend", chip);
}

void mount();
watchSettings(() => void mount());
