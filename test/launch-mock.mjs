// Shared e2e helper for ROXTRA's game launcher (src/shared/robloxLaunch.ts). Mocks auth.roblox.com (client assertion + authentication
// ticket with the real X-CSRF-TOKEN handshake and CORS), and captures the URI the launcher hands to the browser: a page-level click
// listener on <a> elements with a roblox: / roblox-player: href (the hidden anchor the launcher clicks), which stands in for the
// protocol prompt. Routes registered after a catch-all abort take precedence (Playwright matches the newest route first).
export const TICKET = "MOCKTICKET0123456789abcdefABCDEF-launch";
const ORIGIN = "https://www.roblox.com";
const base = { "access-control-allow-origin": ORIGIN, "access-control-allow-credentials": "true" };
const pre = { ...base, "access-control-allow-headers": "content-type,x-csrf-token,x-bound-auth-token", "access-control-allow-methods": "GET,POST,OPTIONS" };

/** state.fail = true makes the ticket request answer 401 (signed out): the launcher must fall back to roblox://.
 *  state.handshake = false skips the 403 CSRF handshake (as when the page's meta csrf-token is current; suites that count console errors). */
export async function mockLaunch(ctxOrPage, state = {}) {
  state.tickets = []; state.assertions = 0;
  await ctxOrPage.route(/^https:\/\/auth\.roblox\.com\/v1\/client-assertion\/?$/, (r) => {
    if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    state.assertions++;
    r.fulfill({ status: 200, headers: { ...base, "content-type": "application/json" }, body: JSON.stringify({ clientAssertion: "mock-assertion" }) });
  });
  await ctxOrPage.route(/^https:\/\/auth\.roblox\.com\/v1\/authentication-ticket\/?$/, async (r) => {
    const q = r.request();
    if (q.method() === "OPTIONS") return r.fulfill({ status: 204, headers: pre });
    const h = await q.allHeaders();
    state.tickets.push({ method: q.method(), csrf: h["x-csrf-token"] ?? "", referer: h.referer ?? "", origin: h.origin ?? "", body: q.postData() ?? "" });
    const expose = { ...base, "access-control-expose-headers": "rbx-authentication-ticket,x-csrf-token", "content-type": "application/json" };
    if (state.fail) return r.fulfill({ status: 401, headers: expose, body: "{}" });
    if (state.handshake !== false && h["x-csrf-token"] !== "mock-csrf") return r.fulfill({ status: 403, headers: { ...expose, "x-csrf-token": "mock-csrf" }, body: "{}" });
    r.fulfill({ status: 200, headers: { ...expose, "rbx-authentication-ticket": TICKET }, body: "{}" });
  });
  return state;
}

/** Page script: records launcher URIs in window[key] and stops the anchor (no OS prompt in tests). */
export const captureLaunches = (key = "__launch") => `(() => { window[${JSON.stringify(key)}] = window[${JSON.stringify(key)}] || [];
  document.addEventListener("click", (e) => { const a = e.target && e.target.closest && e.target.closest("a");
    if (a && /^roblox(-player)?:/.test(a.getAttribute("href") || "")) { window[${JSON.stringify(key)}].push(a.getAttribute("href")); e.preventDefault(); } }, true); })();`;

/** roblox-player:1+launchmode:play+… -> { ticket, request, placeId, gameId, accessCode, linkCode, userId, origin } (null if not one). */
export function parsePlayer(uri) {
  if (typeof uri !== "string" || !uri.startsWith("roblox-player:1+launchmode:play+")) return null;
  const parts = Object.fromEntries(uri.slice(14).split("+").slice(1).map((p) => { const i = p.indexOf(":"); return [p.slice(0, i), decodeURIComponent(p.slice(i + 1))]; }));
  const u = new URL(parts.placelauncherurl);
  if (u.origin + u.pathname !== "https://www.roblox.com/Game/PlaceLauncher.ashx") return null;
  const q = Object.fromEntries(u.searchParams);
  return { ticket: parts.gameinfo, request: q.request, placeId: q.placeId, gameId: q.gameId, accessCode: q.accessCode, linkCode: q.linkCode, userId: q.userId, origin: q.joinAttemptOrigin };
}
/** True when `uri` is the launcher's roblox-player: URI with the mocked ticket and exactly these PlaceLauncher fields. */
export function isLaunch(uri, want) {
  const p = parsePlayer(uri);
  return !!p && p.ticket === TICKET && p.origin === "Roxtra" && Object.entries(want).every(([k, v]) => (v instanceof RegExp ? v.test(p[k] ?? "") : p[k] === v));
}
