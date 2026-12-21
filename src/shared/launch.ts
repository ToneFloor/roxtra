// What a launch button carries: joinGame() (starts Roblox through the lazy launcher, shared/robloxLaunch.ts), a call that loads the
// "Opening Roblox…" notice (launchNotice.ts, its own module) only when used, and a check for a thumbnail the page already shows.
import type { Launch } from "./launchNotice";

/** What to join. public = Roblox picks the server; server = one server (job id); private = a private server by access or link code; follow = a user. */
export type JoinTarget =
  | { kind: "public"; placeId: number }
  | { kind: "server"; placeId: number; jobId: string }
  | { kind: "private"; placeId: number; accessCode?: string; linkCode?: string }
  | { kind: "follow"; userId: number };

/** The roblox:// deep link used only when no ticket comes back (old launch path; needs the "roblox" protocol registered by the player). */
export function fallbackUrl(t: JoinTarget): string {
  const q = new URLSearchParams();
  if (t.kind === "follow") q.set("userId", String(t.userId));
  else {
    q.set("placeId", String(t.placeId));
    if (t.kind === "server") q.set("gameInstanceId", t.jobId);
    if (t.kind === "private") { if (t.accessCode) q.set("accessCode", t.accessCode); if (t.linkCode) q.set("linkCode", t.linkCode); }
  }
  return `roblox://experiences/start?${q}`;
}

/** Hand an external-protocol URI to the browser: a hidden top-level <a> click. It is a renderer navigation that carries the click's
 *  transient user activation (Chromium/Brave only show the "Open Roblox?" prompt with one), never unloads the page or fires its
 *  beforeunload (location.href can), and is the same path Roblox-site launchers use. */
export function openUri(uri: string): void {
  const a = document.createElement("a");
  a.href = uri; a.rel = "noreferrer"; a.hidden = true;
  (document.body ?? document.documentElement).append(a);
  try { a.click(); } finally { a.remove(); }
}

/** Start Roblox. Call ONLY synchronously inside a trusted click handler (or the Queue to join launch the user armed): the launcher starts
 *  the ticket request at once, so put any place/server lookup in `target` as a promise instead of awaiting it first. Resolves to what
 *  opened: "player" (Roblox's own launch: ticket + roblox-player:), "fallback" (roblox:// link), "none" (no target). */
export function joinGame(target: JoinTarget | null | PromiseLike<JoinTarget | null>, fallback?: (t: JoinTarget) => void): Promise<"player" | "fallback" | "none"> {
  const started = Date.now();
  (globalThis as { __rxJoin?: unknown }).__rxJoin = Promise.resolve(target).catch(() => null); // what the launch notice says it is joining (content/joinInfo.ts)
  return Promise.resolve()
    .then(() => import(/* @vite-ignore */ chrome.runtime.getURL("content/roblox-launch.js")) as Promise<typeof import("./robloxLaunch")>)
    .then((m) => m.launch(target, { started, fallback }), async () => { // launcher unavailable (extension reloaded): the old link
      const t = await Promise.resolve(target).catch(() => null);
      if (!t) return "none" as const;
      if (fallback) fallback(t); else openUri(fallbackUrl(t));
      return "fallback" as const;
    });
}

/** Call right after the launch. Fixed extension URL; a failed load (extension reloaded) just shows nothing and never throws into the click. */
export function showLaunch(l: Launch): void {
  void Promise.resolve()
    .then(() => import(/* @vite-ignore */ chrome.runtime.getURL("content/launch-notice.js")) as Promise<typeof import("./launchNotice")>)
    .then((m) => m.showLaunch(l)).catch(() => {});
}

/** An image the page already shows (so the notice makes no request): loaded, from Roblox's CDN. */
export function shownThumb(img: HTMLImageElement | null | undefined): string {
  const src = img?.complete && img.naturalWidth ? img.currentSrc || img.src : "";
  return /^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//i.test(src) ? src : "";
}
