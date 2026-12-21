// Favourite / unfavourite one asset for the Creator Store button (content/creatorHub.ts, item.storeFavorite). It runs here because
// catalog does not expose its CSRF token to create.roblox.com. Only that page's content script may ask, only while the switch is on,
// and only for the account that page showed.
// Adapted from RoValra (GPL-3.0) src/content/features/create.roblox.com/favoriteAsset.js@4c2206d, https://github.com/NotValra/RoValra.
import { loadSettings } from "../shared/settingsCore";

export async function setFavorite(assetId: number, on: boolean, userId: number): Promise<{ ok: boolean; error?: string }> {
  if (!Number.isSafeInteger(assetId) || assetId <= 0 || !Number.isSafeInteger(userId) || userId <= 0) return { ok: false };
  if ((await loadSettings())["item.storeFavorite"] !== true) return { ok: false, error: "This button is turned off in ROXTRA." };
  const me = await fetch("https://users.roblox.com/v1/users/authenticated", { credentials: "include", cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (me?.id !== userId) return { ok: false, error: "The signed-in account changed. Reload the page." };
  const url = `https://catalog.roblox.com/v1/favorites/users/${userId}/assets/${assetId}/favorite`;
  const send = (token: string) => fetch(url, { method: on ? "POST" : "DELETE", credentials: "include", headers: token ? { "x-csrf-token": token } : {} });
  let r = await send("");
  const token = r.status === 403 ? r.headers.get("x-csrf-token") : null;
  if (token) r = await send(token);
  return r.ok ? { ok: true } : { ok: false, error: r.status === 429 ? "Roblox says to slow down. Try again in a minute." : undefined };
}

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (msg?.type !== "rx-cs-favorite" || sender.id !== chrome.runtime.id || !sender.url?.startsWith("https://create.roblox.com/") || typeof msg.favorite !== "boolean") return;
  setFavorite(msg.assetId, msg.favorite, msg.userId).then(respond, () => respond({ ok: false }));
  return true;
});
