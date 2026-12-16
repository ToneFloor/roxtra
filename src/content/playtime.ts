// "Played X h" chip on /games/<placeId> pages, from local data only (no network at all).
// Reads the totals written by the background tracker; shows nothing when there is nothing to show.
// Playtime is per Roblox account: the chip reads only the signed-in account's own keys (and nothing when logged out).
import { h, injectStyle, waitFor } from "../shared/dom";
import { loadSettings, watchSettings } from "../shared/settingsCore";
import { viewerId } from "../shared/session";
import {
  K_GAMES, dayKey, formatDuration, formatHours, mergeMonths, migratePlaytime, playtimeKeys, totalInWindow, universeForPlace,
  type GameInfo,
} from "../shared/playtime";
import { scopedKey } from "../shared/userScope";

const CHIP = "rx-playtime-chip";
const placeId = Number(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?games\/(\d+)/i.exec(location.pathname)?.[1] ?? 0);

const CSS = `
#${CHIP}{display:inline-flex;align-items:center;gap:6px;margin:6px 0 2px;padding:3px 10px;border-radius:999px;
  font:600 12px/1.6 inherit;color:var(--rx-text-strong);background:var(--rx-surface-2);
  border:1px solid var(--rx-line);cursor:pointer;user-select:none}
#${CHIP}:hover{border-color:var(--rx-emph)}
#${CHIP} i{width:8px;height:8px;border-radius:50%;background:var(--rx-primary);display:inline-block}`;

async function build(): Promise<HTMLElement | null> {
  const uid = await viewerId();
  if (!uid) return null; // logged out: there is no account whose playtime this could be
  await migratePlaytime(chrome.storage.local, uid, Date.now());
  const store = await chrome.storage.local.get(playtimeKeys(dayKey(Date.now()), uid));
  const days = mergeMonths(store, uid);
  if (!Object.keys(days).length) return null;
  let u = universeForPlace((store[scopedKey(K_GAMES, uid) ?? ""] as Record<string, GameInfo>) ?? {}, placeId);
  if (!u) {
    // a place we have not recorded: the page itself tells us its universe
    const meta = await waitFor<HTMLElement>("#game-detail-meta-data", 8000);
    u = meta?.getAttribute("data-universe-id") ?? null;
  }
  if (!u) return null;
  const today = dayKey(Date.now());
  const total = totalInWindow(days, today, 400, u);
  if (total <= 0) return null;
  const chip = h("a", { id: CHIP, class: CHIP, role: "button", title: `Last 7 days: ${formatDuration(totalInWindow(days, today, 7, u))}, last 30 days: ${formatDuration(totalInWindow(days, today, 30, u))}, tracked total: ${formatDuration(total)}. Click to open your Playtime page.`,
    onclick: () => { void chrome.runtime.sendMessage({ type: "rx-open-playtime" }); } },
    h("i"), `Played ${formatHours(total)}`);
  return chip;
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
  row.insertAdjacentElement("afterend", chip);
}

void mount();
watchSettings(() => void mount());
