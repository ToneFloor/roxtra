// "Server details" in the launch notice: public or private, the server's id, and its city when Server region already looked that one up.
// Roblox picks the server of a normal Play. Which one it was comes from your own presence, asked at most three times after the press: joining sends
// no request more and waits for nothing here.
// Derived from RoValra (GPL-3.0) src/content/features/games/gameLaunch/whatAmIJoining.js, core/games/joinDialog/joinInfo.js @4c2206d, https://github.com/NotValra/RoValra. Written new for Roxtra.
import { h, setting } from "../../../core";
import { read, viewer } from "../../../core/net";
import { button, mask, tip } from "../../../ui";
import { collapse } from "../../../ui/flow.shared";
import { isServerId, rows } from "../game/model.shared";
import { describeAnswer, readAnswer, REGION_KEY } from "../game/region.model";
import type { JoinTarget } from "./uri";

const WHAT = { public: "Public server", server: "Public server", private: "Private server", follow: "Friend's server" } as const;
const LOOKS_MS = [6000, 7000, 9000], STAY_MS = 8000;
const later = (ms: number) => new Promise<void>((go) => setTimeout(go, ms));
/** The game covers the browser: what is written here waits until you are back. */
const back = () => new Promise<void>((go) => { if (!document.hidden) go(); else document.addEventListener("visibilitychange", () => go(), { once: true }); });

/** The server `me` is in, in this game (0: any game). "": in none. */
export function serverIn(raw: unknown, me: number, placeId: number): string {
  const p = rows((raw as { userPresences?: unknown } | null)?.userPresences).find((r) => r["userId"] === me);
  if (!p) throw new Error("Not my presence");
  return p["userPresenceType"] === 2 && isServerId(p["gameId"]) && (!placeId || p["placeId"] === placeId || p["rootPlaceId"] === placeId) ? p["gameId"] : "";
}
/** City from what the server browser already asked in this tab. A page script can write there, so it is only ever shown. */
function cityOf(id: string): string {
  if (!setting("servers.region")) return "";
  try { const a = readAnswer(JSON.parse(sessionStorage.getItem(REGION_KEY) ?? "{}")[id]), d = a && describeAnswer(a); return d?.view?.known ? d.text : ""; } catch { return ""; }
}

/** Resolves when the notice may go: some seconds after the last news, with the page in view and nobody pointing at it.
 *  `line`: what the notice says about the server. `plain`: only that there is one, so the better words take its place. */
export async function details(notice: HTMLElement, line: HTMLElement, plain: boolean, t: JoinTarget, city: string): Promise<void> {
  const me = viewer(), placeId = t.kind === "follow" ? 0 : t.placeId, up = () => notice.isConnected;
  if (plain) line.textContent = WHAT[t.kind];
  const show = (id: string) => {
    const near = city ? "" : cityOf(id), copy = button({ label: "Copy ID", size: "s", onPress: () => void navigator.clipboard.writeText(id).then(() => copy.set({ label: "Copied" }), () => copy.set({ label: "Not copied" })) });
    if (near) line.textContent += ` · ${near}`;
    const row = h("div", { id: "rx-join-info", class: "muted small", style: { display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px" } },
      mask(tip(h("span", { class: "num", style: { flex: "1", minWidth: "0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, id), "servers", id), "servers"), copy.el);
    notice.firstElementChild!.after(row);
    void collapse(row, true);
  };
  const where = () => read({ signal: new AbortController().signal }, "https://presence.roblox.com/v1/presence/users", { body: { userIds: [me] }, private: true, fresh: true, retry: false, parse: (v) => serverIn(v, me!, placeId) }).catch(() => null);
  if (t.kind === "server") show(t.jobId);
  else if (t.kind !== "private" && me) {
    const before = await where(); // null: can't tell the old server from the new one, so none is shown
    for (const ms of before === null ? [] : LOOKS_MS) {
      await later(ms); await back();
      if (!up()) return;
      const now = await where();
      if (now && now !== before) { show(now); break; }
    }
  }
  do { await back(); await later(STAY_MS); } while (up() && (document.hidden || notice.matches(":hover,:focus-within")));
}
