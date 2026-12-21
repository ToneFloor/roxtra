// Server details in ROXTRA's "Opening Roblox…" notice (lazy module content/joininfo-ui.js, imported by shared/launchNotice.ts while
// games.joinInfo is on): public/private, server id (with Copy) and, if Server locations already looked that server up, its city.
// For "any server" launches the id comes from your own presence, asked a few times after the click. Nothing here joins anything.
// Adapted from RoValra (GPL-3.0) src/content/features/games/gameLaunch/whatAmIJoining.js + core/games/joinDialog/joinInfo.js@4c2206d,
// https://github.com/NotValra/RoValra. Modified for Roxtra.
import type { Settings } from "../shared/settingsCore";
import type { JoinTarget } from "../shared/launch";
import { h, injectStyle } from "../shared/dom";
import { rbx } from "../shared/api";
import { viewerId } from "../shared/session";
import { REGION_KEY, describeAnswer, type RegionAnswer } from "../shared/servers";
import { presenceServer } from "../shared/rovalraGames";

const CSS = `
#rx-launch .rx-ln-t>.rx-ln-info{margin-top:4px;white-space:normal}
#rx-launch .rx-ln-info div{display:flex;gap:6px;align-items:center;min-width:0}
#rx-launch .rx-ln-info code{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--rx-text-strong)}
#rx-launch .rx-ln-info button{flex:none;font:600 11px var(--rx-font);color:inherit;background:var(--rx-surface-3);border:0;border-radius:var(--rx-r1);padding:2px 8px;cursor:pointer}
`;
const POLLS = [6000, 7000, 9000];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const presence = (uid: number) => rbx<unknown>("https://presence.roblox.com/v1/presence/users", { method: "POST", body: { userIds: [uid] }, fresh: true, retry429: false }).catch(() => null);

export async function attach(el: HTMLElement, target: PromiseLike<JoinTarget | null>, s: Settings): Promise<void> {
  const t = await target;
  const host = el.querySelector(".rx-ln-t");
  if (!t || !host || !el.isConnected) return;
  injectStyle("roxtra-joininfo", CSS);
  const info = h("div", { class: "rx-ln-info" });
  host.append(info);
  const line = (text: string) => info.append(h("div", null, text));
  const placeId = t.kind === "follow" ? 0 : t.placeId;
  line(t.kind === "private" ? "Private server" : t.kind === "follow" ? "A friend's server" : "Public server");
  if (t.kind === "private") return;
  let jobId = t.kind === "server" ? t.jobId : "";
  if (!jobId) {
    const uid = await viewerId();
    if (!uid) return;
    const before = presenceServer(await presence(uid), 0); // where you were before this launch
    for (const wait of POLLS) {
      await sleep(wait);
      if (!el.isConnected) return;
      const now = presenceServer(await presence(uid), placeId);
      if (now && now !== before) { jobId = now; break; }
    }
    if (!jobId) return;
  }
  const copy = h("button", { type: "button" }, "Copy");
  copy.addEventListener("click", () => void navigator.clipboard.writeText(jobId).then(() => { copy.textContent = "Copied"; }, () => {}));
  info.append(h("div", null, "Server ", h("code", { title: jobId }, jobId), copy));
  // only what the server browser already looked up this visit (Server locations): joining asks Roblox nothing extra about the server
  if (!s["servers.region"]) return;
  let known: RegionAnswer | undefined;
  try { known = (JSON.parse(sessionStorage.getItem(REGION_KEY) ?? "{}") as Record<string, RegionAnswer>)[jobId]; } catch { /* storage blocked */ }
  const d = known && describeAnswer(known);
  if (d?.kind === "region") line(`Region: ${d.text}`);
}
