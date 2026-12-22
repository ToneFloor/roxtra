// The one way ROXTRA starts Roblox: a ticket and a server lookup side by side, then a link the browser hands to the Roblox app.
import { fetchTicket, TICKET_BUDGET_MS } from "./ticket";
import { browserTrackerId, fallbackUrl, playerUri, validTarget, type JoinTarget, type LaunchInfo } from "./uri";

/** player: with a ticket. fallback: the plain roblox:// link. none: nothing to join. late: the click has expired, so the browser would block
 *  the link; ask for a new one. None of these says the game opened: browsers don't tell. */
export type LaunchResult = "player" | "fallback" | "none" | "late";
export interface LaunchOptions {
  started?: number | undefined;
  /** Instead of the roblox:// link, when there is no ticket. */
  fallback?: ((t: JoinTarget) => void) | undefined;
  /** Queue to join: the user armed it earlier, there is no fresh click to wait for. */
  armed?: boolean | undefined;
}

/** What Roblox put on the page for its own launcher. */
function pageInfo(): Pick<LaunchInfo, "robloxLocale" | "gameLocale" | "channel" | "launchExperience"> {
  const d = document.querySelector<HTMLElement>("#PlaceLauncherStatusPanel")?.dataset;
  if (!d) return {};
  const on = (k: string) => d[k] === "true", desktop = /Windows|Macintosh|Mac OS X/i.test(navigator.userAgent);
  return {
    robloxLocale: d["protocolRobloxLocale"], gameLocale: d["protocolGameLocale"],
    channel: on("isOmitPlayerChannelForWinAndMacEnabled") && desktop ? null : d["protocolPlayerChannelName"],
    launchExperience: on("isDuarAutoOptInEnabled") ? on("isDuarOptOutDisabled") ? "InApp" : "PreferInApp" : null,
  };
}

/** A hidden link, clicked: it keeps the user's click alive for the browser's "Open Roblox?" question and never leaves the page. */
function openUri(uri: string): void {
  const a = document.createElement("a");
  a.href = uri; a.rel = "noreferrer"; a.hidden = true;
  (document.body ?? document.documentElement).append(a);
  try { a.click(); } finally { a.remove(); }
}
const expired = () => (navigator as { userActivation?: UserActivation }).userActivation?.isActive === false;

/** Call it inside the press itself, never after an `await`: the ticket request starts at once and a slow lookup goes in as a promise. */
export async function launch(target: JoinTarget | null | PromiseLike<JoinTarget | null>, o: LaunchOptions = {}): Promise<LaunchResult> {
  const ticket = fetchTicket((o.started ?? Date.now()) + TICKET_BUDGET_MS), t = await Promise.resolve(target).catch(() => null);
  if (!validTarget(t)) return "none";
  const code = await ticket;
  if (!o.armed && expired()) return "late";
  if (code) {
    try { openUri(playerUri(t, { ticket: code, launchTime: Date.now(), browserTrackerId: browserTrackerId(document.cookie), joinAttemptId: crypto.randomUUID(), ...pageInfo() })); return "player"; }
    catch { /* the plain link below */ }
  }
  if (o.fallback) o.fallback(t); else openUri(fallbackUrl(t));
  return "fallback";
}
