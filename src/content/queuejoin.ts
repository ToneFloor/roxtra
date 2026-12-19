// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-276.js (c276:9296-9440 poll loop `Hl`, UI copy c276:13429-14755)
// "Queue to join" card on another player's /users/<id>/profile. Default OFF (it launches Roblox).
// Only look up capacity when presence identifies a specific server. Never send a join probe.
import { loadSettings, watchSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { dock } from "../shared/dock";
import { getFriendStatus, getUser, rbx } from "../shared/api";
import { profileUserId } from "../shared/banned";
import { metaUid } from "../shared/rcache";
import { viewerId } from "../shared/session";
import { joinGame, showLaunch, type JoinTarget } from "../shared/launch";
import { namesHidden } from "../shared/launchNotice";
import { capacityOf, isJoinable, clampPoll, initial, nextDelayMs, parsePresence, reduce, statusLine, type Effect, type PresenceRes, type QEvent, type QState } from "../shared/queuejoin";

const CSS = `
#rx-qj{margin:12px 0;padding:10px 14px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);font:13px/1.4 var(--rx-font)}
#rx-qj.rx-float{width:min(360px,calc(100vw - 32px));box-shadow:var(--rx-shadow-2)}
#rx-qj *{box-sizing:border-box}
#rx-qj [hidden]{display:none!important}
#rx-qj .rx-hd{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
#rx-qj h3{margin:0;font-size:14px;font-weight:700;color:var(--rx-text-strong)}
#rx-qj .rx-sub{font-size:12px;color:var(--rx-text-muted)}
#rx-qj .rx-btn{cursor:pointer;border:1px solid var(--rx-line);background:var(--rx-surface-0);color:inherit;border-radius:var(--rx-r2);padding:4px 12px;font:600 12px var(--rx-font);margin-left:auto}
#rx-qj .rx-btn:hover{border-color:var(--rx-emph)}
#rx-qj .rx-btn[aria-pressed=true]{border-color:var(--rx-emph)}
#rx-qj .rx-status{margin-top:8px;font-size:12px}
#rx-qj .rx-notice{margin-top:8px;padding:8px 10px;border-radius:var(--rx-r2);border:1px solid var(--rx-emph);background:var(--rx-surface-0);font-weight:600}
#rx-qj .rx-notice a{color:var(--rx-link);text-decoration:underline}
`;

const profileId = () => profileUserId(location.pathname);

async function main() {
  const uid = profileId();
  if (!uid) return;
  const s = await loadSettings();
  if (!s["queueJoin.enabled"]) return;
  const owner = metaUid();
  const me = owner ?? await viewerId();
  if (!me || me === uid || profileId() !== uid) return;

  // Only a friend can appear in the server list used to verify a seat.
  let left = false;
  addEventListener("pagehide", () => { left = true; }, { once: true });
  const currentProfile = () => profileId() === uid && metaUid() === owner;
  const result = await getFriendStatus(me, uid).catch(() => null);
  const rows = (result as { data?: unknown } | null)?.data;
  if (!Array.isArray(rows) || !rows.some((r) => r?.id === uid && r.status === "Friends")) return;
  if (left || !currentProfile()) return;

  const overlay = await waitFor<HTMLElement>(".profile-header-overlay", 10_000);
  if (!owner && await viewerId() !== me) return;
  if (!(await loadSettings())["queueJoin.enabled"] || left || !currentProfile()) return;
  const pollS = clampPoll(s["queueJoin.interval"]);
  injectStyle("roxtra-queuejoin", CSS);

  let state: QState = initial();
  const ANY = "this player";
  let name = ANY;
  let where = ""; // Roblox's place name from the presence answer that allowed the launch
  let anon = namesHidden(s); // Streamer Mode hides friends: the card says "your friend"
  let timer = 0;

  const btn = h("button", { type: "button", class: "rx-btn", "aria-pressed": "false", "data-rx": "toggle" }, "Queue to join");
  const status = h("div", { class: "rx-status", role: "status", "aria-live": "polite", "data-rx": "status", hidden: true });
  const notice = h("div", { class: "rx-notice", "data-rx": "notice", hidden: true }); // not announced: the launch notice already says it
  const card = h("section", { id: "rx-qj" },
    h("div", { class: "rx-hd" }, h("h3", null, "Queue to join"), btn),
    h("div", { class: "rx-sub" }, "Checks your friend's status and server for up to an hour while this tab stays open. When a seat is available, it opens Roblox once."),
    status, notice);

  const paint = () => {
    const queued = state.phase === "queued";
    btn.textContent = queued ? "Leave queue" : "Queue to join";
    btn.setAttribute("aria-pressed", String(queued));
    const line = statusLine(state, name, anon);
    status.textContent = line; status.hidden = !line;
  };

  function apply(e: QEvent) {
    const [next, effect] = reduce(state, e);
    state = next;
    paint();
    if (effect) doEffect(effect);
  }
  function doEffect(e: Effect) {
    if (!e) return;
    clearTimeout(timer);
    if (e.kind === "launch") {
      const target: JoinTarget = { kind: "server", placeId: e.placeId, jobId: e.gameId };
      // stays after the launch notice closes; a real click on it launches again with a fresh ticket (href = the old link, for middle click / copy)
      notice.replaceChildren(h("a", { href: e.url, "data-rx": "manual", onclick: (ev: MouseEvent) => {
        if (!ev.isTrusted || ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
        ev.preventDefault(); void joinGame(target);
      } }, "Nothing happened? Click here to join."));
      notice.hidden = false;
      // exactly once per queue: reduce() returns this effect only on the queued -> launched step. The user armed it with the Queue click;
      // the browser may want a fresh click for the prompt by now, which is what the manual link above is for.
      void joinGame(target);
      showLaunch({ kind: "friend", title: where, names: name === ANY ? [] : [name] });
    }
  }

  function cancel() {
    clearTimeout(timer);
    apply({ t: "cancel" });
  }

  async function poll() {
    apply({ t: "tick", now: Date.now() });
    if (state.phase !== "queued") return;
    // A cancel and restart creates a new state, even when both clicks land in the same millisecond.
    const current = state;
    const active = () => current === state && card.isConnected && currentProfile();
    if (!active()) return;
    const fresh = { fresh: true, retry429: false };
    let res: PresenceRes;
    try {
      const raw = await rbx<unknown>("https://presence.roblox.com/v1/presence/users", { ...fresh, method: "POST", body: { userIds: [uid] } });
      if (!active()) return;
      const presence = parsePresence(raw, uid);
      where = presence?.location ?? "";
      res = { ok: true, presence };
      if (isJoinable(presence)) {
        const servers = await rbx<{ data?: unknown }>(`https://games.roblox.com/v1/games/${presence.placeId}/servers/Friend?limit=100`, fresh);
        res.capacity = capacityOf(servers?.data, presence.gameId, uid);
      }
    } catch (e) {
      res = { ok: false, status: Number((e as { status?: number })?.status) || 0 };
    }
    if (!active()) return;
    apply({ t: "presence", now: Date.now(), res });
    if (state.phase === "queued") timer = window.setTimeout(poll, nextDelayMs(state, pollS) + Math.random() * 500);
  }

  btn.addEventListener("click", () => {
    if (!currentProfile()) { cancel(); card.remove(); return; }
    if (state.phase === "queued") return cancel();
    notice.hidden = true;
    apply({ t: "start", now: Date.now() });
    void getUser(uid).then((u) => { name = u.displayName || u.name || name; paint(); }).catch(() => {});
    void poll();
  });
  addEventListener("pagehide", cancel);
  watchSettings((next) => { if (!next["queueJoin.enabled"]) { cancel(); card.remove(); } else { anon = namesHidden(next); paint(); } });

  if (overlay) overlay.insertAdjacentElement("afterend", card);
  else { card.classList.add("rx-float"); dock(card, "left"); } // no profile header: float clear of the chat and other ROXTRA cards
}

void main();
