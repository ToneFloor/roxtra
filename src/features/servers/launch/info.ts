// "Server details" in the launch notice: what kind of server, and which one once Roblox has put you in it. The join never waits for this.
import { h, setting } from "../../../core";
import { read, viewer } from "../../../core/net";
import { button, mask, tip } from "../../../ui";
import { collapse } from "../../../ui/flow.shared";
import { isServerId, rows } from "../game/model.shared";
import { describeAnswer, readAnswer, REGION_KEY } from "../game/region.model";
import type { JoinTarget } from "./uri";

const KIND: Record<JoinTarget["kind"], string> = { public: "Public server", server: "Public server", private: "Private server", follow: "Friend's server" };
/** ms before each look: the game needs some seconds to start and Roblox some more to say so. The last look is 27 s after the press. */
const LOOKS = [5000, 8000, 14_000];
/** Seconds the notice stays after its last news: enough to read an id and press Copy. */
const STAY = 8;

const pause = (ms: number) => new Promise<void>((go) => { setTimeout(go, ms); });
/** The game covers the browser: news waits until someone can see it. */
const seen = (): Promise<unknown> => document.hidden ? new Promise((go) => document.addEventListener("visibilitychange", go, { once: true })).then(seen) : Promise.resolve();

export function serverIn(raw: unknown, me: number, placeId: number): string {
  const p = rows((raw as { userPresences?: unknown } | null)?.userPresences).find((r) => r["userId"] === me);
  if (!p) throw new Error("Roblox did not say where you are");
  const here = p["userPresenceType"] === 2 && (!placeId || p["placeId"] === placeId || p["rootPlaceId"] === placeId);
  return here && isServerId(p["gameId"]) ? p["gameId"] : "";
}

/** The server Roblox put you in. `again`: still the one from before the press, so it may be the old one. */
async function findServer(notice: HTMLElement, me: number, placeId: number): Promise<{ id: string; again: boolean } | null> {
  const life = new AbortController(), look = () => read(life, "https://presence.roblox.com/v1/presence/users", { body: { userIds: [me] }, private: true, maxAge: 0, retry: false, parse: (raw) => serverIn(raw, me, placeId) }).catch(() => null);
  const old = await look();
  if (old === null) return null; // old and new can't be told apart
  let left = !old, last: string | null = null;
  for (const ms of LOOKS) {
    await pause(ms); await seen();
    if (!notice.isConnected) return null;
    last = await look();
    if (last && (left || last !== old)) return { id: last, again: false };
    left ||= last === ""; // out of the old one in between: the same id is a new join
  }
  return last ? { id: last, again: true } : null;
}

/** Any script of the page can write there: for display only. */
function cityOf(id: string): string {
  if (!setting("servers.region")) return "";
  try {
    const saved = JSON.parse(sessionStorage.getItem(REGION_KEY) ?? "null") as Record<string, unknown> | null, a = saved && Object.hasOwn(saved, id) ? readAnswer(saved[id]) : null, r = a && describeAnswer(a);
    return r?.kind === "region" && r.view?.known ? r.text : "";
  } catch { return ""; }
}

function showId(notice: HTMLElement, id: string, again: boolean): void {
  const copy = button({ label: "Copy ID", size: "s", onPress: () => void navigator.clipboard.writeText(id).then(() => copy.set({ label: "Copied" }), () => copy.set({ label: "Not copied" })) });
  copy.el.style.flex = "none";
  const text = mask(tip(h("span", { style: { flex: "1", minWidth: "0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } }, id), "servers", id), "servers");
  const row = h("div", { id: "rx-join-info", hidden: true }, again ? h("div", { class: "muted small" }, "Roblox still names the server you were in before:") : null,
    h("div", { class: "small", style: { display: "flex", alignItems: "center", gap: "8px", minWidth: "0", marginBottom: "10px" } }, text, copy.el));
  notice.firstElementChild!.after(row);
  void collapse(row, true);
}

/** Resolves when the notice may close. */
export async function details(notice: HTMLElement, line: HTMLElement, plain: boolean, t: JoinTarget, city: string): Promise<void> {
  if (plain) line.textContent = KIND[t.kind];
  const me = viewer();
  if (me && t.kind !== "private") {
    const at = t.kind === "server" ? { id: t.jobId, again: false } : await findServer(notice, me, t.kind === "public" ? t.placeId : 0);
    if (at && notice.isConnected) {
      const where = city || at.again ? "" : cityOf(at.id);
      if (where) line.textContent += ` · ${where}`;
      showId(notice, at.id, at.again);
    }
  }
  for (let left = STAY; left > 0 && notice.isConnected;) { await seen(); await pause(1000); if (!document.hidden && !notice.parentElement?.matches(":hover,:focus-within")) left--; }
}
