// Adapted from RoAvatar (GPL-3.0) public/background-script.js ("fetch" message)@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
// The Roblox API proxy of the ROXTRA Avatar Editor (extension page avatar/page/index.html, src/avatarapp). Only that page may use it
// (checked by sender id + URL), only https://*.roblox.com URLs (never contentdelivery, never another host), and only the methods the
// editor needs. Sends the login cookies like Roblox's own editor does (credentials: include). Nothing is logged or stored.
const PAGE = () => chrome.runtime.getURL("avatar/page/");
const METHODS = new Set(["GET", "POST", "PATCH", "DELETE"]);
const MAX_BODY = 1 << 20;

/** The one URL check: https, a roblox.com host, no credentials in the URL. */
export function allowedUrl(raw: unknown): URL | null {
  if (typeof raw !== "string" || raw.length > 4096) return null;
  let u: URL;
  try { u = new URL(raw); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  if (!/(^|\.)roblox\.com$/.test(u.hostname) || u.hostname === "contentdelivery.roblox.com") return null;
  return u;
}

const b64 = (buf: ArrayBuffer) => { let s = ""; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };

chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (msg?.type !== "rxav-fetch") return;
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(PAGE())) return;
  const url = allowedUrl(msg.url), method = String(msg.method ?? "GET").toUpperCase();
  if (!url || !METHODS.has(method) || (msg.body != null && (typeof msg.body !== "string" || msg.body.length > MAX_BODY))) { respond({ status: 400, headers: {}, text: "{}" }); return; }
  const headers: Record<string, string> = {};
  if (msg.headers && typeof msg.headers === "object") for (const [k, v] of Object.entries(msg.headers)) {
    if (typeof v === "string" && /^(content-type|x-csrf-token|accept|roblox-assetformat|roblox-place-id|roblox-browser-asset-request)$/i.test(k)) headers[k] = v;
  }
  fetch(url.href, { method, headers, body: method === "GET" ? undefined : msg.body ?? undefined, credentials: "include", cache: "no-store" })
    .then(async (r) => {
      const h = Object.fromEntries(r.headers.entries()), type = r.headers.get("content-type") ?? "";
      if (!type || /json|text|xml/i.test(type)) respond({ status: r.status, headers: h, text: await r.text() });
      else respond({ status: r.status, headers: h, text: "", b64: b64(await r.arrayBuffer()) });
    })
    .catch(() => respond({ status: 500, headers: {}, text: "{}" }));
  return true;
});
