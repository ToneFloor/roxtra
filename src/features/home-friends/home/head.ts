// The address of my own picture in the greeting, kept a day as {uid,url,t} like 0.8.0 did, so not every visit to Home asks for it.
// It is in the page's localStorage: a page script can write anything there, so it only counts for this user, this day and Roblox's picture servers.
const KEY = "rx.motd.head", DAY = 86_400_000;

export function keptHead(uid: number): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "") as { uid?: unknown; url?: unknown; t?: unknown } | null, age = typeof v?.t === "number" ? Date.now() - v.t : -1;
    if (v?.uid !== uid || typeof v.url !== "string" || !(age >= 0 && age < DAY)) return null;
    return /^https:\/\/[a-z0-9-]+\.rbxcdn\.com\/[^\s"'<>\\]+$/i.test(v.url) && v.url.length < 2000 ? v.url : null;
  } catch { return null; } // nothing there, broken, or storage is blocked
}
/** null: forget it, so the next visit asks again. */
export function keepHead(uid: number, url: string | null): void {
  try { if (url) localStorage.setItem(KEY, JSON.stringify({ uid, url, t: Date.now() })); else localStorage.removeItem(KEY); } catch { /* storage is blocked */ }
}
