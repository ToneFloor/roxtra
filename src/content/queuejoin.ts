// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-276.js (c276:9296-9440 poll loop `Hl`, UI copy c276:13429-14755)
// "Queue to join" card on another player's /users/<id>/profile. Default OFF (it launches Roblox).
// After you click Queue, ONE lookup of that player's presence (presence.roblox.com) every few seconds while this tab stays
// open, for up to an hour. The moment they are in a joinable experience (place id + server id), the normal roblox:// join
// link is opened ONCE and the queue ends. Roxtra never sends a join request and never loops one (unlike RoGold's join test).
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { getUser, rbx } from "../shared/api";
import { viewerId } from "../shared/session";
import { clampPoll, initial, nextDelayMs, parsePresence, reduce, statusLine, type Effect, type PresenceRes, type QEvent, type QState } from "../shared/queuejoin";

const CSS = `
#rx-qj{margin:12px 0;padding:10px 14px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);font:13px/1.4 var(--rx-font)}
#rx-qj.rx-float{position:fixed;left:16px;bottom:120px;z-index:9998;width:min(360px,calc(100vw - 32px));box-shadow:var(--rx-shadow-2);margin:0}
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

const uid = Number(/\/users\/(\d+)\//.exec(location.pathname)?.[1] ?? 0);

/** Open the join link the way a click on a roblox:// link does (the page's own protocol handler prompt appears). */
function launch(url: string) {
  const a = h("a", { href: url, hidden: true, rel: "noopener" });
  document.body.append(a);
  a.click();
  a.remove();
}

const lookup = (): Promise<PresenceRes> =>
  rbx<unknown>("https://presence.roblox.com/v1/presence/users", { method: "POST", body: { userIds: [uid] }, ttl: 0, retry429: false })
    .then((raw) => ({ ok: true as const, presence: parsePresence(raw, uid) }))
    .catch((e: { status?: number }) => ({ ok: false as const, status: typeof e?.status === "number" ? e.status : 0 }));

async function main() {
  if (!uid) return;
  const s = await loadSettings();
  if (!s["queueJoin.enabled"]) return;
  const me = await viewerId();
  if (!me || me === uid) return;            // needs a logged-in viewer, and makes no sense on your own profile
  const pollS = clampPoll(s["queueJoin.interval"]);
  injectStyle("roxtra-queuejoin", CSS);

  let state: QState = initial();
  let name = "this player";
  let timer = 0;
  let busy = false;

  const btn = h("button", { type: "button", class: "rx-btn", "aria-pressed": "false", "data-rx": "toggle" }, "Queue to join");
  const status = h("div", { class: "rx-status", role: "status", "aria-live": "polite", "data-rx": "status", hidden: true });
  const notice = h("div", { class: "rx-notice", role: "alert", "data-rx": "notice", hidden: true });
  const card = h("section", { id: "rx-qj" },
    h("div", { class: "rx-hd" }, h("h3", null, "Queue to join"), btn),
    h("div", { class: "rx-sub" }, "Waits until this player is in an experience you can join, then opens Roblox once to join them. Only their online status is checked, every few seconds while this tab stays open, for up to an hour."),
    status, notice);

  const paint = () => {
    const queued = state.phase === "queued";
    btn.textContent = queued ? "Leave queue" : "Queue to join";
    btn.setAttribute("aria-pressed", String(queued));
    const line = statusLine(state, name);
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
      notice.replaceChildren(`${name} is in an experience you can join. Opening Roblox to join them now. `,
        h("a", { href: e.url, "data-rx": "manual" }, "Nothing happened? Click here to join."));
      notice.hidden = false;
      launch(e.url);        // exactly once per queue: reduce() returns this effect only on the queued -> launched step
    }
  }

  async function poll() {
    if (state.phase !== "queued" || busy) return;
    busy = true;
    try {
      apply({ t: "tick", now: Date.now() });
      if (state.phase !== "queued") return;
      const res = await lookup();
      apply({ t: "presence", now: Date.now(), res });     // ignored by reduce() if the queue was cancelled while the request was out
    } finally {
      busy = false;
      if (state.phase === "queued") timer = window.setTimeout(poll, nextDelayMs(state, pollS) + Math.random() * 500);
    }
  }

  btn.addEventListener("click", () => {
    if (state.phase === "queued") { clearTimeout(timer); apply({ t: "cancel" }); return; }
    notice.hidden = true;
    apply({ t: "start", now: Date.now() });
    void getUser(uid).then((u) => { name = u.displayName || u.name || name; paint(); }).catch(() => {});
    void poll();
  });
  addEventListener("pagehide", () => clearTimeout(timer));

  const overlay = await waitFor<HTMLElement>(".profile-header-overlay", 10_000);
  if (overlay) overlay.insertAdjacentElement("afterend", card);
  else { card.classList.add("rx-float"); document.body.append(card); }
}

void main();
